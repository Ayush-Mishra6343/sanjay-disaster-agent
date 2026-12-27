"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  XCircle,
  Search,
  ChevronRight,
  Plus,
} from "lucide-react";
import { OpsMap, mapTagForCase, type MapViewMode } from "@/components/ops-map";
import { VoiceBar } from "@/components/voice-bar";
import { CaseStatusBadge, TriageBadge } from "@/components/status-badges";
import { useSanjay, effectiveEta } from "@/lib/sanjay-store";
import type { AgentTrace, Hospital as HospitalRecord, TrafficStatus } from "@/lib/sanjay-types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const TRACE_STEP_LABELS: Record<AgentTrace["stepType"], string> = {
  GPS_LOCK: "Location recorded",
  VISION_EXTRACT: "Photo scanned",
  HOSPITAL_SCORE: "Hospitals ranked",
  REROUTE: "Reroute proposed",
  ALERT_V1: "Pre-alert sent",
  ALERT_V2: "Escalated v2",
  QR_CHECK: "QR check",
  ID_VAULT: "ID vault",
  VOICE_PARSE: "Voice turn",
  VOICE_RETRACTED: "Voice retracted",
};

function traceEvidenceHref(ref: string, stepType: AgentTrace["stepType"]): string | null {
  const upper = ref.toUpperCase();
  if (
    stepType === "QR_CHECK" ||
    stepType === "ALERT_V1" ||
    stepType === "ALERT_V2" ||
    upper.includes("QR") ||
    upper.includes("ALERT")
  ) {
    return "/hospital";
  }
  if (
    stepType === "VISION_EXTRACT" ||
    stepType === "VOICE_PARSE" ||
    stepType === "VOICE_RETRACTED" ||
    upper.includes("VISION") ||
    upper.includes("VOICE")
  ) {
    return "/field";
  }
  return null;
}

function trafficLabelMeta(status: TrafficStatus = "CLEAR", delay = 0) {
  switch (status) {
    case "BLOCKED":
      return { label: "Blocked", cls: "text-[var(--triage-red)]" };
    case "HEAVY":
      return { label: `Heavy +${delay}m`, cls: "text-[#c2410c] dark:text-[#fb923c]" };
    case "MODERATE":
      return { label: `Slow +${delay}m`, cls: "text-[var(--triage-amber)]" };
    default:
      return { label: "Clear", cls: "text-[var(--triage-green)]" };
  }
}

export default function SpatialCommandHome() {
  const {
    cases,
    activeCase,
    hospitals,
    darkMode,
    selectCase,
    createNewCase,
    hospitalDecline,
    approveReroute,
    logIdVaultAccess,
  } = useSanjay();

  const [tab, setTab] = useState<"trace" | "hospitals" | "reunify">("trace");
  const [mapMode, setMapMode] = useState<MapViewMode>("overview");
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const mapTags = useMemo(() => cases.map((patient) => mapTagForCase(patient, hospitals)), [cases, hospitals]);
  const sortedHospitals = useMemo<HospitalRecord[]>(() => {
    return [...hospitals].sort((a, b) => {
      const aBlocked =
        a.status === "DECLINED" || a.icuFull || a.traumaBeds === 0 || a.trafficStatus === "BLOCKED";
      const bBlocked =
        b.status === "DECLINED" || b.icuFull || b.traumaBeds === 0 || b.trafficStatus === "BLOCKED";
      if (aBlocked !== bBlocked) return aBlocked ? 1 : -1;
      return effectiveEta(a) - effectiveEta(b);
    });
  }, [hospitals]);
  const focusedTagId = activeCase.tagId;
  const [familyQuery, setFamilyQuery] = useState("");
  const [matches, setMatches] = useState<{ tagId: string; clue: string; score: string }[] | null>(null);

  const assignedHosp = hospitals.find(
    (h) => h.id === (activeCase.assignedHospitalId || activeCase.recommendedHospitalId)
  );
  const hasArrived = activeCase.status === "ARRIVED_QR_VERIFIED";
  const pendingReroute =
    activeCase.recommendedHospitalId &&
    activeCase.traces.find((t) => t.requiresApproval && !t.approved);

  const runFamilyMatch = async () => {
    const q = familyQuery.trim();
    if (!q) {
      toast.info("Enter clothing, watch, or tattoo clue to search.");
      return;
    }
    logIdVaultAccess(
      "POLICE_LIAISON",
      "Control Desk (Demo RBAC)",
      `Family search: "${q.slice(0, 40)}"`
    );

    try {
      const res = await fetch("/api/agent/reunify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          actorName: "Control Desk",
          actorRole: "police_liaison",
          reason: `Family search: "${q.slice(0, 40)}"`,
          tagId: activeCase.tagId,
          traits: activeCase.idTraits.map((t) => ({
            id: t.id,
            category: t.category,
            bodyZone: t.bodyZone,
            description: t.description,
            color: t.color,
            conditionNote: t.conditionNote,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          tagId: string;
          score: number;
          confidenceLabel: string;
          matchedTraits: { category: string; description: string; durable: boolean }[];
        };
        setMatches(
          data.matchedTraits.length > 0
            ? [
                {
                  tagId: data.tagId,
                  clue: data.matchedTraits
                    .map((h) => `${h.category}: ${h.description}${h.durable ? " (Clear ID)" : " (Secondary)"}`)
                    .join(" · "),
                  score: `${data.score}% lead · ${data.confidenceLabel}`,
                },
              ]
            : []
        );
        return;
      }
    } catch {
      // Offline fallback below
    }

    const lower = q.toLowerCase();
    const tokens = lower.split(/[\s,;]+/).filter((w) => w.length >= 2);
    const hits = activeCase.idTraits.filter((t) => {
      const hay = `${t.category} ${t.description} ${t.color}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    });
    setMatches(
      hits.length > 0
        ? [
            {
              tagId: activeCase.tagId,
              clue: hits.map((h) => `${h.category}: ${h.description} (${h.color})`).join(" · "),
              score: `${hits.length}/${activeCase.idTraits.length} clues matched — Human review required`,
            },
          ]
        : []
    );
  };

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] p-2">
      {/* ARC BROWSER BEZEL: 8px outer dark frame wrapping rounded-2xl live MapLibre canvas */}
      <div className="relative h-full w-full rounded-lg overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        {/* FULL-BLEED 3D / 2D LIVE MAP WORLD */}
        <div className="spatial-home-map absolute inset-0 z-0">
          <OpsMap
            tagId={activeCase.tagId}
            location={activeCase.location}
            hospitals={hospitals}
            assignedHospitalId={activeCase.assignedHospitalId}
            recommendedHospitalId={activeCase.recommendedHospitalId}
            darkMode={darkMode}
            hasFloatingPanels
            viewMode={mapMode}
            allTags={mapTags}
            selectedTagId={focusedTagId}
            onSelectTag={(id) => {
              selectCase(id);
              setMapMode("focus");
            }}
          />
        </div>

        {/* 3-MODE MAP SWITCHER: 3D All Tags | Track Individual | 2D Flat (visible on desktop AND mobile!) */}
        <div className="fixed top-[68px] sm:top-[72px] left-3 sm:left-1/2 sm:-translate-x-1/2 z-30 glass-sheet rounded-full p-1 inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-medium isolate">
          {(
            [
              { id: "overview", label: "All Tags (3D)", mobile: "3D" },
              { id: "focus", label: `Track ${focusedTagId}`, mobile: "Track" },
              { id: "flat", label: "2D View", mobile: "2D" },
            ] as const
          ).map((m) => {
            const active = mapMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMapMode(m.id)}
                className={cn(
                  "relative px-2.5 sm:px-3 py-1 rounded-full whitespace-nowrap transition-colors cursor-pointer",
                  active
                    ? "text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="sanjay-map-mode-pill"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    className="absolute inset-0 rounded-full bg-[var(--bg-subtle-hover)] -z-10"
                  />
                )}
                <span className="sm:hidden">{m.mobile}</span>
                <span className="hidden sm:inline">{m.label}</span>
              </button>
            );
          })}
        </div>

      <button
        type="button"
        onClick={() => setMobileSheetOpen((o) => !o)}
        className="lg:hidden fixed top-[68px] right-3 z-30 glass-sheet rounded-full px-3.5 py-2 text-xs font-semibold cursor-pointer"
      >
        {mobileSheetOpen ? "Close Dossier" : `${activeCase.tagId} · Dossier`}
      </button>

      {/* FLOATING LEFT INCIDENT DOCK (Desktop — slim, quiet) */}
      <aside className="hidden lg:flex fixed top-[74px] left-4 z-20 w-[232px] flex-col gap-2 pointer-events-none">
        <div className="glass-sheet pointer-events-auto rounded-2xl p-3 space-y-2">
          <div className="px-1.5 pb-1.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Patients ({cases.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => createNewCase()}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-ops-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ops)] hover:opacity-85 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              New tag
            </button>
          </div>

          <div className="space-y-1 max-h-[290px] overflow-y-auto pr-0.5">
            {cases.map((c) => {
              const hosp = hospitals.find(
                (h) => h.id === (c.assignedHospitalId || c.recommendedHospitalId)
              );
              const eta = hosp
                ? hosp.trafficStatus === "BLOCKED"
                  ? "Blk"
                  : `${effectiveEta(hosp)}m`
                : "—";
              const shortLabel = (() => {
                const obs = c.clinicalObservations[0]?.label;
                if (obs) {
                  return obs
                    .replace(/^(?:Visible|Suspected|Shallow)\s+/i, "")
                    .trim();
                }
                const build = c.personProfile?.apparentBuild;
                if (build) return build;
                return c.location.landmark.split(/[,(]/)[0].trim();
              })();
              return (
                <button
                  key={c.tagId}
                  type="button"
                  aria-pressed={focusedTagId === c.tagId}
                  onClick={() => {
                    selectCase(c.tagId);
                    setMapMode("focus");
                  }}
                  className={cn(
                    "w-full text-left group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors cursor-pointer",
                    focusedTagId === c.tagId
                      ? "bg-[var(--bg-subtle-hover)]"
                      : "hover:bg-[var(--bg-subtle)] opacity-85"
                  )}
                >
                  <div className="flex items-start min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-nums text-xs font-semibold">{c.tagId}</span>
                        {c.triage ? (
                          <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                            {c.triage === "AMBER" ? "YELLOW" : c.triage}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[var(--text-muted)]">Untriaged</span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{shortLabel}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                      {c.status === "ARRIVED_QR_VERIFIED" ? "Arrived" : eta}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

      </aside>

      {/* FLOATING RIGHT LIVE DOSSIER SHEET (Desktop always visible; Mobile toggleable) */}
      <aside
        className={cn(
          "fixed right-4 w-[min(336px,calc(100vw-32px))] flex-col glass-sheet rounded-2xl overflow-hidden",
          mobileSheetOpen
            ? "flex top-[114px] bottom-[156px] z-40 lg:top-[74px] lg:bottom-[136px] lg:z-20"
            : "hidden lg:flex lg:top-[74px] lg:bottom-[136px] lg:z-20"
        )}
      >
        {/* Case Hero Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-mono-nums text-xl font-bold tracking-tight leading-none">
              <span className="sr-only">Command · </span>
              {activeCase.tagId}
            </h1>
            <TriageBadge level={activeCase.triage} />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <CaseStatusBadge status={activeCase.status} />
            {hasArrived && activeCase.arrivedAt && (
              <span className="font-mono-nums text-xs text-[var(--text-secondary)]">{activeCase.arrivedAt}</span>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {hasArrived ? activeCase.arrivedHospital ?? assignedHosp?.name : assignedHosp?.name ?? "Awaiting hospital"}
              {!hasArrived && assignedHosp && (
                <span className="ml-2 font-mono-nums text-xs text-[var(--text-secondary)]">
                  {assignedHosp.trafficStatus === "BLOCKED" ? "Road blocked" : `${effectiveEta(assignedHosp)} min`}
                </span>
              )}
            </p>
            <p className="text-xs text-[var(--text-muted)]">{activeCase.location.landmark}</p>
          </div>
          {hasArrived && (
            <Link href="/hospital" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-[var(--accent-ops)] hover:underline">
              View verified handoff
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}

          {pendingReroute && (
            <div className="rounded-xl bg-[var(--accent-ops-soft)] px-3 py-2.5 space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--text-primary)] leading-snug">
                {pendingReroute.summary}
              </p>
              <button
                type="button"
                onClick={approveReroute}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-ops-fill)] text-white px-3 py-1.5 text-xs font-semibold hover:opacity-90 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Approve Redirect
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Animated layoutId Tab Switcher */}
        <div className="px-3 pt-2.5 pb-1 flex items-center gap-1 border-b border-[var(--border-hairline)] isolate">
          {(
            [
              { id: "trace", label: `Activity (${activeCase.traces.length})` },
              { id: "hospitals", label: `Hospitals (${hospitals.length})` },
              { id: "reunify", label: "ID Match" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={cn(
                "relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                tab === t.id
                  ? "text-[var(--text-primary)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab === t.id && (
                <motion.span
                  layoutId="sanjay-dossier-tab"
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="absolute inset-0 rounded-lg bg-[var(--bg-subtle)] -z-10"
                />
              )}
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-3">
          {tab === "trace" &&
            activeCase.traces.map((tr) => {
              const href = traceEvidenceHref(tr.evidenceRef, tr.stepType);
              return (
                <motion.div
                  key={tr.id}
                  initial={{ opacity: 0.9, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="space-y-1 pb-3 border-b border-[var(--border-hairline)] last:border-b-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                        tr.stepType === "REROUTE" || tr.stepType === "ALERT_V2"
                          ? "text-[var(--triage-red)]"
                          : tr.stepType === "QR_CHECK"
                          ? "text-[var(--triage-green)]"
                          : "text-[var(--accent-ops)]"
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {tr.stepType === "GPS_LOCK" && /\bdemo\b/i.test(tr.evidenceRef ?? "")
                        ? "Demo location assigned"
                        : TRACE_STEP_LABELS[tr.stepType]}
                    </span>
                    <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                      {tr.timestamp}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--text-primary)] leading-snug break-words [overflow-wrap:anywhere]">
                    {tr.summary}
                  </p>
                  {tr.reasoning && (
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed break-words [overflow-wrap:anywhere]">
                      {tr.reasoning}
                    </p>
                  )}
                  <div>
                    {href ? (
                      <Link
                        href={href}
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono-nums text-[10px] text-[var(--accent-ops)] transition-colors"
                      >
                        {tr.evidenceRef}
                        <ArrowRight className="h-2.5 w-2.5" />
                      </Link>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-nums text-[10px] text-[var(--text-muted)]">
                        {tr.evidenceRef}
                      </span>
                    )}
                  </div>
                  {tr.requiresApproval && !tr.approved && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--triage-amber)]">
                      Awaiting approval above ↑
                    </span>
                  )}
                  {tr.approved && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--triage-green)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approved by responder
                    </span>
                  )}
                </motion.div>
              );
            })}

          {tab === "hospitals" &&
            sortedHospitals.map((h) => {
              const isAssigned = activeCase.assignedHospitalId === h.id;
              const isRec = activeCase.recommendedHospitalId === h.id;
              const isBlocked = h.trafficStatus === "BLOCKED";
              const isUnavailable =
                h.status === "DECLINED" || h.icuFull || h.traumaBeds === 0 || isBlocked;
              const bypassReason = isBlocked
                ? "Blocked"
                : h.icuFull
                ? "ICU full"
                : h.traumaBeds === 0
                ? "0 beds"
                : h.status === "DECLINED"
                ? "Declined"
                : null;
              const tMeta = trafficLabelMeta(h.trafficStatus, h.trafficDelayMin);
              const canSimulateDecline =
                (isAssigned || isRec) &&
                !isUnavailable &&
                h.status !== "DECLINED" &&
                h.status !== "ACCEPTED";
              const effEta = effectiveEta(h);
              const etaText = isBlocked
                ? "Blocked"
                : (h.trafficDelayMin ?? 0) > 0
                ? `${effEta}m (${h.etaMinutes}+${h.trafficDelayMin})`
                : `${effEta}m`;

              return (
                <div
                  key={h.id}
                  className={cn(
                    "flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)] last:border-b-0",
                    isUnavailable && "opacity-75"
                  )}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold leading-snug">{h.name}</span>
                      {isAssigned && (
                        <span className="text-[10px] font-semibold text-[var(--triage-green)]">
                          · Assigned
                        </span>
                      )}
                      {!isAssigned && isRec && !isUnavailable && (
                        <span className="text-[10px] font-semibold text-[var(--accent-ops)]">
                          · Recommended
                        </span>
                      )}
                    </div>
                    <div className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                      ETA {etaText} · {h.traumaBeds === 1 ? "1 bed" : `${h.traumaBeds} beds`} ·{" "}
                      <span className={tMeta.cls}>{tMeta.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                      <span>{h.corridorName ?? "Main corridor"}</span>
                      {bypassReason && (
                        <span className="rounded-full bg-[var(--triage-red-soft)] text-[var(--triage-red)] px-1.5 py-0.5 font-semibold">
                          {bypassReason}
                        </span>
                      )}
                    </div>
                    {h.declineReason && (
                      <p className="text-[11px] text-[var(--triage-red)]">{h.declineReason}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
                        h.status === "ACCEPTED"
                          ? "bg-[var(--triage-green-soft)] text-[var(--triage-green)]"
                          : h.status === "DECLINED"
                          ? "bg-[var(--triage-red-soft)] text-[var(--triage-red)]"
                          : h.status === "REROUTED"
                          ? "bg-[var(--accent-ops-soft)] text-[var(--accent-ops)]"
                          : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      )}
                    >
                      {h.status}
                    </span>
                    {canSimulateDecline && (
                      <button
                        type="button"
                        onClick={() => hospitalDecline(h.id, "ICU Full / Diverting")}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--triage-red)] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="h-3 w-3" />
                        Simulate Decline
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

          {tab === "reunify" && (
            <div className="space-y-3">
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed rounded-xl bg-[var(--accent-ops-soft)] px-3 py-2">
                Quick check for {activeCase.tagId}. For full multi-tag family search &amp; inquiries,{" "}
                <Link href="/family" className="text-[var(--accent-ops)] font-semibold hover:underline">
                  open Family Help Desk →
                </Link>
              </p>
              <div className="flex gap-1.5">
                <input
                  value={familyQuery}
                  aria-label="Search restricted clues"
                  onChange={(e) => setFamilyQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runFamilyMatch()}
                  placeholder="पक्षी का टैटू, काली घड़ी…"
                  className="flex-1 h-9 rounded-xl bg-[var(--bg-subtle)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
                />
                <button
                  type="button"
                  onClick={runFamilyMatch}
                  aria-label="Search clues"
                  className="h-9 w-9 rounded-xl inline-flex items-center justify-center bg-[var(--text-primary)] text-[var(--bg-canvas)] cursor-pointer shrink-0"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </div>
              {matches && matches.length > 0 &&
                matches.map((m) => (
                  <div
                    key={m.tagId}
                    className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-nums text-xs font-bold">{m.tagId}</span>
                      <span className="text-[10px] font-semibold text-[var(--triage-amber)]">
                        Human Review
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{m.clue}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">{m.score}</p>
                  </div>
                ))}
              {matches && matches.length === 0 && (
                <p className="text-xs text-[var(--text-muted)]">No matching clues found.</p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* FLOATING BOTTOM-CENTER VOICE COMMAND CAPSULE */}
      <div className="fixed bottom-20 md:bottom-5 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
        <div className="pointer-events-auto w-full flex justify-center">
          <VoiceBar floating />
        </div>
      </div>
      </div>
    </div>
  );
}
