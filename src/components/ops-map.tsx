"use client";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import maplibregl from "maplibre-gl";
import type { Hospital, LocationState, RescueCase } from "@/lib/sanjay-types";
import { effectiveEta } from "@/lib/sanjay-store";
import {
  KANPUR_CENTER,
  KANPUR_MAX_BOUNDS,
  isValidKanpurCoord,
} from "@/lib/kanpur-geo";

export type MapViewMode = "overview" | "focus" | "flat";

export interface MapTagMarker {
  id: string;
  label: string;
  landmark: string;
  lat: number;
  lng: number;
  severity: "RED" | "AMBER" | "GREEN" | "BLACK" | "UNTRIAGED";
  stage: string;
  etaLabel: string;
  accuracyM?: number;
  urgent?: boolean;
}

export function mapTagForCase(patient: RescueCase, hospitals: Hospital[]): MapTagMarker {
  const hospital = hospitals.find(
    (candidate) => candidate.id === (patient.assignedHospitalId ?? patient.recommendedHospitalId)
  );
  const stage = {
    CAPTURED: "At scene",
    HOSPITAL_QUERYING: "Checking hospitals",
    HOSPITAL_DECLINED: "Awaiting reroute",
    ALERT_SENT: "Awaiting acceptance",
    ACCEPTED: "On the way",
    DETERIORATION_UPDATE: "ER acknowledgement required",
    RE_ACKNOWLEDGED: "On the way",
    ARRIVED_QR_VERIFIED: "At hospital",
  }[patient.status];

  return {
    id: patient.tagId,
    label: patient.tagId,
    landmark: patient.location.landmark,
    lat: patient.location.lat,
    lng: patient.location.lng,
    severity: patient.triage ?? "UNTRIAGED",
    stage,
    etaLabel: hospital
      ? hospital.trafficStatus === "BLOCKED"
        ? "Blk"
        : effectiveEta(hospital) + "m"
      : "-",
    accuracyM: patient.location.accuracyM,
    urgent: patient.requiresFreshAck || (patient.triage === "RED" && patient.status === "CAPTURED"),
  };
}

interface OpsMapProps {
  tagId?: string;
  location: LocationState;
  hospitals: Hospital[];
  assignedHospitalId: string | null;
  recommendedHospitalId: string | null;
  darkMode: boolean;
  allowPinDrop?: boolean;
  hasFloatingPanels?: boolean;
  viewMode?: MapViewMode;
  allTags?: MapTagMarker[];
  selectedTagId?: string;
  onSelectTag?: (tagId: string) => void;
  onDropPin?: (lat: number, lng: number) => void;
}

const DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const LIGHT_STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

function buildIconSvg(kind: "patient" | "hospital" | "declined" | "accepted" | "reroute"): string {
  const stroke = "currentColor";
  if (kind === "patient") {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="${stroke}" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>`;
  }
  if (kind === "declined") {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
  }
  if (kind === "accepted") {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
  }
  if (kind === "reroute") {
    return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>`;
  }
  return `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>`;
}

/** Dynamically finds the basemap's vector building source + source-layer (works for Carto/Protomaps "buildings" & OpenFreeMap/OMT "building"). */
function ensure3DBuildings(map: maplibregl.Map, darkMode: boolean, show3D: boolean) {
  try {
    if (!map.isStyleLoaded()) return;
    const style = map.getStyle();
    const layers = style?.layers ?? [];
    const existingBldg = layers.find(
      (l) =>
        (l.id === "building" || l.id === "building-top" || l.id.includes("building")) &&
        "source-layer" in l &&
        typeof (l as { "source-layer"?: unknown })["source-layer"] === "string" &&
        "source" in l &&
        typeof (l as { source?: unknown }).source === "string"
    ) as { id: string; source: string; "source-layer": string } | undefined;

    // Boost real road, hospital & neighborhood label legibility over 3D buildings on dark mode
    if (darkMode) {
      layers.forEach((l) => {
        if (l.type === "symbol" && (l.layout as Record<string, unknown> | undefined)?.["text-field"]) {
          try {
            map.setPaintProperty(l.id, "text-color", "rgba(226, 232, 240, 0.88)");
            map.setPaintProperty(l.id, "text-halo-color", "rgba(9, 13, 22, 0.92)");
            map.setPaintProperty(l.id, "text-halo-width", 1.2);
          } catch {
            // ignore layers without text paint props
          }
        }
      });
    }
    if (map.getLayer("building-top")) {
      map.setLayoutProperty("building-top", "visibility", show3D ? "none" : "visible");
    }

    if (!show3D) {
      if (map.getLayer("sanjay-3d-buildings")) {
        map.setLayoutProperty("sanjay-3d-buildings", "visibility", "none");
      }
      return;
    }

    // Apply subtle directional light so 3D building walls & roofs separate cleanly
    if (typeof map.setLight === "function") {
      map.setLight({
        anchor: "viewport",
        color: darkMode ? "#e2e8f0" : "#ffffff",
        intensity: darkMode ? 0.55 : 0.4,
        position: [1.35, 210, 38],
      });
    }

    if (map.getLayer("sanjay-3d-buildings")) {
      map.setLayoutProperty("sanjay-3d-buildings", "visibility", "visible");
      map.setPaintProperty(
        "sanjay-3d-buildings",
        "fill-extrusion-color",
        darkMode
          ? [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], ["get", "height"], 14],
              0,
              "#1b2434",
              20,
              "#293548",
              55,
              "#3b4a62",
            ]
          : [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], ["get", "height"], 14],
              0,
              "#cbd5e1",
              30,
              "#94a3b8",
            ]
      );
      map.setPaintProperty("sanjay-3d-buildings", "fill-extrusion-opacity", darkMode ? 0.88 : 0.72);
      return;
    }

    const sources = style?.sources ?? {};
    const sourceKey =
      existingBldg?.source ??
      Object.keys(sources).find((k) => (sources[k] as { type?: string }).type === "vector");
    const sourceLayer = existingBldg?.["source-layer"] ?? "buildings";
    if (!sourceKey) return;

    // Insert below symbol labels so street/landmark labels stay readable above roofs
    const firstSymbol = layers.find((l) => l.type === "symbol")?.id;

    map.addLayer(
      {
        id: "sanjay-3d-buildings",
        type: "fill-extrusion",
        source: sourceKey,
        "source-layer": sourceLayer,
        minzoom: 11.5,
        paint: {
          "fill-extrusion-color": darkMode
            ? [
                "interpolate",
                ["linear"],
                ["coalesce", ["get", "render_height"], ["get", "height"], 14],
                0,
                "#1b2434",
                20,
                "#293548",
                55,
                "#3b4a62",
              ]
            : [
                "interpolate",
                ["linear"],
                ["coalesce", ["get", "render_height"], ["get", "height"], 14],
                0,
                "#cbd5e1",
                30,
                "#94a3b8",
              ],
          "fill-extrusion-height": [
            "max",
            8,
            [
              "coalesce",
              ["get", "render_height"],
              ["get", "height"],
              ["*", ["coalesce", ["get", "building:levels"], ["get", "levels"], 3], 4.2],
              14,
            ],
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
          "fill-extrusion-opacity": darkMode ? 0.88 : 0.72,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      firstSymbol
    );
  } catch {
    // Graceful no-op if basemap style lacks building layer
  }
}

const KANPUR_LANDMARKS: { name: string; lng: number; lat: number }[] = [
  { name: "Moti Jheel", lng: 80.3179, lat: 26.4791 },
  { name: "Swaroop Nagar", lng: 80.3142, lat: 26.4838 },
  { name: "Sarvodaya Nagar", lng: 80.3052, lat: 26.4755 },
  { name: "Rawatpur · NH34", lng: 80.3001, lat: 26.4852 },
  { name: "Kakadeo", lng: 80.2932, lat: 26.4728 },
  { name: "Govind Nagar", lng: 80.3121, lat: 26.4638 },
  { name: "GSVM Medical College", lng: 80.3076, lat: 26.4814 },
];

function ensureKanpurLabels(map: maplibregl.Map, darkMode: boolean) {
  try {
    if (!map.isStyleLoaded() || map.getLayer("sanjay-kanpur-labels")) return;
    map.addSource("sanjay-kanpur-labels-src", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: KANPUR_LANDMARKS.map((pt) => ({
          type: "Feature",
          properties: { name: pt.name },
          geometry: { type: "Point", coordinates: [pt.lng, pt.lat] },
        })),
      },
    });
    map.addLayer({
      id: "sanjay-kanpur-labels",
      type: "symbol",
      source: "sanjay-kanpur-labels-src",
      layout: {
        "text-field": ["get", "name"],
        "text-size": 11,
        "text-letter-spacing": 0.08,
        "text-transform": "uppercase",
        "text-allow-overlap": false,
      },
      paint: {
        "text-color": darkMode ? "rgba(226, 232, 240, 0.72)" : "rgba(15, 23, 42, 0.72)",
        "text-halo-color": darkMode ? "rgba(9, 13, 22, 0.92)" : "rgba(255, 255, 255, 0.92)",
        "text-halo-width": 1.6,
      },
    });
  } catch {
    // Graceful no-op
  }
}

/** Builds a vertical glowing pin stem + circular ground target ring inspired by 3D city ops maps. */
function build3DTagElement(
  tag: MapTagMarker,
  isSelected: boolean,
  viewMode: MapViewMode,
  onClick?: () => void
): HTMLDivElement {
  const bg =
    tag.severity === "RED"
      ? "#dc2626"
      : tag.severity === "AMBER"
      ? "#f59e0b"
      : tag.severity === "GREEN"
      ? "#047857"
      : tag.severity === "BLACK"
      ? "#3f3f46"
      : "#0369a1";
  const textColor = tag.severity === "AMBER" ? "#0b0e14" : "#ffffff";
  const ringSize = isSelected ? 42 : 28;
  // Offset SJ-019 taller in overview so its pill clears Regency's ground pill and avoids overlapping SJ-042
  const stemHeight =
    viewMode === "focus"
      ? isSelected
        ? 78
        : 34
      : tag.id === "SJ-019"
      ? isSelected
        ? 74
        : 64
      : isSelected
      ? 58
      : 34;

  const isUrgent =
    Boolean(tag.urgent) &&
    tag.severity !== "GREEN" &&
    tag.severity !== "BLACK";

  const wrap = document.createElement("div");
  wrap.setAttribute("role", "button");
  wrap.setAttribute("tabIndex", "0");
  wrap.setAttribute(
    "aria-label",
    `Select tag ${tag.id}, ${tag.severity.toLowerCase()}, ${tag.stage}`
  );
  wrap.style.cssText = `display:flex;flex-direction:column;align-items:center;cursor:pointer;pointer-events:auto;position:relative;z-index:${isSelected ? 40 : 14};transform:translateY(${ringSize / 2}px);`;
  if (onClick) {
    wrap.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }
    });
  }

  const pill = document.createElement("div");
  pill.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:${isSelected ? "5px 10px" : "3px 8px"};border-radius:999px;background:${bg};color:${textColor};font-family:var(--font-mono),monospace;font-size:${isSelected ? "11px" : "10px"};font-weight:700;white-space:nowrap;box-shadow:0 2px 5px #0006,0 0 0 ${isSelected ? "2px" : "1px"} rgba(255,255,255,0.88);`;
  pill.textContent = isSelected ? `${tag.id} · ${tag.stage}` : tag.id;

  const stem = document.createElement("div");
  stem.style.cssText = `width:2px;height:${stemHeight}px;background:${bg};`;

  const ring = document.createElement("div");
  ring.className = isUrgent ? "sanjay-sonar-ring" : "";
  ring.style.cssText = `color:${bg};width:${ringSize}px;height:${ringSize}px;border-radius:999px;border:${isSelected ? "2.5px" : "1.5px"} solid ${isSelected ? "#ffffff" : bg};background:${bg}22;box-shadow:0 0 18px ${bg}55;margin-top:-${ringSize / 2}px;display:flex;align-items:center;justify-content:center;`;

  const dot = document.createElement("div");
  dot.style.cssText = `width:7px;height:7px;border-radius:999px;background:${bg};box-shadow:0 0 0 2px rgba(255,255,255,0.9);`;
  ring.appendChild(dot);

  wrap.append(pill, stem, ring);
  return wrap;
}

function checkWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

class MapErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch() {
    // Gracefully degrade to tactical list fallback without crashing parent route
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function OpsMapFallback({
  location,
  hospitals,
  assignedHospitalId,
  recommendedHospitalId,
  allTags,
  selectedTagId,
  onSelectTag,
  hasFloatingPanels = false,
}: Pick<
  OpsMapProps,
  | "location"
  | "hospitals"
  | "assignedHospitalId"
  | "recommendedHospitalId"
  | "allTags"
  | "selectedTagId"
  | "onSelectTag"
  | "hasFloatingPanels"
>) {
  const sourceLabel =
    location.source === "AUTO_GPS"
      ? "Live GPS"
      : location.source === "DEMO_LOCATION"
        ? "Demo coordinates"
        : location.source === "VOICE_LANDMARK"
          ? "Voice landmark"
          : "Manual pin";

  const sortedHospitals = [...hospitals].sort(
    (a, b) => a.etaMinutes + (a.trafficDelayMin ?? 0) - (b.etaMinutes + (b.trafficDelayMin ?? 0))
  );

  return (
    <div
      data-testid="ops-map-fallback"
      className={`h-full w-full min-h-[260px] overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        hasFloatingPanels ? "px-4 pt-28 pb-36 lg:px-[332px] lg:pt-28" : "p-4"
      }`}
    >
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-ops)]">
              2D Tactical List View · Kanpur
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Map rendering unavailable in this browser (WebGL disabled). All dispatch and ER controls remain active.
            </p>
          </div>
          <span className="rounded-full border border-[var(--border-hairline)] px-2.5 py-0.5 text-[10px] font-mono-nums text-[var(--text-secondary)]">
            {sourceLabel}
          </span>
        </div>

        {allTags && allTags.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Active Tags ({allTags.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {allTags.map((t) => {
                const selected = t.id === selectedTagId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTag?.(t.id)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-[var(--accent-ops-fill)] bg-[var(--accent-ops-soft)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/70 hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-semibold">{t.label}</span>
                      <span className="text-[10px] font-mono-nums text-[var(--text-muted)]">
                        {t.stage} · {t.etaLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                      {t.landmark}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Nearby Hospitals · Simulated Traffic ({sortedHospitals.length})
          </h3>
          <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/70 overflow-hidden">
            {sortedHospitals.map((h) => {
              const effEta = h.etaMinutes + (h.trafficDelayMin ?? 0);
              const isAssigned = h.id === assignedHospitalId;
              const isRec = !assignedHospitalId && h.id === recommendedHospitalId;
              const badge =
                h.status === "DECLINED"
                  ? "Declined"
                  : h.icuFull || h.traumaBeds <= 0
                    ? "Full"
                    : isAssigned
                      ? h.status === "ACCEPTED"
                        ? "Accepted"
                        : "Assigned"
                      : isRec
                        ? "Recommended"
                        : "Open";
              return (
                <div key={h.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{h.shortName}</p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {h.corridorName ?? "Kanpur"} · {h.trafficStatus ?? "CLEAR"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono-nums">
                    <span className="text-[var(--text-secondary)]">{h.traumaBeds}b</span>
                    <span className="text-[var(--text-primary)] font-semibold">{effEta}m</span>
                    <span className="rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                      {badge}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function OpsMap(props: OpsMapProps) {
  const fallback = (
    <OpsMapFallback
      location={props.location}
      hospitals={props.hospitals}
      assignedHospitalId={props.assignedHospitalId}
      recommendedHospitalId={props.recommendedHospitalId}
      allTags={props.allTags}
      selectedTagId={props.selectedTagId}
      onSelectTag={props.onSelectTag}
      hasFloatingPanels={props.hasFloatingPanels}
    />
  );

  return (
    <MapErrorBoundary fallback={fallback}>
      <OpsMapInner {...props} fallback={fallback} />
    </MapErrorBoundary>
  );
}

function fitMapPadding(padding: Required<maplibregl.PaddingOptions>, width: number, height: number) {
  const horizontal = Math.min(1, width * 0.58 / (padding.left + padding.right));
  const vertical = Math.min(1, height * 0.58 / (padding.top + padding.bottom));
  return {
    top: Math.round(padding.top * vertical),
    bottom: Math.round(padding.bottom * vertical),
    left: Math.round(padding.left * horizontal),
    right: Math.round(padding.right * horizontal),
  };
}

function OpsMapInner({
  tagId = "SJ-042",
  location,
  hospitals,
  assignedHospitalId,
  recommendedHospitalId,
  darkMode,
  allowPinDrop = false,
  hasFloatingPanels = false,
  viewMode = "flat",
  allTags,
  selectedTagId,
  onSelectTag,
  onDropPin,
  fallback,
}: OpsMapProps & { fallback: ReactNode }) {
  const [webglFailed, setWebglFailed] = useState(false);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onDropPinRef = useRef(onDropPin);
  const allowPinDropRef = useRef(allowPinDrop);
  const onSelectTagRef = useRef(onSelectTag);
  const initialStyleRef = useRef(darkMode ? DARK_STYLE : LIGHT_STYLE);
  const routeDrawRef = useRef<() => void>(() => {});
  const darkModeRef = useRef(darkMode);
  const viewModeRef = useRef<MapViewMode>(viewMode);
  const lastCameraKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onDropPinRef.current = onDropPin;
    allowPinDropRef.current = allowPinDrop;
    onSelectTagRef.current = onSelectTag;
    darkModeRef.current = darkMode;
    viewModeRef.current = viewMode;
  }, [onDropPin, allowPinDrop, onSelectTag, darkMode, viewMode]);

  useEffect(() => {
    if (!containerRef.current) return;
    if (!checkWebGLSupport()) {
      setWebglFailed(true);
      return;
    }

    let map: maplibregl.Map;
    try {
      const safeLat = isValidKanpurCoord(location.lat, location.lng) ? location.lat : KANPUR_CENTER.lat;
      const safeLng = isValidKanpurCoord(location.lat, location.lng) ? location.lng : KANPUR_CENTER.lng;
      map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyleRef.current,
        center: [safeLng, safeLat],
        zoom: viewMode === "overview" ? 13.6 : viewMode === "focus" ? 15.2 : 13.6,
        minZoom: 11.4,
        maxZoom: 18.5,
        maxBounds: KANPUR_MAX_BOUNDS,
        pitch: viewMode === "overview" ? 50 : viewMode === "focus" ? 60 : 0,
        bearing: viewMode === "overview" ? -14 : viewMode === "focus" ? -24 : 0,
        maxPitch: 75,
        attributionControl: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const onContextLost = () => {
      setWebglFailed(true);
    };
    try {
      map.getCanvas().addEventListener("webglcontextlost", onContextLost, false);
    } catch {
      // ignore if canvas unavailable
    }
    map.on("error", (ev) => {
      const msg = String((ev as { error?: { message?: string } })?.error?.message ?? "").toLowerCase();
      if (msg.includes("webgl") || msg.includes("context")) {
        setWebglFailed(true);
      }
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");

    map.on("click", (e) => {
      if (allowPinDropRef.current && onDropPinRef.current) {
        onDropPinRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    const syncLayers = () => {
      if (!map.isStyleLoaded()) return;
      ensure3DBuildings(map, darkModeRef.current, viewModeRef.current !== "flat");
      ensureKanpurLabels(map, darkModeRef.current);
      routeDrawRef.current();
    };

    map.on("load", () => {
      syncLayers();
      routeDrawRef.current();
    });
    map.on("style.load", syncLayers);
    const routeDrawnRef = { current: false };
    map.on("idle", () => {
      if (!map.isStyleLoaded()) return;
      const missingBldg = viewModeRef.current !== "flat" && !map.getLayer("sanjay-3d-buildings");
      if (missingBldg) {
        ensure3DBuildings(map, darkModeRef.current, viewModeRef.current !== "flat");
      }
      if (!routeDrawnRef.current && !map.getLayer("sanjay-route-layer")) {
        routeDrawnRef.current = true;
        routeDrawRef.current();
      }
    });

    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (!width || !height) return;
      try {
        map.resize();
        setMapSize((previous) =>
          previous.width === width && previous.height === height ? previous : { width, height }
        );
      } catch {
        // ignore resize after teardown
      }
    });
    ro.observe(containerRef.current);

    mapRef.current = map;
    return () => {
      ro.disconnect();
      try {
        map.getCanvas().removeEventListener("webglcontextlost", onContextLost, false);
      } catch {
        // ignore
      }
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      try {
        map.remove();
      } catch {
        // ignore teardown error
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const desired = darkMode ? DARK_STYLE : LIGHT_STYLE;
    if (desired !== initialStyleRef.current) {
      initialStyleRef.current = desired;
      map.setStyle(desired);
    }
  }, [darkMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const activeSelectedId = selectedTagId || tagId;
    const safeLocLat = isValidKanpurCoord(location.lat, location.lng) ? location.lat : KANPUR_CENTER.lat;
    const safeLocLng = isValidKanpurCoord(location.lat, location.lng) ? location.lng : KANPUR_CENTER.lng;
    const rawTags: MapTagMarker[] =
      allTags && allTags.length > 0
        ? allTags
        : [
            {
              id: tagId,
              label: tagId,
              landmark: location.landmark,
              lat: safeLocLat,
              lng: safeLocLng,
              severity: "UNTRIAGED",
              stage: "On Scene",
              etaLabel: "",
              accuracyM: location.accuracyM,
            },
          ];
    // Never place markers or extend map bounds with out-of-Kanpur or Null Island (0, 0) coordinates
    const tagList: MapTagMarker[] = rawTags.filter((t) => isValidKanpurCoord(t.lat, t.lng));
    const safeHospitals = hospitals.filter((h) => isValidKanpurCoord(h.lat, h.lng));

    // Render tags: 3D vertical pin stems + target rings in overview/focus; crisp pill in flat mode
    tagList.forEach((t) => {
      const isSelected = t.id === activeSelectedId;
      if (viewMode === "overview" || viewMode === "focus") {
        const el = build3DTagElement(t, isSelected, viewMode, () => onSelectTagRef.current?.(t.id));
        const mk = new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([t.lng, t.lat])
          .addTo(map);
        mk.getElement().style.zIndex = isSelected ? "40" : "14";
        markersRef.current.push(mk);
      } else {
        const color =
          t.severity === "RED"
            ? "#dc2626"
            : t.severity === "AMBER"
            ? "#f59e0b"
            : t.severity === "GREEN"
            ? "#047857"
            : t.severity === "BLACK"
            ? "#3f3f46"
            : "#0369a1";
        const textColor = t.severity === "AMBER" ? "#0b0e14" : "#ffffff";
        const el = document.createElement("div");
        el.setAttribute("role", "button");
        el.setAttribute("tabIndex", "0");
        el.setAttribute(
          "aria-label",
          `Select tag ${t.id}, ${t.severity.toLowerCase()}, ${t.stage}`
        );
        el.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:${isSelected ? "5px 10px" : "4px 8px"};border-radius:999px;background:${color};color:${textColor};font-family:var(--font-mono),monospace;font-size:11px;font-weight:600;box-shadow:0 2px 5px #0006,0 0 0 ${isSelected ? "2px" : "1px"} rgba(255,255,255,0.85);white-space:nowrap;cursor:pointer;`;
        const rIcon = document.createElement("span");
        rIcon.innerHTML = buildIconSvg("patient");
        rIcon.style.display = "inline-flex";
        const rText = document.createElement("span");
        rText.textContent = isSelected && t.accuracyM ? `${t.id} · ±${Math.round(t.accuracyM)}m` : t.id;
        el.append(rIcon, rText);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectTagRef.current?.(t.id);
        });
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onSelectTagRef.current?.(t.id);
          }
        });
        const mk = new maplibregl.Marker({ element: el }).setLngLat([t.lng, t.lat]).addTo(map);
        mk.getElement().style.zIndex = isSelected ? "40" : "14";
        markersRef.current.push(mk);
      }
    });

    // Hospital pill markers
    hospitals.forEach((h) => {
      const el = document.createElement("div");
      const isBlocked = h.trafficStatus === "BLOCKED";
      const isDeclined = h.status === "DECLINED";
      const isAccepted = h.status === "ACCEPTED" && !isBlocked;
      const isRec = (h.status === "REROUTED" || h.id === recommendedHospitalId) && !isBlocked;
      const bg = isDeclined || isBlocked
        ? "#7f1d1d"
        : isAccepted
        ? "#047857"
        : isRec
        ? "#0369a1"
        : darkMode
        ? "#181d27"
        : "#0f172a";

      const iconKind = isDeclined || isBlocked
        ? "declined"
        : isAccepted
        ? "accepted"
        : isRec
        ? "reroute"
        : "hospital";

      el.style.cssText = `display:inline-flex;align-items:center;gap:${hasFloatingPanels ? "5px" : "4px"};padding:${hasFloatingPanels ? "4px 9px" : "2px 6px"};border-radius:999px;background:${bg};color:#f8fafc;font-family:var(--font-sans),sans-serif;font-size:${hasFloatingPanels ? "11px" : "9.5px"};font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.2);white-space:nowrap;`;
      const iconSpan = document.createElement("span");
      iconSpan.innerHTML = buildIconSvg(iconKind);
      iconSpan.style.display = "inline-flex";
      const labelSpan = document.createElement("span");
      const effEta = h.etaMinutes + (h.trafficDelayMin ?? 0);
      const compactName = h.shortName.replace(" Hospital", "").replace(" Hosp", "");
      labelSpan.textContent = !hasFloatingPanels
        ? isDeclined
          ? `${compactName} · Full`
          : h.trafficStatus === "BLOCKED"
          ? `${compactName} · Blk`
          : `${compactName} ${effEta}m`
        : isDeclined
        ? `${compactName} · Full`
        : h.trafficStatus === "BLOCKED"
        ? `${compactName} · Blocked`
        : `${compactName} · ${effEta}m · ${h.traumaBeds}b`;
      el.append(iconSpan, labelSpan);

      const mk = new maplibregl.Marker({
        element: el,
        ...(h.id === "hosp-city"
          ? { anchor: "bottom" as const, offset: [0, -14] as [number, number] }
          : h.id === "hosp-metro"
          ? { anchor: "left" as const, offset: [12, 2] as [number, number] }
          : {}),
      })
        .setLngLat([h.lng, h.lat])
        .addTo(map);
      mk.getElement().style.zIndex = "5";
      markersRef.current.push(mk);
    });

    const activeTag = tagList.find((t) => t.id === activeSelectedId) ?? tagList[0];

    const activeRouteAbort = new AbortController();
    const drawRoute = () => {
      if (!map.isStyleLoaded()) return;
      ensure3DBuildings(map, darkMode, viewMode !== "flat");
      ensureKanpurLabels(map, darkMode);
      const targetId = assignedHospitalId || recommendedHospitalId;
      const target = hospitals.find((h) => h.id === targetId);
      const sourceId = "sanjay-route-src";
      const glowLayerId = "sanjay-route-glow";
      const layerId = "sanjay-route-layer";

      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getLayer(glowLayerId)) map.removeLayer(glowLayerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      if (!target || !activeTag) return;

      const fallbackCoords = (() => {
        const steps = 16;
        const pts: [number, number][] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const lng = activeTag.lng + (target.lng - activeTag.lng) * t;
          const lat = activeTag.lat + (target.lat - activeTag.lat) * t;
          const arc = Math.sin(t * Math.PI) * 0.0014;
          pts.push([lng + arc, lat - arc * 0.35]);
        }
        return pts;
      })();

      const trafficColor =
        target.trafficStatus === "BLOCKED"
          ? "#f43f5e"
          : target.trafficStatus === "HEAVY"
          ? "#fb923c"
          : target.trafficStatus === "MODERATE"
          ? "#fbbf24"
          : target.status === "ACCEPTED" || target.id === recommendedHospitalId
          ? "#34d399"
          : "#38bdf8";

      const paintRoute = (coords: [number, number][]) => {
        if (!map.isStyleLoaded()) return;
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getLayer(glowLayerId)) map.removeLayer(glowLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        map.addSource(sourceId, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: coords },
          },
        });
        map.addLayer({
          id: glowLayerId,
          type: "line",
          source: sourceId,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": trafficColor,
            "line-width": 14,
            "line-opacity": 0.28,
            "line-blur": 4,
          },
        });
        map.addLayer({
          id: layerId,
          type: "line",
          source: sourceId,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": trafficColor,
            "line-width": 4.5,
            "line-opacity": 0.98,
            "line-dasharray":
              target.trafficStatus === "BLOCKED" || target.trafficStatus === "HEAVY"
                ? [2, 1.5]
                : [1, 0],
          },
        });
      };

      paintRoute(fallbackCoords);

      const qs = new URLSearchParams({
        fromLat: String(activeTag.lat),
        fromLng: String(activeTag.lng),
        toLat: String(target.lat),
        toLng: String(target.lng),
      });
      void fetch(`/api/route-geometry?${qs.toString()}`, { signal: activeRouteAbort.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (activeRouteAbort.signal.aborted) return;
          if (data?.source === "osrm_driving" && Array.isArray(data.coordinates)) {
            paintRoute(data.coordinates as [number, number][]);
          }
        })
        .catch(() => {});
    };

    routeDrawRef.current = drawRoute;
    drawRoute();

    // Smooth camera choreography based on mode (overview / focus / flat)
    const width = mapSize.width || containerRef.current?.clientWidth || 0;
    const height = mapSize.height || containerRef.current?.clientHeight || 0;
    const camKey = `${viewMode}:${activeSelectedId}:${assignedHospitalId || recommendedHospitalId || "none"}:${hasFloatingPanels}:${width}:${height}`;
    if (width && height && lastCameraKeyRef.current !== camKey) {
      lastCameraKeyRef.current = camKey;
      const hasDesktopPanels = hasFloatingPanels && width >= 1024;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const padding = (wide: Required<maplibregl.PaddingOptions>, narrow: Required<maplibregl.PaddingOptions>) =>
        fitMapPadding(hasDesktopPanels ? wide : narrow, width, height);

      if (viewMode === "focus" && activeTag) {
        map.flyTo({
          center: [activeTag.lng, activeTag.lat],
          zoom: 15.6,
          pitch: 62,
          bearing: -26,
          padding: padding(
            { top: 80, bottom: 130, left: 260, right: 350 },
            { top: 70, bottom: 100, left: 20, right: 20 }
          ),
          duration: reduceMotion ? 0 : 650,
        });
      } else if (viewMode === "overview" && activeTag) {
        // Compute exact 3D camera directly inside fitBounds (no cancelling easeTo!)
        const bounds = new maplibregl.LngLatBounds();
        tagList.forEach((t) => bounds.extend([t.lng, t.lat]));
        safeHospitals.forEach((h) => bounds.extend([h.lng, h.lat]));

        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, {
            padding: padding(
              { top: 155, bottom: 235, left: 305, right: 405 },
              { top: 104, bottom: 148, left: 24, right: 24 }
            ),
            maxZoom: hasDesktopPanels ? 13.15 : 12.2,
            pitch: hasDesktopPanels ? 40 : 26,
            bearing: -8,
            duration: reduceMotion ? 0 : 600,
          });
        }
      } else {
        const bounds = new maplibregl.LngLatBounds();
        tagList.forEach((t) => bounds.extend([t.lng, t.lat]));
        safeHospitals.forEach((h) => bounds.extend([h.lng, h.lat]));

        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, {
            padding: padding(
              { top: 110, bottom: 155, left: 265, right: 365 },
              hasFloatingPanels
                ? { top: 80, bottom: 128, left: 20, right: 20 }
                : { top: 28, bottom: 30, left: 18, right: 18 }
            ),
            maxZoom: hasDesktopPanels ? 14.2 : 12.6,
            pitch: 0,
            bearing: 0,
            duration: reduceMotion ? 0 : 550,
          });
        }
      }
    }
    return () => {
      activeRouteAbort.abort();
    };
  }, [
    tagId,
    location,
    hospitals,
    assignedHospitalId,
    recommendedHospitalId,
    darkMode,
    hasFloatingPanels,
    viewMode,
    allTags,
    selectedTagId,
    mapSize,
  ]);

  if (webglFailed) {
    return fallback;
  }

  return (
    <div
      className="relative isolate z-0 h-full w-full min-h-[260px] bg-[var(--bg-canvas)] overflow-hidden"
      style={{ backgroundColor: darkMode ? "#090d16" : "#e2e8f0" }}
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none hidden sm:flex absolute bottom-3 left-3 items-center gap-1.5 rounded-full glass-sheet px-2.5 py-1 text-[10px] font-mono-nums text-[var(--text-secondary)]">
        <span>Kanpur{viewMode !== "flat" ? " · 3D Map" : " · 2D Map"}</span>
        <span>·</span>
        <span>
          {location.source === "AUTO_GPS"
            ? "Live GPS"
            : location.source === "DEMO_LOCATION"
              ? "Demo coordinates"
              : location.source === "VOICE_LANDMARK"
                ? "Voice landmark"
                : "Manual pin"}
        </span>
        {allowPinDrop && <span className="text-[var(--accent-ops)]">· Click to place pin</span>}
      </div>
    </div>
  );
}
