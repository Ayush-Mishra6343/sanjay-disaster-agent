"use client";

import { useMemo, useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import Body, { type ExtendedBodyPart, type Slug } from "@mjcdev/react-body-highlighter";
import { Eye, EyeOff, ZoomOut } from "lucide-react";
import type { BodyZoneId, ClinicalObservation, IdTrait } from "@/lib/sanjay-types";
import { BODY_ZONES } from "@/lib/sanjay-types";
import { cn } from "@/lib/utils";

interface BodyMapProps {
  observations: ClinicalObservation[];
  idTraits?: IdTrait[];
  showIdTraits?: boolean;
  selectedZone: BodyZoneId | null;
  onSelectZone: (zone: BodyZoneId) => void;
}

/* Precision spring zoom focal origins (x, y % inside the rendered anatomical figure) */
function zoneZoomTarget(
  zone: BodyZoneId | null,
  side: "front" | "back"
): { scale: number; originX: number; originY: number } {
  if (!zone) return { scale: 1, originX: 50, originY: 50 };
  const isFront = side === "front";
  const rightX = isFront ? 28 : 72; // Patient Right = Viewer Left on anterior
  const leftX = isFront ? 72 : 28; // Patient Left = Viewer Right on anterior

  switch (zone) {
    case "head":
      return { scale: 2.25, originX: 50, originY: 12 };
    case "neck":
      return { scale: 2.25, originX: 50, originY: 19 };
    case "chest":
    case "upper-back":
      return { scale: 2.0, originX: 50, originY: 28 };
    case "abdomen":
    case "lower-back":
      return { scale: 2.0, originX: 50, originY: 39 };
    case "pelvis":
      return { scale: 2.0, originX: 50, originY: 48 };
    case "right-shoulder":
      return { scale: 2.2, originX: rightX + 8, originY: 25 };
    case "left-shoulder":
      return { scale: 2.2, originX: leftX - 8, originY: 25 };
    case "right-forearm":
      return { scale: 2.3, originX: rightX, originY: 41 };
    case "left-forearm":
      return { scale: 2.3, originX: leftX, originY: 41 };
    case "right-hand":
      return { scale: 2.4, originX: rightX - 4, originY: 52 };
    case "left-hand":
      return { scale: 2.4, originX: leftX + 4, originY: 52 };
    case "right-thigh":
      return { scale: 2.05, originX: 41, originY: 60 };
    case "left-thigh":
      return { scale: 2.05, originX: 59, originY: 60 };
    case "right-shin":
      return { scale: 2.15, originX: 40, originY: 79 };
    case "left-shin":
      return { scale: 2.15, originX: 60, originY: 79 };
  }
}

function zoneToSlug(zone: BodyZoneId): { slug: Slug; side?: "left" | "right" } {
  switch (zone) {
    case "head":
      return { slug: "head" };
    case "neck":
      return { slug: "neck" };
    case "chest":
      return { slug: "chest" };
    case "abdomen":
      return { slug: "abs" };
    case "pelvis":
      return { slug: "obliques" };
    case "left-shoulder":
      return { slug: "deltoids", side: "left" };
    case "right-shoulder":
      return { slug: "deltoids", side: "right" };
    case "left-forearm":
      return { slug: "forearm", side: "left" };
    case "right-forearm":
      return { slug: "forearm", side: "right" };
    case "left-hand":
      return { slug: "hands", side: "left" };
    case "right-hand":
      return { slug: "hands", side: "right" };
    case "left-thigh":
      return { slug: "quadriceps", side: "left" };
    case "right-thigh":
      return { slug: "quadriceps", side: "right" };
    case "left-shin":
      return { slug: "tibialis", side: "left" };
    case "right-shin":
      return { slug: "tibialis", side: "right" };
    case "upper-back":
      return { slug: "upper-back" };
    case "lower-back":
      return { slug: "lower-back" };
  }
}

function slugToZone(slug?: Slug, side?: "left" | "right"): BodyZoneId {
  if (!slug) return "chest";
  switch (slug) {
    case "head":
    case "hair":
      return "head";
    case "neck":
    case "trapezius":
      return "neck";
    case "chest":
      return "chest";
    case "abs":
      return "abdomen";
    case "obliques":
    case "gluteal":
    case "adductors":
      return "pelvis";
    case "deltoids":
    case "biceps":
    case "triceps":
      return side === "right" ? "right-shoulder" : "left-shoulder";
    case "forearm":
      return side === "right" ? "right-forearm" : "left-forearm";
    case "hands":
      return side === "right" ? "right-hand" : "left-hand";
    case "quadriceps":
    case "hamstring":
      return side === "right" ? "right-thigh" : "left-thigh";
    case "tibialis":
    case "calves":
    case "ankles":
    case "feet":
    case "knees":
      return side === "right" ? "right-shin" : "left-shin";
    case "upper-back":
      return "upper-back";
    case "lower-back":
      return "lower-back";
    default:
      return "chest";
  }
}

export function BodyMap({
  observations,
  idTraits = [],
  showIdTraits: initialShowIdTraits = false,
  selectedZone,
  onSelectZone,
}: BodyMapProps) {
  const [side, setSide] = useState<"front" | "back">("front");
  const [gender, setGender] = useState<"male" | "female">("male");
  const [showIdOverlay, setShowIdOverlay] = useState<boolean>(initialShowIdTraits);

  // Sync ID-clue highlight cleanly whenever parent Restricted ID Vault opens/unlocks
  useEffect(() => {
    setShowIdOverlay(initialShowIdTraits);
  }, [initialShowIdTraits]);

  // Auto-flip to posterior view when user selects back region
  useEffect(() => {
    if (selectedZone === "upper-back" || selectedZone === "lower-back") {
      setSide("back");
    }
  }, [selectedZone]);

  // Escape key zooms back out to full body
  useEffect(() => {
    if (!selectedZone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSelectZone(selectedZone);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedZone, onSelectZone]);

  // Anterior view: patient's anatomical LEFT renders on viewer's RIGHT
  const mapVisualSide = (anatomicalSide?: "left" | "right"): "left" | "right" | undefined => {
    if (!anatomicalSide) return undefined;
    if (side === "front") return anatomicalSide === "left" ? "right" : "left";
    return anatomicalSide;
  };

  const highlightedParts = useMemo<ExtendedBodyPart[]>(() => {
    const map = new Map<string, ExtendedBodyPart>();
    const bump = (zone: BodyZoneId, intensity: number) => {
      const target = zoneToSlug(zone);
      const visualSide = mapVisualSide(target.side);
      const key = `${target.slug}:${visualSide ?? "both"}`;
      const prev = map.get(key);
      if (!prev || (prev.intensity ?? 0) < intensity) {
        map.set(key, { slug: target.slug, side: visualSide, intensity });
      }
    };

    if (showIdOverlay) {
      idTraits.forEach((t) => bump(t.bodyZone, 1));
    }
    observations.forEach((o) => {
      bump(o.bodyZone, o.severityFlag === "RED_FLAG" ? 3 : 2);
    });
    if (selectedZone) {
      const target = zoneToSlug(selectedZone);
      const visualSide = mapVisualSide(target.side);
      const key = `${target.slug}:${visualSide ?? "both"}`;
      if (!map.has(key)) {
        map.set(key, { slug: target.slug, side: visualSide, intensity: 1 });
      }
    }
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [observations, idTraits, showIdOverlay, side, selectedZone]);

  const activeZoneSummary = useMemo(() => {
    if (!selectedZone) return null;
    const label = BODY_ZONES.find((z) => z.id === selectedZone)?.label ?? selectedZone;
    const obsCount = observations.filter((o) => o.bodyZone === selectedZone).length;
    const idCount = idTraits.filter((t) => t.bodyZone === selectedZone).length;
    const hasRed = observations.some(
      (o) => o.bodyZone === selectedZone && o.severityFlag === "RED_FLAG"
    );
    return { label, obsCount, idCount, hasRed };
  }, [selectedZone, observations, idTraits]);

  const zoom = zoneZoomTarget(selectedZone, side);

  return (
    <div className="flex flex-col h-full justify-between">
      {/* VisionOS Glass Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-[var(--border-hairline)]">
        <span className="text-sm font-medium text-[var(--text-secondary)]">
          {activeZoneSummary ? (
            <span className="inline-flex items-center gap-2 text-[var(--text-primary)] font-semibold">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  activeZoneSummary.hasRed
                    ? "bg-[#ef4444]"
                    : activeZoneSummary.obsCount > 0
                    ? "bg-[#f59e0b]"
                    : "bg-[#818cf8]"
                )}
              />
              {activeZoneSummary.label}
              <span className="font-mono-nums text-xs font-normal text-[var(--text-muted)]">
                {zoom.scale.toFixed(1)}×
              </span>
            </span>
          ) : (
            "Tap any region to zoom & inspect"
          )}
        </span>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-0.5 text-xs font-medium isolate">
            {(["front", "back"] as const).map((v) => {
              const active = side === v;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSide(v)}
                  className={cn(
                    "relative px-3 py-1 rounded-full capitalize transition-colors cursor-pointer",
                    active
                      ? "text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="body-side-pill"
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                      className="absolute inset-0 rounded-full bg-[var(--bg-surface-elevated)] shadow-sm -z-10"
                    />
                  )}
                  {v}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setGender((g) => (g === "male" ? "female" : "male"))}
            className="px-2.5 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] capitalize active:scale-[0.96] transition-transform cursor-pointer"
          >
            {gender}
          </button>

          {idTraits.length > 0 && (
            <button
              type="button"
              aria-pressed={showIdOverlay}
              onClick={() => setShowIdOverlay((v) => !v)}
              title="Toggle ID clues highlight"
              className={cn(
                "px-2.5 py-1 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors active:scale-[0.96] cursor-pointer",
                showIdOverlay
                  ? "border-[#818cf8]/40 bg-[#818cf8]/15 text-indigo-600 dark:text-indigo-300"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              {showIdOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              ID
            </button>
          )}
        </div>
      </div>

      {/* Smooth Zoom-on-Click Anatomical Stage */}
      <div className="relative sanjay-body-svg flex-1 flex items-center justify-center px-4 py-5 min-h-[380px] overflow-hidden">
        <AnimatePresence>
          {selectedZone && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.94 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              onClick={() => onSelectZone(selectedZone)}
              className="absolute top-3.5 left-3.5 z-10 glass-sheet rounded-full px-3.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 active:scale-[0.96] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5 text-[var(--accent-ops)]" />
              Full body
            </motion.button>
          )}
        </AnimatePresence>

        <motion.div
          animate={{ scale: zoom.scale }}
          transition={{ type: "spring", stiffness: 250, damping: 27, mass: 0.85 }}
          style={{ transformOrigin: `${zoom.originX}% ${zoom.originY}%` }}
          className="flex items-center justify-center w-full will-change-transform"
        >
          <Body
            data={highlightedParts}
            side={side}
            gender={gender}
            scale={1.08}
            border="var(--border-strong)"
            colors={["#818cf8", "#f59e0b", "#ef4444"]}
            onBodyPartClick={(part, clickedSide) => {
              onSelectZone(slugToZone(part.slug, mapVisualSide(clickedSide)));
            }}
          />
        </motion.div>

        <AnimatePresence>
          {activeZoneSummary && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.95 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="pointer-events-none absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 glass-sheet rounded-full px-4 py-1.5 flex items-center gap-2 text-xs font-medium whitespace-nowrap"
            >
              <span className="text-[var(--text-primary)] font-semibold">
                {activeZoneSummary.label}
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="font-mono-nums text-[var(--text-secondary)]">
                {activeZoneSummary.obsCount} observation{activeZoneSummary.obsCount === 1 ? "" : "s"}
              </span>
              {activeZoneSummary.idCount > 0 && (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="font-mono-nums text-indigo-600 dark:text-indigo-300">
                    {activeZoneSummary.idCount} ID clue{activeZoneSummary.idCount === 1 ? "" : "s"}
                  </span>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Minimal Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
        <span className="font-mono-nums uppercase text-[11px]">
          {side === "front" ? "Front · L = Patient R" : "Back · L = Patient L"}
        </span>
        <div className="flex items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" />
            Red-flag
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
            Caution
          </span>
          {showIdOverlay && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#818cf8]" />
              ID clue
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
