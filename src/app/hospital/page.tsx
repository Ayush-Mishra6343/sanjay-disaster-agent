"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Lock,
  QrCode,
  User,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { QrScanner } from "@/components/qr-scanner";
import { BodyMap } from "@/components/body-map";
import { OpsMap, mapTagForCase } from "@/components/ops-map";
import { CaseStatusBadge, ProvenanceBadge } from "@/components/status-badges";
import { canAcknowledgeHospitalUpdate, effectiveEta, isHospitalRequestPending, useSanjay } from "@/lib/sanjay-store";
import { parseQrWristbandSearch, type ParsedQrWristband } from "@/lib/qr-payload";
import type { BodyZoneId, Hospital, TrafficStatus } from "@/lib/sanjay-types";
import { cn } from "@/lib/utils";

function trafficMeta(status: TrafficStatus = "CLEAR", delay = 0) {
  switch (status) {
    case "BLOCKED":
      return { label: "Blocked", dot: "bg-[#dc2626]", text: "text-[var(--triage-red)]" };
    case "HEAVY":
      return {
        label: `Heavy +${delay}m`,
        dot: "bg-[#ea580c]",
        text: "text-[#c2410c] dark:text-[#fb923c]",
      };
    case "MODERATE":
      return { label: `Slow +${delay}m`, dot: "bg-[#d97706]", text: "text-[var(--triage-amber)]" };
    default:
      return { label: "Clear", dot: "bg-[#10b981]", text: "text-[var(--triage-green)]" };
  }
}

function readableWristbandStatus(status: string | null | undefined): string {
  switch (status) {
    case "ARRIVED_QR_VERIFIED":
      return "Arrived when generated";
    case "ACCEPTED":
    case "RE_ACKNOWLEDGED":
      return "On the way (Hospital accepted)";
    case "DETERIORATION_UPDATE":
      return "Urgent update · Ack required";
    case "HOSPITAL_DECLINED":
      return "Hospital declined · Rerouting";
    case "ALERT_SENT":
      return "Awaiting hospital acceptance";
    case "CAPTURED":
    case "HOSPITAL_QUERYING":
      return "At scene";
    default:
      return "Unavailable";
  }
}

export default function SpatialHospitalErPage() {
  const { activeCase, cases, selectCase, demoGeneration } = useSanjay();
  const [scannedNotice, setScannedNotice] = useState<{ tagId: string; ok: boolean; message: string; payload: string } | null>(null);
  const [openedWristband, setOpenedWristband] = useState<ParsedQrWristband | null>(null);
  const [dismissedExternal, setDismissedExternal] = useState(false);
  const consumedQrRef = useRef<string | null>(null);

  useEffect(() => {
    setOpenedWristband(parseQrWristbandSearch(window.location.search));
  }, []);

  useEffect(() => {
    if (!openedWristband || dismissedExternal || consumedQrRef.current === openedWristband.rawQr) return;
    const match = cases.find((c) => c.tagId.toUpperCase() === openedWristband.tagId);
    if (!match) return;

    consumedQrRef.current = openedWristband.rawQr;
    selectCase(match.tagId);
    setScannedNotice({
      tagId: match.tagId,
      ok: true,
      payload: openedWristband.payload,
      message: `Wristband opened for ${match.tagId}. Verify arrival from this case after hospital acceptance.`,
    });
  }, [openedWristband, cases, selectCase, dismissedExternal]);

  const externalWristband = openedWristband && !scannedNotice ? openedWristband : null;
  const activeNotice = scannedNotice?.tagId === activeCase.tagId ? scannedNotice : null;

  // Dedicated cross-device view when a phone scans a wristband (e.g. SJ-044 / SJ-045) not stored in the phone's localStorage
  if (externalWristband && !dismissedExternal) {
    const isDecoy = externalWristband.tagId === "SJ-999";
    const triageLabel =
      externalWristband.triage === "AMBER" ? "YELLOW" : externalWristband.triage;
    const triageTone =
      triageLabel === "RED"
        ? "bg-[#dc2626] text-white"
        : triageLabel === "YELLOW"
          ? "bg-[#f59e0b] text-[#0b0e14]"
          : triageLabel === "GREEN"
            ? "bg-[#047857] text-white"
            : "bg-[#27272a] text-white";

    return (
      <div className="flex-1 w-full">
        <div className="w-full max-w-xl mx-auto px-4 pt-8 pb-28 space-y-5">
          <div
            role="status"
            className={cn(
              "rounded-2xl border p-6 space-y-5 surface-panel",
              isDecoy ? "border-[var(--triage-red-border)]" : "border-[var(--border-strong)]"
            )}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <p className="font-mono-nums text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  {isDecoy ? "Wrong-Patient Test Tag" : "Scanned Patient Wristband"}
                </p>
                <h1 className="font-mono-nums text-4xl font-bold tracking-tight mt-1">
                  {externalWristband.tagId}
                </h1>
              </div>
              <span className={cn("rounded-md px-3 py-1 font-mono-nums text-xs font-bold uppercase", triageTone)}>
                {triageLabel}
              </span>
            </div>

            {isDecoy ? (
              <div className="rounded-xl bg-[var(--triage-red-soft)] border border-[var(--triage-red-border)] p-4 text-xs font-medium text-[var(--triage-red)] flex items-start gap-2.5">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  This is the <strong>SJ-999 decoy wristband</strong> used to verify mix-up blocking at Hospital Reception. It is not a real patient record.
                </span>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-hairline)]">
                  <span className="text-xs text-[var(--text-muted)]">Wristband status</span>
                  <span className="font-medium text-right">
                    {readableWristbandStatus(externalWristband.status)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-hairline)]">
                  <span className="text-xs text-[var(--text-muted)]">Hospital</span>
                  <span className="font-medium text-right">
                    {externalWristband.hospital ?? "Pending assignment"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-hairline)]">
                  <span className="text-xs text-[var(--text-muted)]">Location</span>
                  <span className="font-medium text-right">
                    {externalWristband.landmark ?? "Kanpur sector"}
                  </span>
                </div>
                {externalWristband.alertVersion && (
                  <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-hairline)]">
                    <span className="text-xs text-[var(--text-muted)]">Alert version</span>
                    <span className="font-mono-nums font-semibold">
                      v{externalWristband.alertVersion}
                    </span>
                  </div>
                )}
                <div className="rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  This snapshot may be out of date. Open the patient&apos;s live case at Hospital Reception to check arrival.
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => setDismissedExternal(true)}
              >
                Open this device&apos;s queue ({activeCase.tagId})
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <HospitalEr
      key={`${demoGeneration}:${activeCase.tagId}`}
      initialQr={activeNotice?.payload ?? ""}
      initialNotice={activeNotice}
    />
  );
}

function HospitalEr({
  initialQr = "",
  initialNotice = null,
}: {
  initialQr?: string;
  initialNotice?: { ok: boolean; message: string; payload: string } | null;
}) {
  const {
    activeCase,
    cases,
    selectCase,
    hospitals,
    darkMode,
    hospitalAccept,
    hospitalDecline,
    cycleHospitalTraffic,
    approveReroute,
    hospitalAcknowledgeUpdate,
    scanQrArrival,
    logIdVaultAccess,
  } = useSanjay();

  const [tab, setTab] = useState<"qr" | "body" | "vault">("qr");
  const [selectedZone, setSelectedZone] = useState<BodyZoneId | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [badgeInput, setBadgeInput] = useState("");
  const [qrInput, setQrInput] = useState(initialQr);
  const [qrVerifying, setQrVerifying] = useState(false);
  const [scanResult, setScanResult] = useState<{ ok: boolean; message: string } | null>(
    initialNotice ? { ok: initialNotice.ok, message: initialNotice.message } : null
  );

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!initialNotice) return;
    setQrInput(initialNotice.payload);
    setScanResult({ ok: initialNotice.ok, message: initialNotice.message });
  }, [initialNotice]);

  const canAcknowledge = canAcknowledgeHospitalUpdate(activeCase);
  const qrBlockedReason =
    activeCase.status === "ARRIVED_QR_VERIFIED"
      ? "Arrival is already QR-verified for this tag."
      : canAcknowledge
        ? `Acknowledge Alert v${activeCase.alertVersion} before QR arrival verification.`
        : activeCase.status !== "ACCEPTED" && activeCase.status !== "RE_ACKNOWLEDGED"
          ? "Hospital must accept this request before QR arrival verification."
          : activeCase.requiresFreshAck
            ? "Fresh ER acknowledgement is required before QR arrival verification."
            : null;
  const qrDisabled = qrBlockedReason !== null || qrVerifying;

  const assignedHosp = hospitals.find((h) => h.id === activeCase.assignedHospitalId);
  const recommendedHosp = hospitals.find((h) => h.id === activeCase.recommendedHospitalId);
  const canDeclineMadhuraj =
    assignedHosp?.id === "hosp-metro" &&
    assignedHosp.status !== "DECLINED" &&
    isHospitalRequestPending(activeCase, assignedHosp.id);
  const canAcceptAssignedHospital =
    assignedHosp &&
    isHospitalRequestPending(activeCase, assignedHosp.id) &&
    assignedHosp.status !== "DECLINED" &&
    !assignedHosp.icuFull &&
    (assignedHosp.traumaBeds > 0 || activeCase.reservedHospitalIds?.includes(assignedHosp.id)) &&
    assignedHosp.trafficStatus !== "BLOCKED";

  const sortedHospitals = useMemo<Hospital[]>(() => {
    return [...hospitals].sort((a, b) => {
      const aBlocked = a.status === "DECLINED" || a.icuFull || a.trafficStatus === "BLOCKED";
      const bBlocked = b.status === "DECLINED" || b.icuFull || b.trafficStatus === "BLOCKED";
      if (aBlocked !== bBlocked) return aBlocked ? 1 : -1;
      return effectiveEta(a) - effectiveEta(b);
    });
  }, [hospitals]);

  const handleUnlockVault = () => {
    if (!badgeInput.trim()) return;
    logIdVaultAccess(
      "ER_ID_LIAISON",
      badgeInput.trim(),
      "Missing-person identification check"
    );
    setVaultUnlocked(true);
  };

  const handleScan = async (value: string) => {
    if (qrBlockedReason !== null || qrVerifying) {
      if (qrBlockedReason) {
        setScanResult({ ok: false, message: qrBlockedReason });
      }
      return;
    }
    setQrVerifying(true);
    try {
      const res = await scanQrArrival(value, "ER Desk — Nurse Priya");
      if (!mountedRef.current) return;
      setScanResult(res);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(res.ok ? [40] : [70, 40, 70]);
      }
    } finally {
      if (mountedRef.current) setQrVerifying(false);
    }
  };

  const awaitingDispatch = canDeclineMadhuraj ||
    activeCase.status === "HOSPITAL_DECLINED" ||
    Boolean(canAcceptAssignedHospital);
  const routingPanel = (
    <details open={awaitingDispatch} className="surface-panel rounded-lg">
      <summary className="min-h-12 cursor-pointer rounded-md px-4 py-3 text-sm font-semibold sm:px-5">
        Hospitals and traffic
        <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">Simulated capacity and ETA</span>
      </summary>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="lg:col-span-5 h-[260px] rounded-md overflow-hidden border border-[var(--border-hairline)]">
            <OpsMap
              tagId={activeCase.tagId}
              allTags={[mapTagForCase(activeCase, hospitals)]}
              location={activeCase.location}
              hospitals={hospitals}
              assignedHospitalId={activeCase.assignedHospitalId}
              recommendedHospitalId={activeCase.recommendedHospitalId}
              darkMode={darkMode}
            />
          </div>

          <div className="lg:col-span-7 flex flex-col">
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
              <h2 className="text-sm font-semibold">Receiving hospitals</h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                Click traffic status to simulate delay
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {sortedHospitals.map((h) => {
                const tMeta = trafficMeta(h.trafficStatus, h.trafficDelayMin);
                const effEta = effectiveEta(h);
                const isAssigned = activeCase.assignedHospitalId === h.id;
                const isRec = activeCase.recommendedHospitalId === h.id;
                const isUnavailable =
                  h.status === "DECLINED" || h.icuFull || h.trafficStatus === "BLOCKED";
                const bypassPill =
                  h.trafficStatus === "BLOCKED"
                    ? "Skipped · Blocked"
                    : h.icuFull
                    ? "Skipped · ICU full"
                    : h.traumaBeds === 0
                    ? "Skipped · 0 beds"
                    : h.status === "DECLINED"
                    ? "Skipped · Declined"
                    : null;
                const etaDisplay =
                  h.trafficStatus === "BLOCKED"
                    ? "—"
                    : (h.trafficDelayMin ?? 0) > 0
                    ? `${effEta}m (${h.etaMinutes}+${h.trafficDelayMin})`
                    : `${effEta}m`;

                return (
                  <motion.div
                    key={h.id}
                    layout
                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-[200px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {h.name}
                        </span>
                        {isAssigned && (
                          <span className="text-[11px] font-semibold text-[var(--triage-green)]">
                            · Assigned
                          </span>
                        )}
                        {!isAssigned && isRec && !isUnavailable && (
                          <span className="text-[11px] font-semibold text-[var(--accent-ops)]">
                            · Recommended
                          </span>
                        )}
                        {bypassPill && (
                          <span className="rounded-full bg-[var(--triage-red-soft)] text-[var(--triage-red)] px-2 py-0.5 text-[10px] font-semibold">
                            {bypassPill}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] font-mono-nums">
                        {h.traumaBeds === 1 ? "1 bed" : `${h.traumaBeds} beds`} · ICU {h.icuFull ? "Full" : "Open"} ·{" "}
                        {h.corridorName ?? "Main corridor"}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <button
                        type="button"
                        onClick={() => cycleHospitalTraffic(h.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer",
                          tMeta.text
                        )}
                        title="Simulate traffic change and rescore hospitals"
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", tMeta.dot)} />
                        {tMeta.label}
                      </button>

                      <span className="font-mono-nums text-sm font-semibold min-w-[54px] text-right">
                        {etaDisplay}
                      </span>

                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
    </details>
  );

  return (
    <div className="flex-1 w-full">
      <div className="w-full max-w-[1320px] mx-auto px-4 lg:px-8 pt-5 pb-32 md:pb-12 flex flex-col gap-7">
        {/* Urgent v2 Deterioration Banner */}
        <AnimatePresence>
          {activeCase.requiresFreshAck && (
            <motion.div
              role="alert"
              aria-live="assertive"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-lg border border-[var(--triage-red-border)] bg-[var(--triage-red-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[var(--text-primary)]"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                <ShieldAlert className="h-5 w-5 shrink-0 text-[var(--triage-red)]" aria-hidden="true" />
                <span>
                  Deterioration update (v{activeCase.alertVersion}).
                  {canAcknowledge
                    ? " Acknowledge before completing handoff."
                    : " Hospital acceptance is required before acknowledgement."}
                </span>
              </div>
              {canAcknowledge && (
                <button
                  type="button"
                  onClick={() => hospitalAcknowledgeUpdate("ER Desk")}
                  className="min-h-10 rounded-md bg-[var(--triage-red-fill)] text-white px-3.5 py-2 text-sm font-semibold hover:opacity-90 cursor-pointer"
                >
                  Acknowledge v{activeCase.alertVersion}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quiet Header */}
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight">
                Hospital Reception · <span className="font-mono-nums">{activeCase.tagId}</span>
              </h1>
              <select
                aria-label="Switch incoming patient tag"
                value={activeCase.tagId}
                onChange={(e) => selectCase(e.target.value)}
                className="h-7 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 text-xs font-mono-nums text-[var(--text-secondary)] cursor-pointer"
              >
                {cases.map((c) => (
                  <option key={c.tagId} value={c.tagId}>
                    {c.tagId}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {assignedHosp?.name ?? recommendedHosp?.name ?? "Awaiting assignment"} ·{" "}
              <span className="font-mono-nums text-[var(--text-secondary)]">
                {activeCase.arrivedAt ? "Received " : "ETA "}
                {activeCase.arrivedAt ?? (assignedHosp
                  ? assignedHosp.trafficStatus === "BLOCKED"
                    ? "Blocked"
                    : `${effectiveEta(assignedHosp)}m`
                  : recommendedHosp
                  ? `${effectiveEta(recommendedHosp)}m`
                  : "—")}
              </span>
              <span className="mx-2">·</span>
              Traffic feed: simulated
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CaseStatusBadge status={activeCase.status} />
            {canDeclineMadhuraj && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-lg border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--triage-red)] hover:border-[var(--triage-red-border)] font-normal"
                  onClick={() => hospitalDecline("hosp-metro", "ICU Full / No Neuro Slot")}
                >
                  Simulate Madhuraj Decline
                </Button>
              )}
            {activeCase.status === "HOSPITAL_DECLINED" && recommendedHosp && (
              <Button variant="ops" size="sm" className="rounded-lg" onClick={approveReroute}>
                Approve Reroute → {recommendedHosp.shortName}
              </Button>
            )}
            {canAcceptAssignedHospital && (
                <Button
                  variant="confirm"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => hospitalAccept(assignedHosp.id)}
                >
                  Accept Request
                </Button>
              )}
          </div>
        </header>

        {awaitingDispatch && routingPanel}

        {/* Arrival verification and clinical observations */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-5 border-t border-[var(--border-hairline)]">
          {/* Arrival verification and case tools */}
          <div className="lg:col-span-7 lg:col-start-6 lg:row-start-1 surface-panel rounded-lg overflow-hidden">
            <div className="px-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-x-4">
              {(
                [
                  { id: "qr", label: "Scan QR", icon: QrCode },
                  { id: "body", label: "Injury Map", icon: User },
                  { id: "vault", label: "Private ID Clues", icon: Lock },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    aria-pressed={active}
                    className={cn(
                      "relative min-h-11 py-3 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer",
                      active
                        ? "text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                    {item.label}
                    {active && (
                      <motion.span
                        layoutId="sanjay-er-tab-line"
                        transition={{ duration: 0.16 }}
                        className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--text-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
              >
                {tab === "qr" && (
                  <div className="p-5 space-y-4">
                    {activeCase.status === "ARRIVED_QR_VERIFIED" && activeCase.arrivedAt ? (
                      <div role="status" className="rounded-md border border-[var(--triage-green-border)] bg-[var(--triage-green-soft)] p-4 flex items-start gap-3">
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--triage-green)]" aria-hidden="true" />
                        <div className="min-w-0 space-y-1">
                          <h2 className="text-base font-semibold text-[var(--triage-green)]">Arrival verified by QR</h2>
                          <p className="text-sm text-[var(--text-primary)]">{activeCase.arrivedHospital}</p>
                          <p className="text-xs font-mono-nums text-[var(--text-secondary)]">
                            {activeCase.arrivedAt}{activeCase.arrivedConfirmedBy ? ` · ${activeCase.arrivedConfirmedBy}` : ""}
                          </p>
                        </div>
                      </div>
                    ) : qrBlockedReason && (
                      <div
                        role="status"
                        className={cn(
                          "rounded-lg px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 border",
                          activeCase.status === "ARRIVED_QR_VERIFIED"
                            ? "bg-[var(--triage-green-soft)] border-[var(--triage-green-border)] text-[var(--triage-green)]"
                            : "bg-[var(--triage-amber-soft)] border-[var(--triage-amber-border)] text-[var(--triage-amber)]"
                        )}
                      >
                        {activeCase.status === "ARRIVED_QR_VERIFIED" ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        ) : (
                          <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        )}
                        <span>{qrBlockedReason}</span>
                      </div>
                    )}

                    {!qrBlockedReason && (
                      <QrScanner key={activeCase.tagId} onScan={handleScan} />
                    )}

                    {activeCase.status !== "ARRIVED_QR_VERIFIED" && (
                      <>
                        <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border-hairline)]">
                          <input
                            value={qrInput}
                            disabled={qrDisabled}
                            aria-label="Scanned QR tag value"
                            onChange={(e) => setQrInput(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && !qrDisabled && void handleScan(qrInput)}
                            placeholder={`Paste QR payload (e.g. ${activeCase.tagId})`}
                            className="flex-1 min-w-[200px] h-9 rounded-lg bg-transparent border border-[var(--border-hairline)] px-3 font-mono-nums text-xs uppercase focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)] disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                          <Button
                            variant="confirm"
                            size="sm"
                            disabled={qrDisabled}
                            className="h-9 rounded-lg px-4"
                            onClick={() => void handleScan(qrInput)}
                          >
                            {qrVerifying ? "Verifying…" : "Verify"}
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                          <span className="font-medium">Demo checks:</span>
                          <button
                            type="button"
                            disabled={qrDisabled}
                            onClick={() => void handleScan("SJ-999|YELLOW")}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--triage-red)] hover:border-[var(--triage-red-border)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <XCircle className="h-3 w-3" />
                            Test wrong tag (SJ-999)
                          </button>
                          <button
                            type="button"
                            disabled={qrDisabled}
                            onClick={() =>
                              void handleScan(
                                `${activeCase.tagId}|${activeCase.triage ?? "UNASSIGNED"}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--triage-green)] hover:border-[var(--triage-green-border)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Test valid tag ({activeCase.tagId})
                          </button>
                        </div>
                      </>
                    )}

                    {scanResult && activeCase.status !== "ARRIVED_QR_VERIFIED" && (
                      <motion.div
                        key={`${scanResult.ok}-${scanResult.message}`}
                        role="alert"
                        initial={{ opacity: 0, x: 0 }}
                        animate={
                          scanResult.ok
                            ? { opacity: 1, scale: [0.98, 1] }
                            : { opacity: 1, x: [0, -8, 8, -5, 5, 0] }
                        }
                        transition={{ duration: scanResult.ok ? 0.2 : 0.36 }}
                        className={cn(
                          "rounded-lg px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 border",
                          scanResult.ok
                            ? "bg-[var(--triage-green-soft)] border-[var(--triage-green-border)] text-[var(--triage-green)]"
                            : "bg-[var(--triage-red-soft)] border-[var(--triage-red-border)] text-[var(--triage-red)]"
                        )}
                      >
                        {scanResult.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                        )}
                        {scanResult.message}
                      </motion.div>
                    )}
                  </div>
                )}

                {tab === "body" && (
                  <BodyMap
                    observations={activeCase.clinicalObservations}
                    idTraits={activeCase.idTraits}
                    showIdTraits={vaultUnlocked}
                    selectedZone={selectedZone}
                    onSelectZone={(z) => setSelectedZone((prev) => (prev === z ? null : z))}
                  />
                )}

                {tab === "vault" && (
                  <div className="p-5 space-y-4">
                    {!vaultUnlocked ? (
                      <div className="space-y-3 max-w-md">
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          Tattoos, scars, watches, and clothing clues are separated from the
                          clinical ER stream. Unlocking appends an audit record.
                        </p>
                        <div className="flex gap-2">
                          <input
                            value={badgeInput}
                            aria-label="Liaison name and badge"
                            onChange={(e) => setBadgeInput(e.target.value)}
                            placeholder="Name & badge # for audit trail"
                            className="flex-1 h-9 rounded-lg bg-transparent border border-[var(--border-hairline)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
                          />
                          <Button
                            size="sm"
                            disabled={!badgeInput.trim()}
                            className="h-9 rounded-lg px-4"
                            onClick={handleUnlockVault}
                          >
                            Unlock
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="divide-y divide-[var(--border-hairline)]">
                          {activeCase.idTraits.map((t) => (
                            <div
                              key={t.id}
                              className="py-2.5 flex items-baseline justify-between gap-3"
                            >
                              <div>
                                <span className="text-sm font-medium">{t.description}</span>
                                <span className="ml-2 text-xs text-[var(--text-muted)] capitalize">
                                  {t.category} · {t.bodyZone} · {t.color}
                                  {t.conditionNote ? ` · ${t.conditionNote}` : ""}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1 pt-2 border-t border-[var(--border-hairline)]">
                          {activeCase.idAuditLog.map((log) => (
                            <p
                              key={log.id}
                              className="font-mono-nums text-[10px] text-[var(--text-muted)]"
                            >
                              {log.timestamp} · {log.actorName} ({log.actorRole}) — {log.reason}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Clinical observations */}
          <div className="lg:col-span-5 lg:col-start-1 lg:row-start-1 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">Reported Injuries</h2>
              <span className="font-mono-nums text-[11px] text-[var(--text-muted)]">
                Alert v{activeCase.alertVersion}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {activeCase.clinicalObservations.length === 0 && (
                <p className="py-3 text-sm text-[var(--text-muted)]">No clinical observations recorded yet.</p>
              )}
              {(() => {
                const ordered = [...activeCase.clinicalObservations].sort(
                  (a, b) => b.alertVersion - a.alertVersion
                );
                const hasV2 = ordered.some((o) => o.alertVersion > 1);
                return ordered.map((obs, idx) => {
                  const prev = idx > 0 ? ordered[idx - 1] : null;
                  const showV2Divider = idx === 0 && obs.alertVersion > 1;
                  const showV1Divider =
                    hasV2 && prev && prev.alertVersion > 1 && obs.alertVersion <= 1;
                  return (
                    <div key={obs.id} className="space-y-0">
                      {showV2Divider && (
                        <div className="pb-2 pt-0.5 flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--triage-red-soft)] border border-[var(--triage-red-border)] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[var(--triage-red)] uppercase">
                            v{obs.alertVersion} ESCALATION — NEW
                          </span>
                          <span className="flex-1 h-px bg-[var(--triage-red-border)]" />
                        </div>
                      )}
                      {showV1Divider && (
                        <div className="pt-3 pb-1 flex items-center gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Initial Pre-Alert (v1)
                          </span>
                          <span className="flex-1 h-px bg-[var(--border-hairline)]" />
                        </div>
                      )}
                      <div className="py-3.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <span className="inline-flex items-start gap-2 text-sm font-medium min-w-0 break-words [overflow-wrap:anywhere]">
                            <span
                              className={cn(
                                "h-2 w-2 rounded-full shrink-0 mt-1.5",
                                obs.severityFlag === "RED_FLAG" ? "bg-[#dc2626]" : "bg-[#d97706]"
                              )}
                            />
                            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                              {obs.label}
                            </span>
                          </span>
                          <span className="font-mono-nums text-[10px] text-[var(--text-muted)] shrink-0">
                            {obs.timestamp}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] pl-4 break-words [overflow-wrap:anywhere]">
                          {obs.notes}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pl-4 pt-0.5">
                          <ProvenanceBadge source={obs.source} verified={obs.verified} />
                          <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                            v{obs.alertVersion}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

          </div>
        </section>

        {!awaitingDispatch && routingPanel}
      </div>
    </div>
  );
}
