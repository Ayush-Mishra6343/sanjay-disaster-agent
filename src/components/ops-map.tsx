"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Hospital, LocationState } from "@/lib/sanjay-types";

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
  wrap.style.cssText = `display:flex;flex-direction:column;align-items:center;cursor:pointer;pointer-events:auto;position:relative;z-index:${isSelected ? 40 : 14};transform:translateY(${ringSize / 2}px);outline:none;`;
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
  pill.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:${isSelected ? "5px 10px" : "3px 8px"};border-radius:999px;background:${bg};color:${textColor};font-family:var(--font-mono),monospace;font-size:${isSelected ? "11px" : "10px"};font-weight:700;white-space:nowrap;box-shadow:0 8px 22px ${bg}66,0 0 0 ${isSelected ? "2px" : "1px"} rgba(255,255,255,0.88);`;
  pill.textContent = isSelected ? `${tag.id} · ${tag.stage}` : tag.id;

  const stem = document.createElement("div");
  stem.style.cssText = `width:2px;height:${stemHeight}px;background:linear-gradient(to bottom, ${bg}, rgba(255,255,255,0.75));`;

  const ring = document.createElement("div");
  ring.className = isUrgent ? "sanjay-sonar-ring" : "";
  ring.style.cssText = `color:${bg};width:${ringSize}px;height:${ringSize}px;border-radius:999px;border:${isSelected ? "2.5px" : "1.5px"} solid ${isSelected ? "#ffffff" : bg};background:${bg}22;box-shadow:0 0 18px ${bg}55;margin-top:-${ringSize / 2}px;display:flex;align-items:center;justify-content:center;`;

  const dot = document.createElement("div");
  dot.style.cssText = `width:7px;height:7px;border-radius:999px;background:${bg};box-shadow:0 0 0 2px rgba(255,255,255,0.9);`;
  ring.appendChild(dot);

  wrap.append(pill, stem, ring);
  return wrap;
}

export function OpsMap({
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
}: OpsMapProps) {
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
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: initialStyleRef.current,
      center: [location.lng, location.lat],
      zoom: viewMode === "overview" ? 14.3 : viewMode === "focus" ? 15.6 : 13.9,
      pitch: viewMode === "overview" ? 56 : viewMode === "focus" ? 62 : 0,
      bearing: viewMode === "overview" ? -18 : viewMode === "focus" ? -26 : 0,
      maxPitch: 75,
      attributionControl: false,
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

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(containerRef.current);

    mapRef.current = map;
    return () => {
      ro.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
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
    const tagList: MapTagMarker[] =
      allTags && allTags.length > 0
        ? allTags
        : [
            {
              id: tagId,
              label: tagId,
              landmark: location.landmark,
              lat: location.lat,
              lng: location.lng,
              severity: "RED",
              stage: "On Scene",
              etaLabel: "",
              accuracyM: location.accuracyM,
            },
          ];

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
        el.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:${isSelected ? "5px 10px" : "4px 8px"};border-radius:999px;background:${color};color:${textColor};font-family:var(--font-mono),monospace;font-size:11px;font-weight:600;box-shadow:0 8px 22px ${color}66,0 0 0 ${isSelected ? "2px" : "1px"} rgba(255,255,255,0.85);white-space:nowrap;cursor:pointer;outline:none;`;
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

      el.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;background:${bg};color:#f8fafc;font-family:var(--font-sans),sans-serif;font-size:11px;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.2);white-space:nowrap;`;
      const iconSpan = document.createElement("span");
      iconSpan.innerHTML = buildIconSvg(iconKind);
      iconSpan.style.display = "inline-flex";
      const labelSpan = document.createElement("span");
      const effEta = h.etaMinutes + (h.trafficDelayMin ?? 0);
      const compactName = h.shortName.replace(" Hospital", "").replace(" Hosp", "");
      labelSpan.textContent = isDeclined
        ? `${compactName} · Full`
        : h.trafficStatus === "BLOCKED"
        ? `${compactName} · Blocked`
        : `${compactName} · ${effEta}m · ${h.traumaBeds}b`;
      el.append(iconSpan, labelSpan);

      const mk = new maplibregl.Marker({ element: el }).setLngLat([h.lng, h.lat]).addTo(map);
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
    const camKey = `${viewMode}:${activeSelectedId}:${assignedHospitalId || recommendedHospitalId || "none"}:${hasFloatingPanels}`;
    if (lastCameraKeyRef.current !== camKey) {
      lastCameraKeyRef.current = camKey;
      const w = containerRef.current?.clientWidth ?? 600;
      const applyPad = hasFloatingPanels && w >= 1024;

      if (viewMode === "focus" && activeTag) {
        map.flyTo({
          center: [activeTag.lng, activeTag.lat],
          zoom: 15.6,
          pitch: 62,
          bearing: -26,
          padding: applyPad
            ? { top: 80, bottom: 130, left: 260, right: 350 }
            : { top: 60, bottom: 80, left: 20, right: 20 },
          duration: 850,
          essential: true,
        });
      } else if (viewMode === "overview" && activeTag) {
        // Compute exact 3D camera directly inside fitBounds (no cancelling easeTo!)
        const bounds = new maplibregl.LngLatBounds();
        tagList.forEach((t) => bounds.extend([t.lng, t.lat]));
        hospitals.forEach((h) => bounds.extend([h.lng, h.lat]));

        map.fitBounds(bounds, {
          padding: applyPad
            ? { top: 155, bottom: 235, left: 305, right: 405 }
            : { top: 120, bottom: 185, left: 36, right: 36 },
          maxZoom: applyPad ? 13.15 : 12.2,
          pitch: 40,
          bearing: -8,
          duration: 600,
        });
      } else {
        const bounds = new maplibregl.LngLatBounds();
        tagList.forEach((t) => bounds.extend([t.lng, t.lat]));
        hospitals.forEach((h) => bounds.extend([h.lng, h.lat]));

        map.fitBounds(bounds, {
          padding: applyPad
            ? { top: 110, bottom: 155, left: 265, right: 365 }
            : { top: 56, bottom: 64, left: 40, right: 40 },
          maxZoom: 14.2,
          pitch: 0,
          bearing: 0,
          duration: 650,
        });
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
  ]);

  return (
    <div className="relative h-full w-full min-h-[260px] bg-[var(--bg-canvas)]">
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
