"use client";

import { useState } from "react";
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
import { useSanjay, effectiveEta } from "@/lib/sanjay-store";
import {
  BODY_ZONES,
  type BodyZoneId,
  type TriageLevel,
  type IdTrait,
  type PersonProfile,
} from "@/lib/sanjay-types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export default function SpatialFieldStudio() {
  const {
    activeCase,
    hospitals,
    darkMode,
    updateLocation,
    setTriage,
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

  const zoneObs = activeCase.clinicalObservations.filter(
    (o) => !selectedZone || o.bodyZone === selectedZone
  );
  const zoneIds = activeCase.idTraits.filter(
    (t) => !selectedZone || t.bodyZone === selectedZone
  );

  const profileSummary =
    activeCase.personProfile?.summaryLine ||
    (activeCase.idTraits.length > 0
      ? activeCase.idTraits
          .slice(0, 3)
          .map((t) => t.description)
          .join(" · ")
      : "Snap or upload a photo — SANJAY auto-creates a visual ID tag");

  const acquireAutoGps = () => {
    if (!navigator.geolocation) {
      toast.warning("Geolocation unavailable — drop a manual pin");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy || 10,
          source: "AUTO_GPS",
        });
        toast.success(`GPS locked (±${Math.round(pos.coords.accuracy)}m)`);
      },
      () => {
        toast.warning("GPS denied — drop pin manually");
        setGpsDialogOpen(true);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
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
        notes: "Added by responder.",
        source: "VOICE_RESPONDER",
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
        source: "VOICE_RESPONDER",
        verified: true,
      });
      setVaultOpen(true);
    }
    setNewLabel("");
    setMuddyFlag(false);
    toast.success(newPlane === "clinical" ? "Injury logged" : "ID clue saved");
  };

  const handleVisionExtract = (payload: {
    personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
    suggestedTriage: Exclude<TriageLevel, null> | null;
    triageReason?: string | null;
    observations: {
      bodyZone: BodyZoneId;
      label: string;
      severityFlag: "RED_FLAG" | "CAUTION" | "INFO";
      notes: string;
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
  }) => {
    applyVisionCapture(payload);
  };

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
              className="h-8 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 text-xs font-mono-nums text-[var(--text-secondary)] cursor-pointer"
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
              className="h-8 rounded-full px-3 text-xs font-semibold border-[var(--accent-ops-fill)]/50 text-[var(--accent-ops)]"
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
                : "Auto-tagging ready"}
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
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer max-w-full"
                >
                  <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate max-w-[180px] sm:max-w-[240px]">
                    {activeCase.location.landmark}
                  </span>
                  <span className="font-mono-nums text-[11px] text-[var(--text-muted)] shrink-0">
                    ±{Math.round(activeCase.location.accuracyM)}m
                  </span>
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

            <Button
              size="sm"
              onClick={() => sendPreAlert()}
              className="rounded-lg h-9 px-4 bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-88 font-semibold"
            >
              <Send className="h-3.5 w-3.5" />
              {targetHospital
                ? targetHospital.trafficStatus === "BLOCKED"
                  ? `Alert ${targetHospital.shortName} · Blocked`
                  : `Alert ${targetHospital.shortName} · ${effectiveEta(targetHospital)}m`
                : "Alert Hospital"}
            </Button>
          </div>
        </header>

        {/* Main 2-Column Rapid Disaster Intake */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Stage: Snap Photo / Camera / Video / Anatomical Body */}
          <section className="lg:col-span-5 surface-panel rounded-2xl overflow-hidden flex flex-col min-h-[480px]">
            <MediaWorkspace
              observations={activeCase.clinicalObservations}
              idTraits={activeCase.idTraits}
              showIdTraits={vaultOpen}
              selectedZone={selectedZone}
              initialPhotoThumb={activeCase.photoThumb ?? null}
              onSelectZone={(z) => setSelectedZone((prev) => (prev === z ? null : z))}
              onVisionExtract={handleVisionExtract}
            />
          </section>

          {/* Right Stage: 1. AUTO PERSON ID -> 2. INJURIES -> 3. DISPATCH */}
          <section className="lg:col-span-7 flex flex-col gap-6">
            {/* STEP 1 — AUTO-GENERATED PERSON ID SNAPSHOT */}
            <div className="surface-panel rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-ops)]">
                  <UserRound className="h-4 w-4" strokeWidth={1.75} />
                  1 · Auto Person ID ({activeCase.tagId})
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-[var(--text-muted)]">
                  <Sparkles className="h-3 w-3" />
                  Auto-tagged · no name assumed
                </span>
              </div>

              <p className="text-base sm:text-lg font-semibold leading-snug text-[var(--text-primary)]">
                {profileSummary}
              </p>

              {activeCase.personProfile && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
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
                      : `${activeCase.idTraits.length} clues`}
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
                          <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300 shrink-0">Locate</span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* STEP 2 — AUTO-LOGGED INJURIES (Zero forced 7-button confirmation wall!) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--triage-red)]">
                  <Stethoscope className="h-4 w-4" strokeWidth={1.75} />
                  2 · Detected Injuries ({zoneObs.length})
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
                          onClick={() => {
                            if (lvl === "BLACK" && activeCase.triage !== "BLACK") {
                              setBlackConfirmOpen(true);
                              return;
                            }
                            setTriage(lvl);
                          }}
                          className={cn(
                            "h-7 px-2.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer",
                            active
                              ? lvl === "RED"
                                ? "bg-[#dc2626] text-white border-transparent"
                                : lvl === "AMBER"
                                ? "bg-[#d97706] text-white border-transparent"
                                : lvl === "GREEN"
                                ? "bg-[#059669] text-white border-transparent"
                                : "bg-[#18181b] text-white border-white/25"
                              : "border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          )}
                        >
                          {lvl === "AMBER" ? "Yellow" : lvl[0] + lvl.slice(1).toLowerCase()}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)]">
                {zoneObs.length === 0 ? (
                  <p className="py-5 text-xs text-[var(--text-muted)]">
                    No injuries detected yet — upload/snap a photo or speak a note below.
                  </p>
                ) : (
                  zoneObs.map((obs) => (
                    <div
                      key={obs.id}
                      onClick={() =>
                        setSelectedZone((prev) => (prev === obs.bodyZone ? null : obs.bodyZone))
                      }
                      className="py-3 flex items-start justify-between gap-4 cursor-pointer hover:bg-[var(--bg-subtle)]/60 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full shrink-0",
                              obs.severityFlag === "RED_FLAG" ? "bg-[#ef4444]" : "bg-[#f59e0b]"
                            )}
                          />
                          <span className="text-sm font-semibold break-words [overflow-wrap:anywhere]">{obs.label}</span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] pl-4 break-words [overflow-wrap:anywhere]">{obs.notes}</p>
                        <div className="text-[11px] font-mono-nums text-[var(--text-muted)] pl-4">
                          {BODY_ZONES.find((z) => z.id === obs.bodyZone)?.label} ·{" "}
                          {obs.verified ? "Medic checked" : "Auto-logged"}
                        </div>
                      </div>

                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                        {obs.verified ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--triage-green)]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Checked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => verifyObservation(obs.id)}
                            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline-offset-2 hover:underline cursor-pointer"
                          >
                            Mark checked
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Compact AVPU Row */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                <span className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mr-1">
                  AVPU:
                </span>
                {(["Alert", "Verbal", "Pain", "Brief LOC", "Unresponsive"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setConsciousness(c)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg transition-colors cursor-pointer",
                      activeCase.consciousness === c
                        ? "bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Quiet Quick-Add Note */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="inline-flex text-xs gap-1">
                <button
                  type="button"
                  onClick={() => setNewPlane("clinical")}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg cursor-pointer",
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
                    "px-2.5 py-1.5 rounded-lg cursor-pointer",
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

      <p className="hidden sm:block text-center text-[11px] text-[var(--text-muted)] px-4 pb-2">
        Tap <strong className="text-[var(--text-primary)]">New Person</strong> for another casualty — every tag pins live onto the Kanpur 3D map and becomes searchable on Family Help Desk.
      </p>
      <div className="fixed bottom-[76px] sm:sticky sm:bottom-4 inset-x-0 z-30 flex justify-center px-3 sm:px-4 pb-0 sm:pb-4 pointer-events-none">
        <div className="pointer-events-auto w-full flex justify-center">
          <VoiceBar floating />
        </div>
      </div>

      <Dialog open={blackConfirmOpen} onOpenChange={setBlackConfirmOpen}>
        <DialogContent className="max-w-sm rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] shadow-2xl">
          <DialogTitle>Confirm START BLACK</DialogTitle>
          <DialogDescription>
            Mark patient Expectant / Deceased only after airway repositioning confirms no breathing.
          </DialogDescription>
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
