"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  MapPin,
  CheckCircle2,
  Send,
  Lock,
  Plus,
  Crosshair,
  ChevronDown,
  ChevronUp,
  UserRound,
  Stethoscope,
  Sparkles,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MediaWorkspace } from "@/components/media-workspace";
import { OpsMap } from "@/components/ops-map";
import { VoiceBar } from "@/components/voice-bar";
import { ProvenanceBadge } from "@/components/status-badges";
import { canStartHospitalAlert, useSanjay, effectiveEta } from "@/lib/sanjay-store";
import {
  BODY_ZONES,
  type BodyZoneId,
  type TriageLevel,
  type IdTrait,
  type PersonProfile,
  type RescueCase,
} from "@/lib/sanjay-types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const AVPU_OPTIONS: { value: RescueCase["consciousness"]; label: string }[] = [
  { value: "Alert", label: "Alert" },
  { value: "Verbal", label: "Voice" },
  { value: "Pain", label: "Pain" },
  { value: "Unresponsive", label: "Unresponsive" },
];

const RESP_OPTIONS: NonNullable<RescueCase["respirations"]>[] = [
  "Normal",
  "Fast (>30)",
  "Absent",
];

const PULSE_OPTIONS: NonNullable<RescueCase["perfusion"]>[] = [
  "Strong",
  "Weak / Delayed",
];

export default function SpatialFieldStudio() {
  const { activeCase, demoGeneration } = useSanjay();
  return <FieldStudio key={`${demoGeneration}:${activeCase.tagId}`} />;
}

function FieldStudio() {
  const {
    activeCase,
    hospitals,
    darkMode,
    updateLocation,
    setTriage,
    acceptSuggestedTriage,
    setAgeGroup,
    setVitals,
    setConsciousness,
    verifyObservation,
    addObservation,
    addIdTrait,
    applyVisionCapture,
    logIdVaultAccess,
    createNewCase,
    selectCase,
    cases,
    sendPreAlert,
    stageMadhurajDemoRequest,
    simulateOffline,
  } = useSanjay();

  const [selectedZone, setSelectedZone] = useState<BodyZoneId | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [gpsDialogOpen, setGpsDialogOpen] = useState(false);
  const [blackConfirmOpen, setBlackConfirmOpen] = useState(false);
  const [manualLandmark, setManualLandmark] = useState(activeCase.location.landmark);
  const [newLabel, setNewLabel] = useState("");
  const [newPlane, setNewPlane] = useState<"clinical" | "id">("clinical");
  const [idCategory, setIdCategory] = useState<"tattoo" | "scar" | "watch" | "clothing" | "appearance">("appearance");
  const [muddyFlag, setMuddyFlag] = useState(false);

  const targetHospital = hospitals.find(
    (h) => h.id === (activeCase.assignedHospitalId || activeCase.recommendedHospitalId)
  );

  const ageGroup = activeCase.ageGroup ?? "adult";
  const suggested = activeCase.suggestedTriage ?? null;
  const isDemoLocation = activeCase.location.source === "DEMO_LOCATION";
  const lowGps = !isDemoLocation && activeCase.location.accuracyM > 50;
  const hasRedFlags = activeCase.clinicalObservations.some(
    (o) => o.severityFlag === "RED_FLAG"
  );
  const canAlertHospital = activeCase.triage !== null;
  const hasArrived = activeCase.status === "ARRIVED_QR_VERIFIED";
  const canStageMadhuraj =
    isDemoLocation &&
    canAlertHospital &&
    activeCase.status === "CAPTURED" &&
    !simulateOffline &&
    hospitals.some((hospital) => hospital.id === "hosp-metro" && hospital.status !== "DECLINED");

  const zoneObs = activeCase.clinicalObservations.filter(
    (o) => !selectedZone || o.bodyZone === selectedZone
  );
  const zoneIds = activeCase.idTraits.filter(
    (t) => !selectedZone || t.bodyZone === selectedZone
  );

  const isSampleObs = (obsId: string) => /^obs-(?:42|19|43)-/.test(obsId);
  const hasSampleFindings =
    !activeCase.photoThumb &&
    activeCase.clinicalObservations.some((o) => isSampleObs(o.id));
  const hasIdData = Boolean(activeCase.personProfile || activeCase.idTraits.length > 0);
  const profileSummary = vaultOpen
    ? activeCase.personProfile?.summaryLine ||
      (activeCase.idTraits.length > 0
        ? activeCase.idTraits
            .slice(0, 3)
            .map((t) => t.description)
            .join(" · ")
        : "No identifying clues recorded yet.")
    : hasIdData
    ? `${activeCase.idTraits.length} restricted ID clue${
        activeCase.idTraits.length === 1 ? "" : "s"
      } held behind Restricted ID Vault${
        hasSampleFindings ? " (sample data)" : ""
      } — open below for authorized review.`
    : "Snap or upload a photo — SANJAY drafts clinical notes and stores ID clues inside the restricted panel.";

  const acquireAutoGps = () => {
    if (!navigator.geolocation) {
      toast.warning("Geolocation unavailable — drop a manual pin");
      return;
    }
    const capturedTag = activeCase.tagId;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateLocation(
          {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy || 10,
            source: "AUTO_GPS",
          },
          capturedTag
        );
        toast.success(`GPS locked for ${capturedTag} (±${Math.round(pos.coords.accuracy)}m)`);
      },
      () => {
        toast.warning("GPS denied — drop pin manually");
        setGpsDialogOpen(true);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleTriageSelect = (lvl: Exclude<TriageLevel, null>) => {
    if (lvl === "BLACK" && activeCase.triage !== "BLACK") {
      setBlackConfirmOpen(true);
      return;
    }
    if (
      activeCase.triage === "RED" &&
      (lvl === "AMBER" || lvl === "GREEN") &&
      (hasRedFlags || activeCase.requiresFreshAck)
    ) {
      const confirmed = window.confirm(
        "Downgrade RED patient with active danger flags?"
      );
      if (!confirmed) return;
    }
    setTriage(lvl);
  };

  const handleAddEntry = () => {
    const zone = selectedZone ?? "head";
    if (!newLabel.trim()) return;
    if (newPlane === "clinical") {
      addObservation({
        bodyZone: zone,
        label: newLabel.trim(),
        severityFlag:
          zone === "head" || newLabel.toLowerCase().includes("bleed")
            ? "RED_FLAG"
            : "CAUTION",
        notes: "Added manually by responder.",
        source: "MANUAL_RESPONDER",
        verified: true,
        verifiedBy: "Responder-1",
      });
    } else {
      addIdTrait({
        category: idCategory,
        bodyZone: zone,
        description: newLabel.trim(),
        color: "Observed",
        conditionNote: muddyFlag ? "Muddy / obscured" : undefined,
        source: "MANUAL_RESPONDER",
        verified: true,
      });
      setVaultOpen(true);
    }
    setNewLabel("");
    setMuddyFlag(false);
    toast.success(newPlane === "clinical" ? "Injury logged" : "ID clue saved");
  };

  const handleVisionExtract = (
    payload: {
      personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
      suggestedTriage: Exclude<TriageLevel, null> | null;
      triageReason?: string | null;
      observations: {
        bodyZone: BodyZoneId;
        label: string;
        severityFlag: "RED_FLAG" | "CAUTION" | "INFO";
        notes: string;
        box?: [number, number, number, number];
      }[];
      photoThumb?: string | null;
      idTraits: {
        category: IdTrait["category"];
        bodyZone: BodyZoneId;
        description: string;
        color: string;
        conditionNote?: string;
      }[];
      sourceLabel: string;
    },
    targetTagId?: string
  ) => {
    const capturedTag = targetTagId ?? activeCase.tagId;
    applyVisionCapture(payload, capturedTag);
  };

  const suggestedLabel =
    suggested?.level === "AMBER" ? "YELLOW" : suggested?.level ?? "";

  return (
    <div className="flex-1 w-full">
      <div className="w-full max-w-[1320px] mx-auto px-4 lg:px-8 pt-5 pb-44 sm:pb-8 flex flex-col gap-6">
        {/* Clean Single-Row Purpose Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono-nums text-3xl sm:text-4xl font-semibold tracking-tight leading-none">
              {activeCase.tagId}
            </h1>
            <select
              aria-label="Switch active person tag"
              value={activeCase.tagId}
              onChange={(e) => selectCase(e.target.value)}
              className="h-9 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 text-xs font-mono-nums text-[var(--text-secondary)] cursor-pointer"
            >
              {cases.map((c) => (
                <option key={c.tagId} value={c.tagId}>
                  {c.tagId}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-3 text-xs font-semibold border-[var(--accent-ops-fill)]/50 text-[var(--accent-ops)]"
              onClick={() => createNewCase()}
            >
              <Plus className="h-3.5 w-3.5" />
              New Person
            </Button>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold border",
                activeCase.triage === "RED"
                  ? "bg-[var(--triage-red-soft)] text-[var(--triage-red)] border-[var(--triage-red-border)]"
                  : activeCase.triage === "AMBER"
                  ? "bg-[var(--triage-amber-soft)] text-[var(--triage-amber)] border-[var(--triage-amber-border)]"
                  : activeCase.triage === "GREEN"
                  ? "bg-[var(--triage-green-soft)] text-[var(--triage-green)] border-[var(--triage-green-border)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]"
              )}
            >
              {activeCase.triage === "AMBER"
                ? "YELLOW · Delayed"
                : activeCase.triage === "RED"
                ? "RED · Immediate"
                : activeCase.triage === "GREEN"
                ? "GREEN · Minor"
                : activeCase.triage === "BLACK"
                ? "BLACK · Expectant"
                : "Needs triage"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Dialog
              open={gpsDialogOpen}
              onOpenChange={(open) => {
                if (open) setManualLandmark(activeCase.location.landmark);
                setGpsDialogOpen(open);
              }}
            >
              <DialogTrigger asChild>
                <button
                  type="button"
                  className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer max-w-full"
                >
                  <MapPin
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      lowGps ? "text-[var(--triage-amber)]" : "text-[var(--text-muted)]"
                    )}
                  />
                  <span className="truncate max-w-[180px] sm:max-w-[240px]">
                    {isDemoLocation
                      ? activeCase.location.landmark.replace(/\s*\(Demo\)\s*$/i, "")
                      : activeCase.location.landmark}
                  </span>
                  {isDemoLocation ? (
                    <span className="rounded-full bg-[var(--triage-amber-soft)] border border-[var(--triage-amber-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--triage-amber)] shrink-0">
                      Sample coords
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "font-mono-nums text-[11px] shrink-0",
                        lowGps
                          ? "text-[var(--triage-amber)] font-semibold"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      ±{Math.round(activeCase.location.accuracyM)}m
                      {lowGps ? " · Low GPS — tap to pin" : ""}
                    </span>
                  )}
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl p-0 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-2xl">
                <div className="p-4 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)]">
                  <div>
                    <DialogTitle>Rescue Location</DialogTitle>
                    <DialogDescription>
                      Tap the map to adjust the pin if GPS signal is weak.
                    </DialogDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={acquireAutoGps}>
                    <Crosshair className="h-3.5 w-3.5" />
                    Retry GPS
                  </Button>
                </div>
                <div className="h-[320px]">
                  <OpsMap
                    tagId={activeCase.tagId}
                    location={activeCase.location}
                    hospitals={hospitals}
                    assignedHospitalId={activeCase.assignedHospitalId}
                    recommendedHospitalId={activeCase.recommendedHospitalId}
                    darkMode={darkMode}
                    allowPinDrop
                    onDropPin={(lat, lng) => {
                      updateLocation({ lat, lng, accuracyM: 12, source: "MANUAL_PIN" });
                      toast.success("Manual rescue pin placed");
                    }}
                  />
                </div>
                <div className="p-3.5 flex gap-2 border-t border-[var(--border-hairline)]">
                  <input
                    value={manualLandmark}
                    aria-label="Manual landmark"
                    onChange={(e) => setManualLandmark(e.target.value)}
                    placeholder="Landmark name"
                    className="flex-1 h-9 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      updateLocation({ landmark: manualLandmark, source: "VOICE_LANDMARK" });
                      setGpsDialogOpen(false);
                    }}
                  >
                    Save
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            {hasArrived ? (
              <Button size="sm" variant="confirm" asChild>
                <Link href="/hospital">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  View verified handoff
                </Link>
              </Button>
            ) : !canStartHospitalAlert(activeCase) ? (
              <Button size="sm" variant="outline" asChild>
                <Link href="/hospital">Open hospital handoff</Link>
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {canStageMadhuraj && (
                  <Button size="sm" variant="ghost" onClick={stageMadhurajDemoRequest}>
                    Demo: Request Madhuraj
                  </Button>
                )}
                {!canAlertHospital && (
                  <span className="text-[11px] font-medium text-[var(--triage-amber)] whitespace-nowrap">
                    Pick triage first
                  </span>
                )}
                <Button
                  size="sm"
                  disabled={!canAlertHospital}
                  title={canAlertHospital ? undefined : "Pick triage first"}
                  aria-describedby={!canAlertHospital ? "triage-prereq-hint" : undefined}
                  onClick={() => sendPreAlert()}
                  className={cn(
                    "rounded-lg h-9 px-4 font-semibold",
                    canAlertHospital
                      ? "bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-88"
                      : "border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] opacity-70"
                  )}
                >
                  <Send className="h-3.5 w-3.5" />
                  {targetHospital
                    ? targetHospital.trafficStatus === "BLOCKED"
                      ? `Alert ${targetHospital.shortName} · Blocked`
                      : `Alert ${targetHospital.shortName} · ${effectiveEta(targetHospital)}m`
                    : "Alert Hospital"}
                </Button>
                {!canAlertHospital && (
                  <span id="triage-prereq-hint" className="sr-only">
                    Select a triage priority in Step 2 before alerting a hospital.
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main 2-Column Rapid Disaster Intake */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Stage: Snap Photo / Camera / Video / Anatomical Body */}
          <section className="lg:col-span-5 surface-panel rounded-2xl overflow-hidden flex flex-col min-h-[480px]">
            <MediaWorkspace
              activeTagId={activeCase.tagId}
              observations={activeCase.clinicalObservations}
              idTraits={activeCase.idTraits}
              showIdTraits={vaultOpen}
              selectedZone={selectedZone}
              initialPhotoThumb={activeCase.photoThumb ?? null}
              onSelectZone={(z) => setSelectedZone((prev) => (prev === z ? null : z))}
              onVisionExtract={handleVisionExtract}
            />
          </section>

          {/* Right Stage: 1. AUTO PERSON ID -> 2. INJURIES -> 3. QUICK VITALS & NOTE */}
          <section className="lg:col-span-7 flex flex-col gap-6">
            {/* STEP 1 — AUTO-GENERATED PERSON ID SNAPSHOT */}
            <div className="surface-panel rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-ops)]">
                  <UserRound className="h-4 w-4" strokeWidth={1.75} />
                  1 · Identity Clues — Private ({activeCase.tagId})
                </div>

                {/* Adult / Child (JumpSTART) Toggle */}
                <div
                  className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[11px]"
                  role="group"
                  aria-label="Patient age group for triage protocol"
                >
                  {(
                    [
                      { value: "adult", label: "Adult" },
                      { value: "child", label: "Child" },
                    ] as const
                  ).map((opt) => {
                    const active = ageGroup === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAgeGroup(opt.value)}
                        className={cn(
                          "min-h-[34px] sm:min-h-[28px] px-2.5 rounded-[6px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                          active
                            ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] font-semibold shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-sm sm:text-base font-medium leading-snug text-[var(--text-primary)]">
                {profileSummary}
              </p>

              {vaultOpen && activeCase.personProfile && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                  {activeCase.personProfile.complexion && (
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Complexion
                      </span>
                      <span className="font-medium">{activeCase.personProfile.complexion}</span>
                    </div>
                  )}
                  {activeCase.personProfile.clothing && (
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Clothing
                      </span>
                      <span className="font-medium">{activeCase.personProfile.clothing}</span>
                    </div>
                  )}
                  {activeCase.personProfile.hair && (
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Hair
                      </span>
                      <span className="font-medium">{activeCase.personProfile.hair}</span>
                    </div>
                  )}
                  {activeCase.personProfile.apparentBuild && (
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Apparent Build
                      </span>
                      <span className="font-medium">{activeCase.personProfile.apparentBuild}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Collapsible Full Restricted ID Vault Details */}
              <div className="border-t border-[var(--border-hairline)] pt-2">
                <button
                  type="button"
                  aria-expanded={vaultOpen}
                  onClick={() =>
                    setVaultOpen((v) => {
                      const next = !v;
                      if (next) {
                        logIdVaultAccess(
                          "FIELD_RESPONDER",
                          "Field Unit-1",
                          `Opened ID clues for ${activeCase.tagId} on Capture`
                        );
                      }
                      return next;
                    })
                  }
                  className="w-full py-1.5 flex items-center justify-between text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    Restricted ID Vault (
                    {selectedZone
                      ? `${zoneIds.length} of ${activeCase.idTraits.length}`
                      : `${activeCase.idTraits.length} clue${
                          activeCase.idTraits.length === 1 ? "" : "s"
                        }`}
                    )
                  </span>
                  {vaultOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {vaultOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden divide-y divide-[var(--border-hairline)]"
                    >
                      {zoneIds.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSelectedZone((prev) => (prev === t.bodyZone ? null : t.bodyZone))
                          }
                          className="w-full py-2 flex items-baseline justify-between gap-3 text-left text-xs hover:bg-[var(--bg-subtle)] px-1 rounded cursor-pointer"
                        >
                          <span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {t.description}
                            </span>
                            <span className="ml-2 text-[var(--text-muted)] capitalize">
                              {t.category}
                              {t.conditionNote ? ` · ${t.conditionNote}` : ""}
                            </span>
                          </span>
                          <span className="text-[11px] font-medium text-[var(--accent-ops)] shrink-0">
                            Locate
                          </span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* AI Triage Suggestion Banner — never hide AI suggestion */}
            {suggested && (
              <div
                role="region"
                aria-label="AI triage suggestion"
                className={cn(
                  "rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3",
                  suggested.level === "RED"
                    ? "bg-[var(--triage-red-soft)] border-[var(--triage-red-border)]"
                    : suggested.level === "AMBER"
                    ? "bg-[var(--triage-amber-soft)] border-[var(--triage-amber-border)]"
                    : "bg-[var(--triage-green-soft)] border-[var(--triage-green-border)]"
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>AI suggests {suggestedLabel} — Accept?</span>
                  </div>
                  {suggested.reason && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {suggested.reason}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant={
                    suggested.level === "RED"
                      ? "danger"
                      : suggested.level === "AMBER"
                      ? "amber"
                      : "confirm"
                  }
                  onClick={() => acceptSuggestedTriage?.()}
                  className="min-h-[38px] sm:min-h-[34px] rounded-lg px-3.5 font-semibold shrink-0"
                >
                  Accept {suggestedLabel}
                </Button>
              </div>
            )}

            {/* STEP 2 — DETECTED INJURIES & TRIAGE */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--triage-red)]">
                  <Stethoscope className="h-4 w-4" strokeWidth={1.75} />
                  2 · Injuries & Priority ({zoneObs.length})
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedZone && (
                    <button
                      type="button"
                      onClick={() => setSelectedZone(null)}
                      className="text-xs text-[var(--accent-ops)] hover:underline cursor-pointer mr-2"
                    >
                      Show all
                    </button>
                  )}
                  {(["RED", "AMBER", "GREEN", "BLACK"] as Exclude<TriageLevel, null>[]).map(
                    (lvl) => {
                      const active = activeCase.triage === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleTriageSelect(lvl)}
                          className={cn(
                            "min-h-[40px] sm:min-h-[34px] px-3 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                            active
                              ? lvl === "RED"
                                ? "bg-[#b91c1c] text-white border-transparent"
                                : lvl === "AMBER"
                                ? "bg-[#f59e0b] text-[#0b0e14] border-transparent"
                                : lvl === "GREEN"
                                ? "bg-[#047857] text-white border-transparent"
                                : "bg-[#18181b] text-white border-white/25"
                              : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          {lvl === "AMBER" ? "Yellow" : lvl[0] + lvl.slice(1).toLowerCase()}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {hasSampleFindings && (
                <p className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
                  Preloaded findings below are <strong className="text-[var(--text-primary)]">sample data</strong> for {activeCase.tagId}. Attach or capture a photo to draft new camera observations.
                </p>
              )}

              <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
                {zoneObs.length === 0 ? (
                  <p className="py-5 text-xs text-[var(--text-muted)]">
                    No injuries detected yet — upload/snap a photo, tap a sample card, or add a note below.
                  </p>
                ) : (
                  zoneObs.map((obs) => {
                    const isUnverifiedAi = obs.source === "AI_VISION" && !obs.verified;
                    const isVerifiedMedic = obs.verified || obs.source === "MEDIC_CONFIRMED";
                    const isSelected = selectedZone === obs.bodyZone;
                    return (
                      <div
                        key={obs.id}
                        className={cn(
                          "py-3 flex items-start justify-between gap-3 rounded-r-lg transition-colors pl-3 pr-2 my-0.5",
                          isUnverifiedAi
                            ? "border-l-2 border-dashed border-[var(--triage-amber)] bg-[var(--triage-amber-soft)]/30"
                            : isVerifiedMedic
                            ? "border-l-2 border-solid border-[var(--triage-green)]"
                            : "border-l-2 border-solid border-[var(--accent-ops-fill)]",
                          isSelected && "bg-[var(--bg-subtle)]/70"
                        )}
                      >
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            setSelectedZone((prev) => (prev === obs.bodyZone ? null : obs.bodyZone))
                          }
                          className="flex-1 min-w-0 text-left space-y-1 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-[var(--accent-ops-fill)]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "h-2 w-2 rounded-full shrink-0",
                                obs.severityFlag === "RED_FLAG"
                                  ? "bg-[#b91c1c]"
                                  : obs.severityFlag === "CAUTION"
                                  ? "bg-[#d97706]"
                                  : "bg-[#0369a1]"
                              )}
                            />
                            <span className="text-sm font-semibold break-words [overflow-wrap:anywhere]">
                              {obs.label}
                            </span>
                            <ProvenanceBadge source={obs.source} verified={obs.verified} />
                            {isSampleObs(obs.id) && (
                              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-mono-nums uppercase tracking-wide text-[var(--text-muted)]">
                                Sample data
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] pl-4 break-words [overflow-wrap:anywhere]">
                            {obs.notes}
                          </p>
                          <div className="text-[11px] font-mono-nums text-[var(--text-muted)] pl-4">
                            {BODY_ZONES.find((z) => z.id === obs.bodyZone)?.label} ·{" "}
                            {obs.verified ? obs.verifiedBy || "Medic checked" : "Draft — review"}
                          </div>
                        </button>

                        <div className="shrink-0 pt-0.5">
                          {obs.verified ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--triage-green)]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Checked
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => verifyObservation(obs.id)}
                              className="min-h-[34px] px-2 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] underline-offset-2 hover:underline cursor-pointer"
                            >
                              Mark checked
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Compact AVPU + Resp + Pulse Rapid Assessment Grid */}
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span
                    className="w-20 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    title="Consciousness level (AVPU scale)"
                  >
                    Awareness
                  </span>
                  {AVPU_OPTIONS.map((opt) => {
                    const active = activeCase.consciousness === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setConsciousness(opt.value)}
                        className={cn(
                          "min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border text-xs transition-colors cursor-pointer",
                          active
                            ? "bg-[var(--bg-subtle-hover)] border-[var(--border-strong)] text-[var(--text-primary)] font-semibold"
                            : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  {activeCase.consciousness === "Brief LOC" && (
                    <span className="ml-1 rounded-full bg-[var(--triage-amber-soft)] border border-[var(--triage-amber-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--triage-amber)]">
                      Was briefly unconscious
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="w-20 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Breathing
                    </span>
                    {RESP_OPTIONS.map((r) => {
                      const active = activeCase.respirations === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setVitals({ respirations: r })}
                          className={cn(
                            "min-h-[38px] sm:min-h-[34px] px-2.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap",
                            active
                              ? r === "Absent"
                                ? "bg-[var(--triage-red-soft)] border-[var(--triage-red-border)] text-[var(--triage-red)] font-semibold"
                                : r === "Fast (>30)"
                                ? "bg-[var(--triage-amber-soft)] border-[var(--triage-amber-border)] text-[var(--triage-amber)] font-semibold"
                                : "bg-[var(--triage-green-soft)] border-[var(--triage-green-border)] text-[var(--triage-green)] font-semibold"
                              : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="w-12 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Pulse
                    </span>
                    {PULSE_OPTIONS.map((p) => {
                      const active = activeCase.perfusion === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setVitals({ perfusion: p })}
                          className={cn(
                            "min-h-[38px] sm:min-h-[34px] px-2.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap",
                            active
                              ? p === "Weak / Delayed"
                                ? "bg-[var(--triage-amber-soft)] border-[var(--triage-amber-border)] text-[var(--triage-amber)] font-semibold"
                                : "bg-[var(--triage-green-soft)] border-[var(--triage-green-border)] text-[var(--triage-green)] font-semibold"
                              : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          )}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Quiet Quick-Add Note (tagged MANUAL_RESPONDER) */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="inline-flex text-xs gap-1">
                <button
                  type="button"
                  onClick={() => setNewPlane("clinical")}
                  className={cn(
                    "min-h-[36px] px-2.5 py-1.5 rounded-lg cursor-pointer",
                    newPlane === "clinical"
                      ? "bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-muted)]"
                  )}
                >
                  Injury
                </button>
                <button
                  type="button"
                  onClick={() => setNewPlane("id")}
                  className={cn(
                    "min-h-[36px] px-2.5 py-1.5 rounded-lg cursor-pointer",
                    newPlane === "id"
                      ? "bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-muted)]"
                  )}
                >
                  ID Clue
                </button>
              </div>

              {newPlane === "id" && (
                <select
                  aria-label="ID clue category"
                  value={idCategory}
                  onChange={(e) => setIdCategory(e.target.value as typeof idCategory)}
                  className="h-9 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 text-xs"
                >
                  <option value="appearance">Appearance</option>
                  <option value="clothing">Clothing</option>
                  <option value="tattoo">Tattoo</option>
                  <option value="watch">Watch</option>
                  <option value="scar">Scar</option>
                </select>
              )}

              <input
                value={newLabel}
                aria-label="Add injury or ID clue"
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddEntry()}
                placeholder={`Add note on ${
                  selectedZone
                    ? BODY_ZONES.find((z) => z.id === selectedZone)?.label
                    : "Head"
                }…`}
                className="flex-1 min-w-[150px] h-9 rounded-lg bg-transparent border border-[var(--border-hairline)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent-ops-fill)]"
              />

              {newPlane === "id" && (
                <label className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={muddyFlag}
                    onChange={(e) => setMuddyFlag(e.target.checked)}
                  />
                  Muddy
                </label>
              )}

              <Button variant="outline" size="sm" className="h-9 rounded-lg px-3.5" onClick={handleAddEntry}>
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </section>
        </div>
      </div>

      {/* Sticky Voice Command Capsule */}
      <div className="fixed bottom-[76px] sm:sticky sm:bottom-4 inset-x-0 z-30 flex justify-center px-3 sm:px-4 pb-0 sm:pb-4 pointer-events-none">
        <div className="pointer-events-auto w-full flex justify-center">
          <VoiceBar floating />
        </div>
      </div>

      <Dialog open={blackConfirmOpen} onOpenChange={setBlackConfirmOpen}>
        <DialogContent className="max-w-sm rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-2xl">
          <DialogTitle>
            {ageGroup === "child" ? "Confirm JumpSTART BLACK" : "Confirm START BLACK"}
          </DialogTitle>
          <DialogDescription>
            Mark patient Expectant / Deceased only after airway repositioning confirms no breathing.
          </DialogDescription>
          {ageGroup === "child" && (
            <div className="rounded-lg border border-[var(--triage-amber-border)] bg-[var(--triage-amber-soft)] p-3 text-xs text-[var(--text-primary)] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-[var(--triage-amber)] shrink-0 mt-0.5" />
              <span>
                <strong>JumpSTART paediatric rule:</strong> If a child is apneic with a palpable pulse, deliver <strong>5 rescue breaths</strong> before assigning BLACK (Expectant).
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" size="sm" onClick={() => setBlackConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-[#18181b] text-white hover:bg-[#27272a]"
              onClick={() => {
                setTriage("BLACK");
                setBlackConfirmOpen(false);
              }}
            >
              Confirm BLACK
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
