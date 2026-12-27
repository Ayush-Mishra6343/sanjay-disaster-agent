"use client";

import { passcodeHeader } from "@/lib/demo-passcode-client";
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import type {
  RescueCase,
  Hospital,
  ClinicalObservation,
  IdTrait,
  PersonProfile,
  LocationState,
  TriageLevel,
  OfflineQueueItem,
  AgentTrace,
  TrafficStatus,
  FamilyInquiry,
  BodyZoneId,
} from "./sanjay-types";
import { toast } from "sonner";
import {
  createBroadcastSync,
  redactCasesForBroadcast,
  subscribeToCloudPulse,
  type LiveStateEnvelope,
} from "./sanjay-sync";

import { extractQrTagId } from "./qr-payload";
import {
  getKanpurFallbackSector,
  isValidKanpurCoord,
} from "./kanpur-geo";

export const STORAGE_KEY = "sanjay_state_v8_kanpur";

/** Resolve broadcast sync room: explicit `?room=code` for 2-device demos, otherwise isolated per browser session so strangers never pollute the map. */
function resolveSyncChannelName(): string {
  if (typeof window === "undefined") return "sanjay-ops-isolated";
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = (params.get("room") || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24);
    if (rawRoom) {
      window.sessionStorage.setItem("sanjay_sync_room", rawRoom);
      return `sanjay-ops-room-${rawRoom}`;
    }
    const savedRoom = window.sessionStorage.getItem("sanjay_sync_room");
    if (savedRoom) return `sanjay-ops-room-${savedRoom}`;
    let sid = window.sessionStorage.getItem("sanjay_session_id");
    if (!sid) {
      sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem("sanjay_session_id", sid);
    }
    return `sanjay-ops-sess-${sid}`;
  } catch {
    return "sanjay-ops-isolated";
  }
}
const STATIC_INIT_TS = "00:00:00 IST";

function nowIst(): string {
  const t = new Date().toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return `${t} IST`;
}

function uid(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// 5 real OSM-verified central Kanpur hospitals (bed/ICU/traffic counts are simulated demo data)
const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: "hosp-metro",
    name: "Madhuraj Multi Speciality Hospital",
    shortName: "Madhuraj",
    lat: 26.4796,
    lng: 80.3175,
    traumaBeds: 0,
    icuFull: true,
    etaMinutes: 4,
    status: "AVAILABLE",
    trafficStatus: "MODERATE",
    trafficDelayMin: 3,
    corridorName: "NH34 · Moti Jheel",
  },
  {
    id: "hosp-city",
    name: "LLR Hospital (Hallett Trauma)",
    shortName: "LLR Hospital",
    lat: 26.4792,
    lng: 80.3117,
    traumaBeds: 2,
    icuFull: false,
    etaMinutes: 6,
    status: "AVAILABLE",
    trafficStatus: "CLEAR",
    trafficDelayMin: 0,
    corridorName: "Narendra Mohan Flyover",
  },
  {
    id: "hosp-mariampur",
    name: "Mariampur Hospital",
    shortName: "Mariampur",
    lat: 26.465,
    lng: 80.3059,
    traumaBeds: 3,
    icuFull: false,
    etaMinutes: 9,
    status: "AVAILABLE",
    trafficStatus: "CLEAR",
    trafficDelayMin: 0,
    corridorName: "Govind Nagar Rd",
  },
  {
    id: "hosp-apex",
    name: "Regency Hospital (Sarvodaya Nagar)",
    shortName: "Regency Hosp",
    lat: 26.4794,
    lng: 80.3016,
    traumaBeds: 4,
    icuFull: false,
    etaMinutes: 11,
    status: "AVAILABLE",
    trafficStatus: "CLEAR",
    trafficDelayMin: 0,
    corridorName: "NH34 · Sarvodaya Nagar",
  },
  {
    id: "hosp-fortune",
    name: "Fortune Hospital",
    shortName: "Fortune",
    lat: 26.4879,
    lng: 80.2893,
    traumaBeds: 5,
    icuFull: false,
    etaMinutes: 14,
    status: "AVAILABLE",
    trafficStatus: "CLEAR",
    trafficDelayMin: 0,
    corridorName: "NH34 · Kalyanpur Rd",
  },
];

const TRAFFIC_CYCLE: { status: TrafficStatus; delay: number; label: string }[] = [
  { status: "CLEAR", delay: 0, label: "Clear corridor" },
  { status: "MODERATE", delay: 4, label: "Moderate slowdown (+4m)" },
  { status: "HEAVY", delay: 11, label: "Heavy flood congestion (+11m)" },
  { status: "BLOCKED", delay: 99, label: "Road flooded / blocked" },
];

type DispatchState = Pick<RescueCase, "status" | "priorStatus" | "requiresFreshAck" | "assignedHospitalId">;

function dispatchStatus(patient: DispatchState) {
  return patient.status === "DETERIORATION_UPDATE" ? patient.priorStatus : patient.status;
}

export function canStartHospitalAlert(patient: DispatchState) {
  const status = dispatchStatus(patient);
  return status === "CAPTURED" || status === "HOSPITAL_QUERYING";
}

export function isHospitalRequestPending(patient: DispatchState, hospitalId: string) {
  return patient.assignedHospitalId === hospitalId && dispatchStatus(patient) === "ALERT_SENT";
}

export function canAcknowledgeHospitalUpdate(patient: DispatchState) {
  const status = dispatchStatus(patient);
  return Boolean(patient.assignedHospitalId) &&
    patient.requiresFreshAck &&
    (status === "ACCEPTED" || status === "RE_ACKNOWLEDGED");
}

function advanceHospitalRequest(patient: DispatchState, status: "ALERT_SENT" | "ACCEPTED") {
  return patient.requiresFreshAck
    ? { status: "DETERIORATION_UPDATE" as const, priorStatus: status }
    : { status, priorStatus: null };
}

export function effectiveEta(h: Hospital): number {
  return h.etaMinutes + (h.trafficDelayMin ?? 0);
}

function makeInitialCases(ts: string): RescueCase[] {
  return [
    {
      tagId: "SJ-042",
      triage: null, // EMS safety rule: never pre-assign triage category silently
      status: "CAPTURED",
      alertVersion: 1,
      requiresFreshAck: false,
      consciousness: "Brief LOC",
      assignedHospitalId: null,
      recommendedHospitalId: "hosp-city", // Madhuraj has 0 beds / ICU full -> LLR Hospital
      location: {
        lat: 26.4758,
        lng: 80.3168,
        accuracyM: 0,
        source: "DEMO_LOCATION",
        landmark: "Moti Jheel Rd, Swaroop Nagar, Kanpur",
        updatedAt: ts,
      },
      clinicalObservations: [
        {
          id: "obs-42-1",
          bodyZone: "head",
          label: "Visible forehead laceration",
          severityFlag: "RED_FLAG",
          notes:
            "Active surface bleeding observed; reported brief loss of consciousness. Internal injury cannot be assessed from image alone.",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
          alertVersion: 1,
        },
        {
          id: "obs-42-2",
          bodyZone: "left-forearm",
          label: "Abrasion on left forearm",
          severityFlag: "CAUTION",
          notes: "Superficial scrape, debris present; responder confirmation required.",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
          alertVersion: 1,
        },
      ],
      idTraits: [
        {
          id: "id-42-1",
          category: "tattoo",
          bodyZone: "left-forearm",
          description: "Flying bird motif",
          color: "Black ink",
          conditionNote: "High visibility even with muddy clothing",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
        },
        {
          id: "id-42-2",
          category: "watch",
          bodyZone: "left-hand",
          description: "Analog wristwatch, matte strap",
          color: "Black",
          source: "AI_VISION",
          verified: true,
          timestamp: ts,
        },
        {
          id: "id-42-3",
          category: "clothing",
          bodyZone: "chest",
          description: "Collared cotton shirt",
          color: "Blue",
          conditionNote: "Muddy / soaked — unreliable standalone clue",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
        },
      ],
      idAuditLog: [],
      traces: [
        {
          id: "tr-42-1",
          stepType: "GPS_LOCK",
          summary: "Sample Kanpur location loaded (Moti Jheel, 26.4758, 80.3168)",
          evidenceRef: "[Demo Location · Not Live GPS]",
          timestamp: ts,
        },
        {
          id: "tr-42-2",
          stepType: "VISION_EXTRACT",
          summary: "Sample data: 2 preloaded observations + 3 restricted ID clues",
          evidenceRef: "[Sample Data · UNVERIFIED]",
          reasoning:
            "Clothing marked muddy; tattoo and watch prioritized in Restricted ID Vault for authorized review.",
          timestamp: ts,
        },
      ],
      lastUpdatedAt: ts,
    },
    {
      tagId: "SJ-019",
      triage: "AMBER",
      status: "ACCEPTED",
      alertVersion: 1,
      requiresFreshAck: false,
      consciousness: "Alert",
      assignedHospitalId: "hosp-apex",
      recommendedHospitalId: "hosp-apex",
      location: {
        lat: 26.4829,
        lng: 80.3001,
        accuracyM: 0,
        source: "DEMO_LOCATION",
        landmark: "Rawatpur Crossing, GT Rd, Kanpur",
        updatedAt: ts,
      },
      personProfile: {
        summaryLine: "Medium-complexioned adult female · Green cotton kurta · Silver bangle",
        complexion: "Medium brown complexion",
        hair: "Long dark hair, tied back",
        clothing: "Green cotton kurta",
        durableMarks: "Silver bangle on right wrist",
        apparentBuild: "Adult female",
        source: "AI_VISION",
        updatedAt: ts,
      },
      clinicalObservations: [
        {
          id: "obs-19-1",
          bodyZone: "right-shin",
          label: "Suspected lower-leg fracture",
          severityFlag: "CAUTION",
          notes: "Swelling and pain on weight-bearing; splinted on scene.",
          source: "VOICE_RESPONDER",
          verified: true,
          verifiedBy: "Responder-2",
          timestamp: ts,
          alertVersion: 1,
        },
      ],
      idTraits: [
        {
          id: "id-19-1",
          category: "jewelry",
          bodyZone: "right-hand",
          description: "Silver bangle on right wrist",
          color: "Silver",
          source: "AI_VISION",
          verified: true,
          timestamp: ts,
        },
        {
          id: "id-19-2",
          category: "clothing",
          bodyZone: "chest",
          description: "Green cotton kurta",
          color: "Green",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
        },
      ],
      idAuditLog: [],
      traces: [
        {
          id: "tr-19-1",
          stepType: "ALERT_V1",
          summary: "Load-balanced to Regency Hospital (Sarvodaya Nagar)",
          evidenceRef: "[Hospital Desk · 11m]",
          timestamp: ts,
        },
      ],
      lastUpdatedAt: ts,
    },
    {
      tagId: "SJ-043",
      triage: "GREEN",
      status: "ALERT_SENT",
      alertVersion: 1,
      requiresFreshAck: false,
      consciousness: "Alert",
      assignedHospitalId: "hosp-mariampur",
      recommendedHospitalId: "hosp-mariampur",
      location: {
        lat: 26.4665,
        lng: 80.3115,
        accuracyM: 0,
        source: "DEMO_LOCATION",
        landmark: "Mariampur Rd, Govind Nagar, Kanpur",
        updatedAt: ts,
      },
      personProfile: {
        summaryLine: "Adult male · White round-neck t-shirt · Scar above right brow",
        complexion: "Medium complexion",
        hair: "Short black hair",
        clothing: "White round-neck t-shirt, grey trousers",
        durableMarks: "Small old scar above right eyebrow",
        apparentBuild: "Adult male",
        source: "AI_VISION",
        updatedAt: ts,
      },
      clinicalObservations: [
        {
          id: "obs-43-1",
          bodyZone: "right-forearm",
          label: "Shallow forearm laceration",
          severityFlag: "INFO",
          notes: "Minor bleeding controlled with dressing; walking wounded.",
          source: "MEDIC_CONFIRMED",
          verified: true,
          verifiedBy: "Medic-1",
          timestamp: ts,
          alertVersion: 1,
        },
      ],
      idTraits: [
        {
          id: "id-43-1",
          category: "scar",
          bodyZone: "head",
          description: "Small scar above right eyebrow",
          color: "Skin-tone",
          conditionNote: "Durable identifying mark",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
        },
        {
          id: "id-43-2",
          category: "clothing",
          bodyZone: "chest",
          description: "White round-neck t-shirt",
          color: "White",
          source: "AI_VISION",
          verified: false,
          timestamp: ts,
        },
      ],
      idAuditLog: [],
      traces: [
        {
          id: "tr-43-1",
          stepType: "ALERT_V1",
          summary: "Routed minor case to Mariampur Hospital (9m)",
          evidenceRef: "[Load-balanced · Govind Nagar Rd]",
          timestamp: ts,
        },
      ],
      lastUpdatedAt: ts,
    },
  ];
}

function nextTagNumber(cases: RescueCase[]): string {
  const maxNum = cases.reduce((max, c) => {
    const m = /^SJ-(\d+)$/i.exec(c.tagId);
    const n = m ? Number(m[1]) : 43;
    return Number.isFinite(n) && n > max ? n : max;
  }, 43);
  return `SJ-${String(maxNum + 1).padStart(3, "0")}`;
}

function pickBestHospital(
  hospitals: Hospital[],
  cases: RescueCase[],
  excludeId?: string
): Hospital | null {
  const eligible = hospitals.filter(
    (h) =>
      h.id !== excludeId &&
      h.status !== "DECLINED" &&
      h.traumaBeds > 0 &&
      !h.icuFull &&
      h.trafficStatus !== "BLOCKED"
  );
  if (eligible.length === 0) return null;
  // Soft load-balancing: add +2 min penalty per already-assigned active case so mass-casualty load spreads!
  return eligible.sort((a, b) => {
    const aLoad = cases.filter((c) => c.assignedHospitalId === a.id).length;
    const bLoad = cases.filter((c) => c.assignedHospitalId === b.id).length;
    return effectiveEta(a) + aLoad * 2 - (effectiveEta(b) + bLoad * 2);
  })[0];
}

interface PersistedState {
  cases: RescueCase[];
  activeTagId: string;
  hospitals: Hospital[];
  familyInquiries: FamilyInquiry[];
  offlineQueue: OfflineQueueItem[];
  simulateOffline: boolean;
  darkMode: boolean;
}

interface SanjayContextValue extends PersistedState {
  activeCase: RescueCase;
  demoGeneration: number;
  isOnline: boolean;
  setDarkMode: (dark: boolean) => void;
  setSimulateOffline: (offline: boolean) => void;
  flushOfflineQueue: () => void;
  selectCase: (tagId: string) => void;
  createNewCase: (opts?: {
    landmark?: string;
    lat?: number;
    lng?: number;
    accuracyM?: number;
    source?: LocationState["source"];
  }) => string;
  updateLocation: (loc: Partial<LocationState>, targetTagId?: string) => void;
  setTriage: (triage: TriageLevel) => void;
  acceptSuggestedTriage: () => void;
  setAgeGroup: (ageGroup: "adult" | "child") => void;
  setVitals: (patch: {
    respirations?: RescueCase["respirations"];
    perfusion?: RescueCase["perfusion"];
  }) => void;
  setConsciousness: (c: RescueCase["consciousness"]) => void;
  verifyObservation: (id: string, actor?: string) => void;
  addObservation: (
    obs: Omit<ClinicalObservation, "id" | "timestamp" | "alertVersion">,
    targetTagId?: string
  ) => void;
  addIdTrait: (trait: Omit<IdTrait, "id" | "timestamp">) => void;
  applyVisionCapture: (
    payload: {
      personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
      suggestedTriage: Exclude<TriageLevel, null> | null;
      triageReason?: string | null;
      photoThumb?: string | null;
      observations: Omit<ClinicalObservation, "id" | "timestamp" | "alertVersion" | "source" | "verified">[];
      idTraits: Omit<IdTrait, "id" | "timestamp" | "source" | "verified">[];
      sourceLabel: string;
    },
    targetTagId?: string
  ) => void;
  logIdVaultAccess: (actorRole: string, actorName: string, reason: string) => void;
  sendPreAlert: (hospitalId?: string) => void;
  stageMadhurajDemoRequest: () => void;
  hospitalDecline: (hospitalId: string, reason: string) => void;
  cycleHospitalTraffic: (hospitalId: string, nextStatus?: TrafficStatus) => void;
  approveReroute: () => void;
  hospitalAccept: (hospitalId: string) => void;
  triggerDeterioration: (
    label: string,
    note: string,
    source?: ClinicalObservation["source"],
    bodyZone?: BodyZoneId
  ) => void;
  undoLastDeterioration: () => void;
  hospitalAcknowledgeUpdate: (actor?: string) => void;
  scanQrArrival: (
    scannedTagId: string,
    confirmedBy: string
  ) => Promise<{ ok: boolean; message: string }>;
  addTrace: (trace: Omit<AgentTrace, "id" | "timestamp">) => void;
  submitFamilyInquiry: (input: {
    reporterName: string;
    contact: string;
    query: string;
    language: "hi-IN" | "en-IN";
    matchedTagId?: string | null;
  }) => FamilyInquiry;
  answerStatusQuestion: (
    question: string
  ) => { answerHi: string; answerEn: string; evidence: string };
  resetDemo: () => void;
}

const SanjayContext = createContext<SanjayContextValue | null>(null);

export function SanjayProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(() => ({
    cases: makeInitialCases(STATIC_INIT_TS),
    activeTagId: "SJ-042",
    hospitals: INITIAL_HOSPITALS,
    familyInquiries: [],
    offlineQueue: [],
    simulateOffline: false,
    darkMode: true,
  }));
  const [demoGeneration, setDemoGeneration] = useState(0);
  const demoGenerationRef = useRef(0);
  const stateRef = useRef<PersistedState>(state);
  stateRef.current = state;
  const [hydrated, setHydrated] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const isOnline = browserOnline && !state.simulateOffline;
  const clientIdRef = useRef<string>(uid("tab"));
  const suppressNextBroadcastRef = useRef<boolean>(false);
  const broadcastRef = useRef<{
    publish: (env: LiveStateEnvelope) => void;
    close: () => void;
    active: boolean;
  } | null>(null);
  const cloudActiveRef = useRef<boolean>(false);
  const suppressNextCloudPushRef = useRef<boolean>(false);
  const cloudPulseRef = useRef<{
    notify: (senderId: string) => void;
    close: () => void;
  } | null>(null);
  const cloudPushTimerRef = useRef<number | null>(null);
  const lastLocalCaseEditMsRef = useRef<number>(0);
  const agentSeqRef = useRef<number>(0);
  const agentAbortRef = useRef<AbortController | null>(null);

  const activeCase =
    state.cases.find((c) => c.tagId === state.activeTagId) ?? state.cases[0];

  const updateCaseById = useCallback(
    (
      targetId: string,
      updater: (c: RescueCase, prev: PersistedState) => RescueCase,
      prev: PersistedState
    ): RescueCase[] => {
      return prev.cases.map((c) => (c.tagId === targetId ? updater(c, prev) : c));
    },
    []
  );

  const updateActiveCase = useCallback(
    (updater: (c: RescueCase, prev: PersistedState) => RescueCase, prev: PersistedState): RescueCase[] => {
      return updateCaseById(prev.activeTagId, updater, prev);
    },
    [updateCaseById]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (Array.isArray(parsed?.cases) && parsed.cases.length > 0) {
          const mergedHospitals: Hospital[] = (parsed.hospitals ?? INITIAL_HOSPITALS).map((h) => {
            const seed = INITIAL_HOSPITALS.find((s) => s.id === h.id);
            return {
              ...seed,
              ...h,
              trafficStatus: h.trafficStatus ?? seed?.trafficStatus ?? "CLEAR",
              trafficDelayMin: h.trafficDelayMin ?? seed?.trafficDelayMin ?? 0,
              corridorName: h.corridorName ?? seed?.corridorName ?? "Main corridor",
            };
          });
          // Ensure any newly added Kanpur hospitals appear even on cached state
          for (const seed of INITIAL_HOSPITALS) {
            if (!mergedHospitals.some((h) => h.id === seed.id)) {
              mergedHospitals.push(seed);
            }
          }
          const sanitizedCases = parsed.cases.map((c, idx) => {
            if (isValidKanpurCoord(c.location?.lat, c.location?.lng)) return c;
            const sec = getKanpurFallbackSector(idx);
            return {
              ...c,
              location: {
                ...c.location,
                lat: sec.lat,
                lng: sec.lng,
                accuracyM: 0,
                source: "DEMO_LOCATION" as const,
                landmark: sec.landmark,
              },
            };
          });
          setState({
            cases: sanitizedCases,
            activeTagId: parsed.activeTagId ?? sanitizedCases[0].tagId,
            hospitals: mergedHospitals,
            familyInquiries: Array.isArray(parsed.familyInquiries) ? parsed.familyInquiries : [],
            offlineQueue: Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [],
            simulateOffline: Boolean(parsed.simulateOffline),
            darkMode: parsed.darkMode ?? true,
          });
        } else {
          setState((prev) => ({ ...prev, cases: makeInitialCases(nowIst()) }));
        }
      } else {
        setState((prev) => ({ ...prev, cases: makeInitialCases(nowIst()) }));
      }
    } catch {
      setState((prev) => ({ ...prev, cases: makeInitialCases(nowIst()) }));
    }
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const next = JSON.parse(e.newValue) as PersistedState;
          if (Array.isArray(next?.cases) && next.cases.length > 0) {
            suppressNextBroadcastRef.current = true;
            setState(next);
          }
        } catch {
          // ignore invalid JSON
        }
      }
    };
    window.addEventListener("storage", onStorage);
    const syncNavigatorOnline = () => {
      if (typeof navigator !== "undefined") {
        setBrowserOnline(navigator.onLine);
      }
    };
    const handleOnline = () => {
      setBrowserOnline(true);
      if (!stateRef.current.simulateOffline) {
        toast.success("Network connection restored");
      }
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      toast.warning("Connection lost — updates will queue locally per patient tag");
    };
    syncNavigatorOnline();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fallback: strip photoThumb if localStorage hits quota
      try {
        const lean = {
          ...state,
          cases: state.cases.map(({ photoThumb: _p, ...rest }) => {
            void _p;
            return rest;
          }),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(lean));
      } catch {
        // ignore if storage disabled
      }
    }
    if (suppressNextBroadcastRef.current) {
      suppressNextBroadcastRef.current = false;
      return;
    }
    if (!state.simulateOffline && browserOnline && broadcastRef.current?.active) {
      broadcastRef.current.publish({
        senderId: clientIdRef.current,
        sentAt: Date.now(),
        cases: redactCasesForBroadcast(state.cases),
        hospitals: state.hospitals,
      });
    }
  }, [state, hydrated, browserOnline]);

  // Shared cross-device Supabase Realtime Broadcast (privacy-minimal status only)
  useEffect(() => {
    if (!hydrated) return;
    const sync = createBroadcastSync(resolveSyncChannelName(), (env) => {
      if (env.senderId === clientIdRef.current) return;
      suppressNextBroadcastRef.current = true;
      setState((prev) => {
        const remoteMap = new Map(env.cases.map((rc) => [rc.tagId, rc]));
        // Merge by tagId: never delete a patient that exists locally and isn't in the remote packet
        const mergedCases: RescueCase[] = prev.cases.map((existing) => {
          const remote = remoteMap.get(existing.tagId);
          if (!remote) return existing;
          remoteMap.delete(existing.tagId);
          // Never regress a locally QR-verified arrival from a broadcast packet
          const nextStatus =
            existing.status === "ARRIVED_QR_VERIFIED"
              ? existing.status
              : remote.status;
          return {
            ...existing,
            triage: remote.triage,
            status: nextStatus,
            priorStatus: nextStatus === "DETERIORATION_UPDATE"
              ? remote.priorStatus ?? existing.priorStatus
              : null,
            alertVersion: Math.max(existing.alertVersion, remote.alertVersion),
            requiresFreshAck:
              existing.status === "ARRIVED_QR_VERIFIED" ? false : remote.requiresFreshAck,
            assignedHospitalId: remote.assignedHospitalId,
            recommendedHospitalId: remote.recommendedHospitalId,
            location: {
              ...existing.location,
              source: remote.location?.source ?? existing.location.source,
            },
            lastUpdatedAt: remote.lastUpdatedAt,
          };
        });
        for (const remote of remoteMap.values()) {
          const fallbackSector = getKanpurFallbackSector(mergedCases.length);
          mergedCases.push({
            tagId: remote.tagId,
            triage: remote.triage,
            status: remote.status,
            priorStatus: remote.priorStatus,
            alertVersion: remote.alertVersion,
            requiresFreshAck: remote.requiresFreshAck,
            consciousness: "Unknown",
            assignedHospitalId: remote.assignedHospitalId,
            recommendedHospitalId: remote.recommendedHospitalId,
            location: {
              lat: fallbackSector.lat,
              lng: fallbackSector.lng,
              accuracyM: 0,
              source: remote.location?.source ?? "DEMO_LOCATION",
              landmark: "Kanpur (synced)",
              updatedAt: remote.lastUpdatedAt,
            },
            clinicalObservations: [],
            idTraits: [],
            idAuditLog: [],
            traces: [],
            lastUpdatedAt: remote.lastUpdatedAt,
          });
        }
        return {
          ...prev,
          cases: mergedCases,
          // Never overwrite the remote device's activeTagId or local familyInquiries
          hospitals: env.hospitals,
        };
      });
    });
    broadcastRef.current = sync;
    return () => {
      sync.close();
      broadcastRef.current = null;
    };
  }, [hydrated]);

  // Live cloud Postgres hydration & refresh signal via /api/cases (auto-activates when SUPABASE_SERVICE_ROLE_KEY is set on server)
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;

    const pullFromCloud = async () => {
      try {
        const res = await fetch("/api/cases", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          hospitals?: Array<{
            id: string;
            name: string;
            short_name: string;
            lat: number;
            lng: number;
            trauma_beds_available: number;
            icu_full: boolean;
            status: Hospital["status"];
            decline_reason?: string | null;
            eta_minutes: number;
            traffic_status?: TrafficStatus | null;
            traffic_delay_min?: number | null;
            corridor_name?: string | null;
          }>;
          cases?: Array<{
            tag_id: string;
            triage: TriageLevel;
            status: RescueCase["status"];
            alert_version: number;
            requires_fresh_ack: boolean;
            assigned_hospital_id: string | null;
            recommended_hospital_id: string | null;
            lat: number;
            lng: number;
            gps_accuracy_m?: number | null;
            gps_source?: LocationState["source"] | null;
            landmark?: string | null;
            consciousness?: string | null;
            arrived_at?: string | null;
            arrived_hospital?: string | null;
            arrived_confirmed_by?: string | null;
            updated_at?: string | null;
          }>;
        };

        if (!data.configured || cancelled) {
          cloudActiveRef.current = false;
          return;
        }
        cloudActiveRef.current = true;

        const remoteHosps = data.hospitals ?? [];
        const remoteCases = data.cases ?? [];
        if (remoteHosps.length === 0 && remoteCases.length === 0) return;

        const ALLOWED_CONSCIOUSNESS = new Set<RescueCase["consciousness"]>([
          "Unknown",
          "Alert",
          "Verbal",
          "Pain",
          "Unresponsive",
          "Brief LOC",
        ]);
        const safeConsciousness = (
          val: string | null | undefined,
          fallback: RescueCase["consciousness"]
        ): RescueCase["consciousness"] =>
          val && ALLOWED_CONSCIOUSNESS.has(val as RescueCase["consciousness"])
            ? (val as RescueCase["consciousness"])
            : fallback;

        suppressNextCloudPushRef.current = true;
        suppressNextBroadcastRef.current = true;
        const hasPendingLocalPush =
          cloudPushTimerRef.current !== null ||
          Date.now() - lastLocalCaseEditMsRef.current < 1500;
        setState((prev) => {
          const nextHospitals: Hospital[] =
            !hasPendingLocalPush && remoteHosps.length > 0
              ? remoteHosps
                  .filter((h) => isValidKanpurCoord(h.lat, h.lng))
                  .map((h) => {
                    const seed = prev.hospitals.find((s) => s.id === h.id);
                    return {
                      id: h.id,
                      name: h.name,
                      shortName: h.short_name,
                      lat: h.lat,
                      lng: h.lng,
                      traumaBeds: h.trauma_beds_available,
                      icuFull: Boolean(h.icu_full),
                      status: h.status,
                      declineReason: h.decline_reason ?? seed?.declineReason,
                      etaMinutes: h.eta_minutes,
                      trafficStatus: h.traffic_status ?? seed?.trafficStatus ?? "CLEAR",
                      trafficDelayMin: h.traffic_delay_min ?? seed?.trafficDelayMin ?? 0,
                      corridorName: h.corridor_name ?? seed?.corridorName,
                    };
                  })
              : prev.hospitals;

          const remoteCaseMap = new Map(remoteCases.map((rc) => [rc.tag_id.toUpperCase(), rc]));
          const mergedCases: RescueCase[] = prev.cases.map((existing) => {
            const rc = remoteCaseMap.get(existing.tagId.toUpperCase());
            if (!rc) return existing;
            remoteCaseMap.delete(existing.tagId.toUpperCase());
            // Never overwrite an active local workflow while a local mutation is pending or newer than the cloud row
            if (hasPendingLocalPush) return existing;
            const STATUS_RANK: Record<RescueCase["status"], number> = {
              CAPTURED: 0,
              HOSPITAL_QUERYING: 1,
              ALERT_SENT: 2,
              HOSPITAL_DECLINED: 2,
              ACCEPTED: 3,
              DETERIORATION_UPDATE: 4,
              RE_ACKNOWLEDGED: 5,
              ARRIVED_QR_VERIFIED: 6,
            };
            const remoteUpdatedMs = rc.updated_at ? Date.parse(rc.updated_at) : 0;
            const localAhead =
              existing.alertVersion > (rc.alert_version || 1) ||
              (existing.alertVersion === (rc.alert_version || 1) &&
                STATUS_RANK[existing.status] > STATUS_RANK[rc.status]);
            const sameHospitalDeclineStale =
              existing.status === "HOSPITAL_DECLINED" &&
              rc.status === "ALERT_SENT" &&
              existing.alertVersion === (rc.alert_version || 1) &&
              (!rc.assigned_hospital_id ||
                rc.assigned_hospital_id !== existing.recommendedHospitalId);
            if (
              localAhead ||
              sameHospitalDeclineStale ||
              (existing.status === "ARRIVED_QR_VERIFIED" && rc.status !== "ARRIVED_QR_VERIFIED") ||
              (existing.lastUpdatedAt && Number.isFinite(remoteUpdatedMs) && remoteUpdatedMs < lastLocalCaseEditMsRef.current)
            ) {
              return existing;
            }
            const keepArrived = existing.status === "ARRIVED_QR_VERIFIED";
            const nextStatus = keepArrived ? existing.status : rc.status;
            const validCoords = isValidKanpurCoord(rc.lat, rc.lng);
            return {
              ...existing,
              triage: rc.triage,
              status: nextStatus,
              priorStatus:
                nextStatus === "DETERIORATION_UPDATE"
                  ? existing.priorStatus ?? (existing.status !== "DETERIORATION_UPDATE" ? existing.status : null)
                  : null,
              alertVersion: Math.max(existing.alertVersion, rc.alert_version || 1),
              requiresFreshAck: keepArrived ? false : Boolean(rc.requires_fresh_ack),
              assignedHospitalId: rc.assigned_hospital_id,
              recommendedHospitalId: rc.recommended_hospital_id,
              consciousness: safeConsciousness(rc.consciousness, existing.consciousness),
              arrivedAt: rc.arrived_at ?? existing.arrivedAt,
              arrivedHospital: rc.arrived_hospital ?? existing.arrivedHospital,
              arrivedConfirmedBy: rc.arrived_confirmed_by ?? existing.arrivedConfirmedBy,
              location: validCoords
                ? {
                    ...existing.location,
                    lat: rc.lat,
                    lng: rc.lng,
                    accuracyM: rc.gps_accuracy_m ?? existing.location.accuracyM,
                    source: rc.gps_source ?? existing.location.source,
                    landmark: rc.landmark || existing.location.landmark,
                    updatedAt: rc.updated_at || existing.location.updatedAt,
                  }
                : existing.location,
              lastUpdatedAt: rc.updated_at || existing.lastUpdatedAt,
            };
          });

          for (const rc of remoteCaseMap.values()) {
            const fallbackSector = getKanpurFallbackSector(mergedCases.length);
            const validCoords = isValidKanpurCoord(rc.lat, rc.lng);
            mergedCases.push({
              tagId: rc.tag_id.toUpperCase(),
              triage: rc.triage,
              status: rc.status,
              alertVersion: rc.alert_version || 1,
              requiresFreshAck: Boolean(rc.requires_fresh_ack),
              consciousness: safeConsciousness(rc.consciousness, "Unknown"),
              assignedHospitalId: rc.assigned_hospital_id,
              recommendedHospitalId: rc.recommended_hospital_id,
              arrivedAt: rc.arrived_at ?? undefined,
              arrivedHospital: rc.arrived_hospital ?? undefined,
              arrivedConfirmedBy: rc.arrived_confirmed_by ?? undefined,
              location: {
                lat: validCoords ? rc.lat : fallbackSector.lat,
                lng: validCoords ? rc.lng : fallbackSector.lng,
                accuracyM: rc.gps_accuracy_m ?? 0,
                source: rc.gps_source ?? "DEMO_LOCATION",
                landmark: rc.landmark || fallbackSector.landmark,
                updatedAt: rc.updated_at || nowIst(),
              },
              clinicalObservations: [],
              idTraits: [],
              idAuditLog: [],
              traces: [],
              lastUpdatedAt: rc.updated_at || nowIst(),
            });
          }

          return {
            ...prev,
            hospitals: nextHospitals.length > 0 ? nextHospitals : prev.hospitals,
            cases: mergedCases,
          };
        });
      } catch {
        // Silent fail-open to local/broadcast mode
      }
    };

    void pullFromCloud();
    const pulse = subscribeToCloudPulse("sanjay-kanpur-cloud", (senderId) => {
      if (senderId === clientIdRef.current) return;
      void pullFromCloud();
    });
    cloudPulseRef.current = pulse;

    return () => {
      cancelled = true;
      pulse.close();
      cloudPulseRef.current = null;
      if (cloudPushTimerRef.current !== null) {
        window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
    };
  }, [hydrated]);

  // Debounced push of operational updates to /api/cases when cloud persistence is active
  useEffect(() => {
    if (!hydrated || !cloudActiveRef.current || !browserOnline || state.simulateOffline) return;
    if (suppressNextCloudPushRef.current) {
      suppressNextCloudPushRef.current = false;
      return;
    }

    lastLocalCaseEditMsRef.current = Date.now();
    if (cloudPushTimerRef.current !== null) {
      window.clearTimeout(cloudPushTimerRef.current);
    }
    cloudPushTimerRef.current = window.setTimeout(() => {
      const snap = stateRef.current;
      const validCases = snap.cases
        .filter((c) => isValidKanpurCoord(c.location.lat, c.location.lng))
        .slice(0, 50)
        .map((c) => ({
          tagId: c.tagId,
          triage: c.triage,
          status: c.status,
          alertVersion: c.alertVersion,
          requiresFreshAck: c.requiresFreshAck,
          assignedHospitalId: c.assignedHospitalId,
          recommendedHospitalId: c.recommendedHospitalId,
          lat: c.location.lat,
          lng: c.location.lng,
          accuracyM: c.location.accuracyM,
          source: c.location.source,
          landmark: c.location.landmark,
          consciousness: c.consciousness || "Unknown",
          arrivedHospital: c.arrivedHospital ?? null,
          arrivedConfirmedBy: c.arrivedConfirmedBy ?? null,
        }));
      const validHospitals = snap.hospitals
        .filter((h) => isValidKanpurCoord(h.lat, h.lng))
        .slice(0, 20)
        .map((h) => ({
          id: h.id,
          name: h.name,
          shortName: h.shortName,
          lat: h.lat,
          lng: h.lng,
          traumaBeds: h.traumaBeds,
          icuFull: h.icuFull,
          status: h.status,
          declineReason: h.declineReason ?? null,
          etaMinutes: h.etaMinutes,
          trafficStatus: h.trafficStatus ?? "CLEAR",
          trafficDelayMin: h.trafficDelayMin ?? 0,
          corridorName: h.corridorName ?? null,
        }));

      void fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...passcodeHeader() },
        body: JSON.stringify({ cases: validCases, hospitals: validHospitals }),
      })
        .then((res) => {
          if (res.ok) {
            cloudPulseRef.current?.notify(clientIdRef.current);
          } else if (res.status === 401 || res.status === 503) {
            toast.warning("Cloud sync locked — tap Staff to enter passcode", {
              id: "cloud-auth",
            });
          }
        })
        .catch(() => {
          // Non-fatal: localStorage retains offline copy
        })
        .finally(() => {
          cloudPushTimerRef.current = null;
        });
    }, 250);

    return () => {
      if (cloudPushTimerRef.current !== null) {
        window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = null;
      }
    };
  }, [state.cases, state.hospitals, state.simulateOffline, browserOnline, hydrated]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", state.darkMode);
  }, [state.darkMode]);

  const setDarkMode = useCallback((darkMode: boolean) => {
    setState((prev) => ({ ...prev, darkMode }));
  }, []);

  const setSimulateOffline = useCallback((simulateOffline: boolean) => {
    setState((prev) => ({ ...prev, simulateOffline }));
    toast[simulateOffline ? "warning" : "success"](
      simulateOffline
        ? "Offline mode simulated — new updates queue locally"
        : "Network restored"
    );
  }, []);

  const selectCase = useCallback((tagId: string) => {
    setState((prev) => {
      if (!prev.cases.some((c) => c.tagId === tagId)) return prev;
      return { ...prev, activeTagId: tagId };
    });
  }, []);

  const createNewCase = useCallback(
    (opts?: {
      landmark?: string;
      lat?: number;
      lng?: number;
      accuracyM?: number;
      source?: LocationState["source"];
    }) => {
      const current = stateRef.current;
      const newId = nextTagNumber(current.cases);
      const ts = nowIst();
      // Distinct real Kanpur demo sectors so 10+ simultaneous tags spread cleanly across the map
      const idx = current.cases.length;
      const hasRealCoords = opts?.lat !== undefined && opts?.lng !== undefined;
      const sector = getKanpurFallbackSector(idx);
      const lat = opts?.lat ?? sector.lat;
      const lng = opts?.lng ?? sector.lng;
      const locationSource: LocationState["source"] = hasRealCoords
        ? (opts?.source ?? "AUTO_GPS")
        : "DEMO_LOCATION";
      const accuracyM = hasRealCoords ? (opts?.accuracyM ?? 0) : 0;
      const bestHosp = pickBestHospital(current.hospitals, current.cases);

      const newCase: RescueCase = {
        tagId: newId,
        triage: null,
        status: "CAPTURED",
        alertVersion: 1,
        requiresFreshAck: false,
        consciousness: "Unknown",
        assignedHospitalId: null,
        recommendedHospitalId: bestHosp?.id ?? null,
        location: {
          lat,
          lng,
          accuracyM,
          source: locationSource,
          landmark: opts?.landmark || sector.landmark,
          updatedAt: ts,
        },
        clinicalObservations: [],
        idTraits: [],
        idAuditLog: [],
        traces: [
          {
            id: uid("tr"),
            stepType: "GPS_LOCK",
            summary:
              locationSource === "DEMO_LOCATION"
                ? `Created ${newId} at demo coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})`
                : `Created ${newId} and pinned on Kanpur 3D map (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            evidenceRef:
              locationSource === "DEMO_LOCATION"
                ? "[Demo Coordinates · NOT_LIVE_GPS]"
                : "[Live Intake · NEW_TAG]",
            timestamp: ts,
          },
        ],
        lastUpdatedAt: ts,
      };

      setState((prev) => ({
        ...prev,
        cases: [newCase, ...prev.cases],
        activeTagId: newId,
      }));
      toast.success(`Created ${newId} — added live to Kanpur 3D map`);
      return newId;
    },
    []
  );

  const flushOfflineQueue = useCallback(() => {
    const current = stateRef.current;
    const navigatorOnline = typeof navigator !== "undefined" ? navigator.onLine : browserOnline;
    if (!browserOnline || !navigatorOnline) {
      toast.warning("Still offline — reconnect to the network before flushing queued updates.");
      return;
    }
    const pendingItems = current.offlineQueue.filter((item) => !item.synced);
    if (pendingItems.length === 0) return;
    const ts = nowIst();
    const items = [...pendingItems].reverse();
    let replayedCount = 0;
    let skippedCount = 0;

    setState((prev) => {
      let nextCases = prev.cases;
      let nextHospitals = prev.hospitals;

      for (const item of items) {
        try {
          const parsed = JSON.parse(item.payload) as Record<string, unknown>;
          // Patient-safety invariant: NEVER fall back to prev.activeTagId when replaying queued events.
          const itemTagId =
            (typeof item.tagId === "string" && item.tagId.trim()) ||
            (typeof parsed.tagId === "string" && parsed.tagId.trim()) ||
            "";
          const targetCase = itemTagId ? nextCases.find((c) => c.tagId === itemTagId) : undefined;
          if (!itemTagId || !targetCase) {
            skippedCount += 1;
            continue;
          }

          if (item.kind === "pre_alert" && typeof parsed.targetId === "string") {
            const targetId = parsed.targetId;
            const targetHosp = nextHospitals.find((h) => h.id === targetId);
            if (
              !targetCase.triage ||
              !canStartHospitalAlert(targetCase) ||
              (typeof parsed.alertVersion === "number" && parsed.alertVersion !== targetCase.alertVersion) ||
              !targetHosp ||
              targetHosp.status === "DECLINED" ||
              targetHosp.icuFull ||
              targetHosp.traumaBeds <= 0 ||
              targetHosp.trafficStatus === "BLOCKED"
            ) {
              skippedCount += 1;
              continue;
            }
            nextHospitals = nextHospitals.map((h) =>
              h.id === targetId && h.status !== "ACCEPTED" ? { ...h, status: "PENDING" } : h
            );
            nextCases = nextCases.map((c) =>
              c.tagId === itemTagId
                ? {
                    ...c,
                    ...advanceHospitalRequest(c, "ALERT_SENT"),
                    assignedHospitalId: targetId,
                    lastUpdatedAt: ts,
                    traces: [
                      {
                        id: uid("tr"),
                        stepType: "ALERT_V1",
                        summary: `Replayed queued alert for ${itemTagId} to ${targetHosp.shortName}`,
                        evidenceRef: `[Outbox Replay · ${ts}]`,
                        timestamp: ts,
                      },
                      ...c.traces,
                    ],
                  }
                : c
            );
            replayedCount += 1;
          } else if (item.kind === "observation" && parsed.label && parsed.bodyZone) {
            const obs = parsed as unknown as ClinicalObservation;
            nextCases = nextCases.map((c) => {
              if (c.tagId !== itemTagId) return c;
              const existingObs = c.clinicalObservations.find((o) => o.id === obs.id);
              const mergedObs: ClinicalObservation = existingObs
                ? {
                    ...existingObs,
                    ...obs,
                    // Never flip a verified finding back to false during replay.
                    verified: Boolean(existingObs.verified || obs.verified),
                    verifiedBy: existingObs.verified
                      ? existingObs.verifiedBy ?? obs.verifiedBy
                      : obs.verifiedBy,
                  }
                : obs;
              return {
                ...c,
                lastUpdatedAt: ts,
                clinicalObservations: [
                  mergedObs,
                  ...c.clinicalObservations.filter((o) => o.id !== obs.id),
                ],
              };
            });
            replayedCount += 1;
          } else {
            skippedCount += 1;
          }
        } catch {
          skippedCount += 1;
        }
      }

      return {
        ...prev,
        cases: nextCases,
        hospitals: nextHospitals,
        offlineQueue: [],
        simulateOffline: false,
      };
    });
    if (skippedCount > 0) {
      toast.warning(
        `Replayed ${replayedCount} event(s); skipped ${skippedCount} item(s) missing a valid tag or protected by newer status`
      );
    } else {
      toast.success(`Replayed ${replayedCount} queued event(s)`);
    }
  }, [browserOnline]);

  const updateLocation = useCallback(
    (loc: Partial<LocationState>, targetTagId?: string) => {
      const ts = nowIst();
      setState((prev) => {
        const resolvedTagId = targetTagId ?? prev.activeTagId;
        if (!prev.cases.some((c) => c.tagId === resolvedTagId)) return prev;
        return {
          ...prev,
          cases: updateCaseById(
            resolvedTagId,
            (c) => {
              const nextLoc = { ...c.location, ...loc, updatedAt: ts };
              const sourceLabel =
                nextLoc.source === "AUTO_GPS"
                  ? "Live GPS"
                  : nextLoc.source === "DEMO_LOCATION"
                  ? "Demo coordinates"
                  : nextLoc.source === "VOICE_LANDMARK"
                  ? "Voice landmark"
                  : "Manual pin";
              const accSuffix =
                nextLoc.source === "DEMO_LOCATION" && nextLoc.accuracyM <= 0
                  ? ""
                  : ` · ±${Math.round(nextLoc.accuracyM)}m`;
              return {
                ...c,
                location: nextLoc,
                lastUpdatedAt: ts,
                traces: [
                  {
                    id: uid("tr"),
                    stepType: "GPS_LOCK",
                    summary: `Location updated: ${nextLoc.lat.toFixed(4)}, ${nextLoc.lng.toFixed(4)}`,
                    evidenceRef: `[${sourceLabel}${accSuffix}]`,
                    timestamp: ts,
                  },
                  ...c.traces,
                ],
              };
            },
            prev
          ),
        };
      });
    },
    [updateCaseById]
  );

  const setTriage = useCallback(
    (triage: TriageLevel) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({ ...c, triage, suggestedTriage: null, lastUpdatedAt: ts }),
          prev
        ),
      }));
    },
    [updateActiveCase]
  );

  const acceptSuggestedTriage = useCallback(() => {
    const ts = nowIst();
    const curCase =
      stateRef.current.cases.find((c) => c.tagId === stateRef.current.activeTagId) ??
      stateRef.current.cases[0];
    const suggested = curCase?.suggestedTriage;
    if (!suggested) return;

    setState((prev) => ({
      ...prev,
      cases: updateActiveCase(
        (c) => {
          if (!c.suggestedTriage) return c;
          const level = c.suggestedTriage.level;
          const reason = c.suggestedTriage.reason;
          return {
            ...c,
            triage: level,
            suggestedTriage: null,
            lastUpdatedAt: ts,
            traces: [
              {
                id: uid("tr"),
                stepType: "VISION_EXTRACT",
                summary: `Medic confirmed suggested triage: ${level === "AMBER" ? "YELLOW" : level}`,
                evidenceRef: `[MEDIC_CONFIRMED · ${ts}]`,
                reasoning: reason,
                timestamp: ts,
              },
              ...c.traces,
            ],
          };
        },
        prev
      ),
    }));
    toast.success(`Triage confirmed: ${suggested.level === "AMBER" ? "YELLOW" : suggested.level}`);
  }, [updateActiveCase]);

  const setAgeGroup = useCallback(
    (ageGroup: "adult" | "child") => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase((c) => ({ ...c, ageGroup, lastUpdatedAt: ts }), prev),
      }));
    },
    [updateActiveCase]
  );

  const setVitals = useCallback(
    (patch: {
      respirations?: RescueCase["respirations"];
      perfusion?: RescueCase["perfusion"];
    }) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            ...(patch.respirations !== undefined ? { respirations: patch.respirations } : {}),
            ...(patch.perfusion !== undefined ? { perfusion: patch.perfusion } : {}),
            lastUpdatedAt: ts,
          }),
          prev
        ),
      }));
    },
    [updateActiveCase]
  );

  const setConsciousness = useCallback(
    (consciousness: RescueCase["consciousness"]) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase((c) => ({ ...c, consciousness, lastUpdatedAt: ts }), prev),
      }));
    },
    [updateActiveCase]
  );

  const verifyObservation = useCallback(
    (id: string, actor = "Responder-1") => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            lastUpdatedAt: ts,
            clinicalObservations: c.clinicalObservations.map((o) =>
              o.id === id ? { ...o, verified: true, verifiedBy: actor } : o
            ),
          }),
          prev
        ),
      }));
      toast.success("Observation marked checked");
    },
    [updateActiveCase]
  );

  const addObservation = useCallback(
    (
      obs: Omit<ClinicalObservation, "id" | "timestamp" | "alertVersion">,
      targetTagId?: string
    ) => {
      const ts = nowIst();
      setState((prev) => {
        const resolvedTagId = targetTagId ?? prev.activeTagId;
        const current = prev.cases.find((c) => c.tagId === resolvedTagId);
        if (!current) return prev;
        const entry: ClinicalObservation = {
          ...obs,
          id: uid("obs"),
          timestamp: ts,
          alertVersion: current.alertVersion,
        };
        const isOffline =
          prev.simulateOffline || (typeof navigator !== "undefined" && !navigator.onLine);
        const queueItem = isOffline
          ? [
              {
                id: uid("q"),
                tagId: current.tagId,
                kind: "observation" as const,
                label: `[${current.tagId}] Observation: ${obs.label}`,
                createdAt: ts,
                payload: JSON.stringify({ ...entry, tagId: current.tagId }),
                synced: false,
              },
              ...prev.offlineQueue,
            ]
          : prev.offlineQueue;
        return {
          ...prev,
          offlineQueue: queueItem,
          cases: updateCaseById(
            resolvedTagId,
            (c) => ({
              ...c,
              lastUpdatedAt: ts,
              clinicalObservations: [entry, ...c.clinicalObservations],
              traces: [
                {
                  id: uid("tr"),
                  stepType: obs.source === "VOICE_RESPONDER" ? "VOICE_PARSE" : "VISION_EXTRACT",
                  summary: `Added injury note: ${obs.label}`,
                  evidenceRef: `[${obs.source} · ${ts}]`,
                  timestamp: ts,
                },
                ...c.traces,
              ],
            }),
            prev
          ),
        };
      });
    },
    [updateCaseById]
  );

  const addIdTrait = useCallback(
    (trait: Omit<IdTrait, "id" | "timestamp">) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            lastUpdatedAt: ts,
            idTraits: [{ ...trait, id: uid("id"), timestamp: ts }, ...c.idTraits],
            traces: [
              {
                id: uid("tr"),
                stepType: "ID_VAULT",
                summary: `Stored restricted ${trait.category} clue (${trait.bodyZone})`,
                evidenceRef: `[Restricted ID Vault · ${trait.source}]`,
                timestamp: ts,
              },
              ...c.traces,
            ],
          }),
          prev
        ),
      }));
    },
    [updateActiveCase]
  );

  const applyVisionCapture = useCallback(
    (
      payload: {
        personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
        suggestedTriage: Exclude<TriageLevel, null> | null;
        triageReason?: string | null;
        photoThumb?: string | null;
        observations: Omit<ClinicalObservation, "id" | "timestamp" | "alertVersion" | "source" | "verified">[];
        idTraits: Omit<IdTrait, "id" | "timestamp" | "source" | "verified">[];
        sourceLabel: string;
      },
      targetTagId?: string
    ) => {
      const ts = nowIst();
      setState((prev) => {
        const resolvedTagId = targetTagId ?? prev.activeTagId;
        if (!prev.cases.some((c) => c.tagId === resolvedTagId)) return prev;
        return {
          ...prev,
          cases: updateCaseById(
            resolvedTagId,
            (c) => {
            // Preserve all medic-verified observations and non-AI entries; only replace unverified AI_VISION drafts.
            const keptObs = c.clinicalObservations.filter(
              (o) => o.source !== "AI_VISION" || o.verified === true
            );
            const seenObsKeys = new Set(
              keptObs.map((o) => `${o.bodyZone}::${o.label.trim().toLowerCase()}`)
            );
            const newObs: ClinicalObservation[] = [];
            for (const o of payload.observations) {
              const key = `${o.bodyZone}::${o.label.trim().toLowerCase()}`;
              if (seenObsKeys.has(key)) continue;
              seenObsKeys.add(key);
              newObs.push({
                ...o,
                id: uid("obs"),
                source: "AI_VISION",
                verified: false,
                timestamp: ts,
                alertVersion: c.alertVersion,
              });
            }

            // Preserve all medic-verified ID traits and non-AI entries; only replace unverified AI_VISION drafts.
            const keptTraits = c.idTraits.filter(
              (t) => t.source !== "AI_VISION" || t.verified === true
            );
            const seenTraitKeys = new Set(
              keptTraits.map(
                (t) => `${t.bodyZone}::${t.category}::${t.description.trim().toLowerCase()}`
              )
            );
            const newTraits: IdTrait[] = [];
            for (const t of payload.idTraits) {
              const key = `${t.bodyZone}::${t.category}::${t.description.trim().toLowerCase()}`;
              if (seenTraitKeys.has(key)) continue;
              seenTraitKeys.add(key);
              newTraits.push({
                ...t,
                id: uid("id"),
                source: "AI_VISION",
                verified: false,
                timestamp: ts,
              });
            }

            const nextProfile: PersonProfile | null = payload.personProfile
              ? { ...payload.personProfile, source: "AI_VISION", updatedAt: ts }
              : c.personProfile ?? null;

            const nextSuggestedTriage = payload.suggestedTriage
              ? {
                  level: payload.suggestedTriage,
                  reason:
                    payload.triageReason ||
                    "Visible cue detected — medic confirmation required",
                }
              : c.suggestedTriage ?? null;

            return {
              ...c,
              // Patient-safety invariant: never silently overwrite medic triage with AI vision output.
              suggestedTriage: nextSuggestedTriage,
              personProfile: nextProfile,
              photoThumb: payload.photoThumb ?? c.photoThumb ?? null,
              clinicalObservations: [...newObs, ...keptObs],
              idTraits: [...newTraits, ...keptTraits],
              lastUpdatedAt: ts,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "VISION_EXTRACT",
                  summary: nextProfile
                    ? `Drafted ${c.tagId}: ${nextProfile.summaryLine}`
                    : `Drafted ${newObs.length} visible finding(s) from ${payload.sourceLabel}`,
                  evidenceRef: `[${payload.sourceLabel} · UNVERIFIED_DRAFT]`,
                  reasoning: payload.suggestedTriage
                    ? `Suggested ${payload.suggestedTriage === "AMBER" ? "YELLOW" : payload.suggestedTriage} (${nextSuggestedTriage?.reason}). Medic confirmation required before triage changes.`
                    : payload.triageReason ||
                      "Drafted for rapid field review. Verified findings preserved.",
                  timestamp: ts,
                },
                ...c.traces,
              ],
            };
          },
          prev
        ),
        };
      });
    },
    [updateCaseById]
  );

  const logIdVaultAccess = useCallback(
    (actorRole: string, actorName: string, reason: string) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            idAuditLog: [
              { id: uid("aud"), actorRole, actorName, reason, timestamp: ts },
              ...c.idAuditLog,
            ],
          }),
          prev
        ),
      }));
    },
    [updateActiveCase]
  );

  const sendPreAlert = useCallback(
    (hospitalId?: string, simulateMadhurajRequest = false) => {
      const current = stateRef.current;
      const curCase =
        current.cases.find((c) => c.tagId === current.activeTagId) ?? current.cases[0];
      if (!curCase.triage) {
        toast.warning(
          "Select a triage priority (RED / YELLOW / GREEN / BLACK) before alerting the hospital."
        );
        return;
      }
      if (!canStartHospitalAlert(curCase)) {
        toast.info("A hospital request already exists. Open Hospitals to continue the handoff.");
        return;
      }
      if (current.offlineQueue.some((item) =>
        !item.synced && item.kind === "pre_alert" && item.tagId === curCase.tagId
      )) {
        toast.info("This pre-alert is already queued. Sync the outbox when online.");
        return;
      }

      const ts = nowIst();
      const targetId =
        hospitalId ||
        curCase.recommendedHospitalId ||
        pickBestHospital(current.hospitals, current.cases)?.id ||
        "";
      const hosp = current.hospitals.find((h) => h.id === targetId);
      const isOffline =
        current.simulateOffline || (typeof navigator !== "undefined" && !navigator.onLine);
      if (
        simulateMadhurajRequest &&
        (targetId !== "hosp-metro" ||
          curCase.status !== "CAPTURED" ||
          curCase.location.source !== "DEMO_LOCATION" ||
          isOffline)
      ) {
        toast.warning("Start the simulated Madhuraj request from a new demo case while online.");
        return;
      }
      if (
        !targetId ||
        !hosp ||
        hosp.status === "DECLINED" ||
        (!simulateMadhurajRequest && (hosp.icuFull || hosp.traumaBeds <= 0)) ||
        hosp.trafficStatus === "BLOCKED"
      ) {
        const reason = !hosp
          ? "no eligible open hospital found"
          : hosp.status === "DECLINED"
          ? `${hosp.shortName} declined intake`
          : hosp.trafficStatus === "BLOCKED"
          ? `${hosp.shortName} access corridor is blocked`
          : hosp.icuFull
          ? `${hosp.shortName} ICU is full`
          : `${hosp.shortName} has 0 trauma beds available`;
        toast.warning(`Cannot send pre-alert — ${reason}.`);
        return;
      }
      const eta = effectiveEta(hosp);

      if (isOffline) {
        setState((prev) => {
          const targetCase = prev.cases.find((c) => c.tagId === curCase.tagId);
          if (!targetCase || !canStartHospitalAlert(targetCase) ||
            prev.offlineQueue.some((item) =>
              !item.synced && item.kind === "pre_alert" && item.tagId === curCase.tagId
            )
          ) return prev;
          return {
            ...prev,
            offlineQueue: [
              {
                id: uid("q"),
                tagId: curCase.tagId,
                kind: "pre_alert",
                label: `[${curCase.tagId}] Alert v${curCase.alertVersion} -> ${hosp.shortName}`,
                createdAt: ts,
                payload: JSON.stringify({
                  targetId,
                  tagId: curCase.tagId,
                  alertVersion: curCase.alertVersion,
                }),
                synced: false,
              },
              ...prev.offlineQueue,
            ],
          };
        });
        toast.warning("Offline — alert queued locally (tap queued badge when online)");
        return;
      }

      setState((prev) => {
        const targetCase = prev.cases.find((c) => c.tagId === curCase.tagId);
        if (!targetCase?.triage || !canStartHospitalAlert(targetCase)) return prev;
        return {
          ...prev,
          hospitals: prev.hospitals.map((h) =>
            h.id === targetId && h.status !== "ACCEPTED" ? { ...h, status: "PENDING" } : h
          ),
          cases: updateCaseById(
            curCase.tagId,
            (c) => ({
              ...c,
              ...advanceHospitalRequest(c, "ALERT_SENT"),
              assignedHospitalId: targetId,
              lastUpdatedAt: ts,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "ALERT_V1",
                  summary: simulateMadhurajRequest
                    ? `Demo request staged at ${hosp.name}; awaiting simulated response`
                    : `Sent Pre-Alert v${c.alertVersion} to ${hosp.name}`,
                  evidenceRef: `[ETA ${eta}m · ${c.triage === "AMBER" ? "YELLOW" : c.triage}]`,
                  reasoning:
                    "Escalated for emergency medic review. Vision/voice inputs remain drafts until clinician confirmation.",
                  timestamp: ts,
                },
                ...c.traces,
              ],
            }),
            prev
          ),
        };
      });
      toast.info(
        simulateMadhurajRequest
          ? "Demo request staged at Madhuraj. Open Hospitals to simulate the decline."
          : `Alert v${curCase.alertVersion} sent to ${hosp.shortName} (${eta}m)`
      );
    },
    [updateCaseById]
  );

  const stageMadhurajDemoRequest = useCallback(() => {
    sendPreAlert("hosp-metro", true);
  }, [sendPreAlert]);

  const runAgentBackend = useCallback(
    async (
      goal: "score_and_route" | "reroute_after_decline" | "traffic_rescore" | "triage_escalation",
      hospitalsSnapshot: Hospital[],
      caseSnapshot: RescueCase
    ) => {
      // Sequence + abort guard so stale slower /api/agent responses NEVER overwrite newer state
      agentAbortRef.current?.abort();
      const ctrl = new AbortController();
      agentAbortRef.current = ctrl;
      const mySeq = ++agentSeqRef.current;

      try {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            goal,
            tagId: caseSnapshot.tagId,
            triage: caseSnapshot.triage,
            status: caseSnapshot.status,
            alertVersion: caseSnapshot.alertVersion,
            requiresFreshAck: caseSnapshot.requiresFreshAck,
            consciousness: caseSnapshot.consciousness,
            redFlags: caseSnapshot.clinicalObservations
              .filter((o) => o.severityFlag === "RED_FLAG")
              .map((o) => o.label),
            assignedHospitalId: caseSnapshot.assignedHospitalId,
            hospitals: hospitalsSnapshot.map((h) => ({
              id: h.id,
              name: h.name,
              shortName: h.shortName,
              traumaBeds: h.traumaBeds,
              icuFull: h.icuFull,
              etaMinutes: h.etaMinutes,
              status: h.status,
              declineReason: h.declineReason,
              trafficStatus: h.trafficStatus ?? "CLEAR",
              trafficDelayMin: h.trafficDelayMin ?? 0,
              corridorName: h.corridorName,
            })),
          }),
        });
        if (!res.ok || mySeq !== agentSeqRef.current) return;
        const data = (await res.json()) as {
          engine: string;
          recommendedHospital?: { id: string; shortName?: string } | null;
          reasoning: string;
          totalLatencyMs: number;
          trace?: { tool: string; executor: string; summary: string; latencyMs: number }[];
        };
        if (mySeq !== agentSeqRef.current) return;
        const ts = nowIst();
        const steps = (data.trace ?? []).map((t) => `${t.tool} (${t.latencyMs}ms)`).join(" → ");
        const cleanReasoning = String(data.reasoning ?? "")
          .replace(/[#*_`>|]+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, 420);
        setState((prev) => ({
          ...prev,
          cases: prev.cases.map((c) => {
            if (
              c.tagId !== caseSnapshot.tagId ||
              c.status !== caseSnapshot.status ||
              c.assignedHospitalId !== caseSnapshot.assignedHospitalId ||
              c.alertVersion !== caseSnapshot.alertVersion
            ) return c;
            const recId = data.recommendedHospital ? data.recommendedHospital.id : null;
            return {
              ...c,
              recommendedHospitalId: recId,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "HOSPITAL_SCORE",
                  summary: `Agent [${data.engine}]: ${steps || "rescored hospitals"}`,
                  evidenceRef: `[POST /api/agent · ${data.totalLatencyMs}ms]`,
                  reasoning: cleanReasoning,
                  requiresApproval: false,
                  timestamp: ts,
                },
                ...c.traces,
              ],
            };
          }),
        }));
      } catch {
        // Optimistic deterministic state already active
      }
    },
    []
  );

  const hospitalDecline = useCallback(
    (hospitalId: string, reason: string) => {
      const ts = nowIst();
      const prevSnap = stateRef.current;
      const curCase =
        prevSnap.cases.find((c) => c.tagId === prevSnap.activeTagId) ?? prevSnap.cases[0];
      const affectsActiveCase =
        curCase.status !== "ARRIVED_QR_VERIFIED" &&
        curCase.assignedHospitalId === hospitalId;
      const updatedHospitals = prevSnap.hospitals.map((h) =>
        h.id === hospitalId ? { ...h, status: "DECLINED" as const, declineReason: reason } : h
      );
      const nextBest = pickBestHospital(updatedHospitals, prevSnap.cases, hospitalId);

      setState((prev) => {
        const declinedHosp = prev.hospitals.find((h) => h.id === hospitalId);
        return {
          ...prev,
          hospitals: prev.hospitals.map((h) => {
            if (h.id === hospitalId) {
              const releaseBed = affectsActiveCase &&
                (curCase.reservedHospitalIds ?? []).includes(hospitalId);
              return {
                ...h,
                status: "DECLINED",
                declineReason: reason,
                traumaBeds: h.traumaBeds + (releaseBed ? 1 : 0),
              };
            }
            if (affectsActiveCase && nextBest && h.id === nextBest.id)
              return { ...h, status: "REROUTED" };
            return h;
          }),
          cases: affectsActiveCase
            ? updateActiveCase(
                (c) =>
                  c.status === "ARRIVED_QR_VERIFIED"
                    ? c
                    : {
                        ...c,
                        status: "HOSPITAL_DECLINED",
                        assignedHospitalId: null,
                        reservedHospitalIds: c.reservedHospitalIds?.filter((id) => id !== hospitalId),
                        recommendedHospitalId: nextBest?.id ?? null,
                        lastUpdatedAt: ts,
                        traces: [
                          {
                            id: uid("tr"),
                            stepType: "REROUTE",
                            summary: `${declinedHosp?.name ?? hospitalId} declined (${reason}). Recommending ${
                              nextBest?.name ?? "District Control manual dispatch"
                            }`,
                            evidenceRef: `[Hospital Status · ${ts}]`,
                            reasoning: nextBest
                              ? `Selected ${nextBest.name}: ${nextBest.traumaBeds} beds, ICU OPEN, ${effectiveEta(nextBest)}m ETA. Awaiting responder approval.`
                              : "No automated trauma capacity with open ICU remaining — escalate to District Control.",
                            requiresApproval: Boolean(nextBest),
                            approved: false,
                            timestamp: ts,
                          },
                          ...c.traces,
                        ],
                      },
                prev
              )
            : prev.cases.map((c) =>
                canStartHospitalAlert(c) && c.recommendedHospitalId === hospitalId
                  ? { ...c, recommendedHospitalId: nextBest?.id ?? null }
                  : c
              ),
        };
      });

      if (affectsActiveCase) {
        void runAgentBackend("reroute_after_decline", updatedHospitals, {
          ...curCase,
          status: "HOSPITAL_DECLINED",
          assignedHospitalId: null,
        });
        toast.error(
          nextBest
            ? `Hospital declined — approve reroute to ${nextBest.shortName}`
            : "All hospitals full/declined — escalate to District Control"
        );
      } else {
        const declinedName =
          prevSnap.hospitals.find((h) => h.id === hospitalId)?.shortName ?? hospitalId;
        toast.info(`${declinedName} marked declined (${reason}). Active case ${curCase.tagId} unaffected.`);
      }
    },
    [runAgentBackend, updateActiveCase]
  );

  const approveReroute = useCallback(() => {
    const current = stateRef.current;
    const curCase =
      current.cases.find((c) => c.tagId === current.activeTagId) ?? current.cases[0];
    if (dispatchStatus(curCase) !== "HOSPITAL_DECLINED") {
      toast.info("There is no pending reroute to approve for this patient.");
      return;
    }
    const targetId = curCase.recommendedHospitalId;
    const hosp = current.hospitals.find((h) => h.id === targetId);
    if (
      !targetId ||
      !hosp ||
      hosp.status === "DECLINED" ||
      hosp.icuFull ||
      hosp.traumaBeds <= 0 ||
      hosp.trafficStatus === "BLOCKED"
    ) {
      toast.warning("No eligible open hospital available — escalate to District Control.");
      return;
    }
    const ts = nowIst();

    setState((prev) => {
      const targetCase = prev.cases.find((c) => c.tagId === curCase.tagId);
      if (!targetCase || dispatchStatus(targetCase) !== "HOSPITAL_DECLINED") return prev;
      return {
        ...prev,
        hospitals: prev.hospitals.map((h) =>
          h.id === targetId && h.status !== "ACCEPTED" ? { ...h, status: "PENDING" } : h
        ),
        cases: updateCaseById(
          curCase.tagId,
          (c) => ({
            ...c,
            ...advanceHospitalRequest(c, "ALERT_SENT"),
            assignedHospitalId: targetId,
            lastUpdatedAt: ts,
            // Mark ALL pending reroute traces approved so banner never gets stuck
            traces: [
              {
                id: uid("tr"),
                stepType: "REROUTE",
                summary: `Reroute request sent to ${hosp.name} — awaiting explicit hospital acceptance`,
                evidenceRef: `[ALERT_SENT · ${ts}]`,
                timestamp: ts,
              },
              ...c.traces.map((t) =>
                t.requiresApproval && !t.approved ? { ...t, approved: true } : t
              ),
            ],
          }),
          prev
        ),
      };
    });
    toast.info(`Reroute request sent to ${hosp.shortName} — awaiting hospital acceptance`);
  }, [updateCaseById]);

  const cycleHospitalTraffic = useCallback(
    (hospitalId: string, nextStatus?: TrafficStatus) => {
      const ts = nowIst();
      const prevSnap = stateRef.current;
      const curCase =
        prevSnap.cases.find((c) => c.tagId === prevSnap.activeTagId) ?? prevSnap.cases[0];
      const target = prevSnap.hospitals.find((h) => h.id === hospitalId);
      if (!target) return;

      const currIdx = TRAFFIC_CYCLE.findIndex(
        (item) => item.status === (target.trafficStatus ?? "CLEAR")
      );
      const picked = nextStatus
        ? TRAFFIC_CYCLE.find((item) => item.status === nextStatus) ?? TRAFFIC_CYCLE[0]
        : TRAFFIC_CYCLE[(currIdx + 1) % TRAFFIC_CYCLE.length];

      const updatedHospitals = prevSnap.hospitals.map((h) =>
        h.id === hospitalId
          ? { ...h, trafficStatus: picked.status, trafficDelayMin: picked.delay }
          : h
      );
      const best = pickBestHospital(updatedHospitals, prevSnap.cases);
      const summary = `${target.shortName} (${target.corridorName ?? "route"}): ${picked.label}`;
      const reasoning = best
        ? `Rescored hospitals by traffic-adjusted ETA. Recommending ${best.shortName} (${effectiveEta(best)}m total, ${best.traumaBeds} beds).`
        : "No unblocked hospital with open beds available — manual dispatch review required.";

      setState((prev) => ({
        ...prev,
        hospitals: updatedHospitals,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            recommendedHospitalId: best?.id ?? null,
            lastUpdatedAt: ts,
            traces: [
              {
                id: uid("tr"),
                stepType: "HOSPITAL_SCORE",
                summary,
                evidenceRef: "[Traffic Corridor · Simulated]",
                reasoning,
                timestamp: ts,
              },
              ...c.traces,
            ],
          }),
          prev
        ),
      }));
      toast.info(`${target.shortName}: ${picked.label}`);
      void runAgentBackend("traffic_rescore", updatedHospitals, {
        ...curCase,
        recommendedHospitalId: best?.id ?? curCase.recommendedHospitalId,
      });
    },
    [runAgentBackend, updateActiveCase]
  );

  const hospitalAccept = useCallback((hospitalId: string) => {
    const current = stateRef.current;
    const curCase =
      current.cases.find((c) => c.tagId === current.activeTagId) ?? current.cases[0];
    if (!curCase.triage) {
      toast.warning("Set triage priority on Capture before accepting incoming trauma.");
      return;
    }
    if (curCase.status === "ARRIVED_QR_VERIFIED") {
      toast.warning(`ALREADY ARRIVED: ${curCase.tagId} is already QR-verified.`);
      return;
    }
    if (!isHospitalRequestPending(curCase, hospitalId)) {
      toast.info("Hospital acceptance requires a pending request addressed to this hospital.");
      return;
    }
    const hosp = current.hospitals.find((h) => h.id === hospitalId);
    if (!hosp) {
      toast.warning("Hospital not found.");
      return;
    }
    const alreadyReserved = (curCase.reservedHospitalIds ?? []).includes(hospitalId);
    if (
      !alreadyReserved &&
      (hosp.status === "DECLINED" ||
        hosp.icuFull ||
        hosp.traumaBeds <= 0 ||
        hosp.trafficStatus === "BLOCKED")
    ) {
      const reason =
        hosp.status === "DECLINED"
          ? "declined"
          : hosp.trafficStatus === "BLOCKED"
          ? "blocked corridor"
          : hosp.icuFull
          ? "ICU full"
          : "0 trauma beds remaining";
      toast.warning(`Cannot accept at ${hosp.shortName} (${reason}).`);
      return;
    }
    const ts = nowIst();
    setState((prev) => {
      const c = prev.cases.find((x) => x.tagId === curCase.tagId);
      const h = prev.hospitals.find((x) => x.id === hospitalId);
      if (!c || !h || !c.triage || !isHospitalRequestPending(c, hospitalId)) return prev;
      const isAlreadyReserved = (c.reservedHospitalIds ?? []).includes(hospitalId);
      if (
        !isAlreadyReserved &&
        (h.status === "DECLINED" ||
          h.icuFull ||
          h.traumaBeds <= 0 ||
          h.trafficStatus === "BLOCKED")
      ) {
        return prev;
      }
      const shouldDecrement = !isAlreadyReserved;
      return {
        ...prev,
        hospitals: prev.hospitals.map((hospItem) =>
          hospItem.id === hospitalId
            ? {
                ...hospItem,
                status: "ACCEPTED",
                traumaBeds: shouldDecrement
                  ? Math.max(0, hospItem.traumaBeds - 1)
                  : hospItem.traumaBeds,
              }
            : hospItem
        ),
        cases: prev.cases.map((caseItem) =>
          caseItem.tagId === c.tagId
            ? {
                ...caseItem,
                ...advanceHospitalRequest(caseItem, "ACCEPTED"),
                assignedHospitalId: hospitalId,
                reservedHospitalIds: shouldDecrement
                  ? [...(caseItem.reservedHospitalIds ?? []), hospitalId]
                  : caseItem.reservedHospitalIds ?? [],
                lastUpdatedAt: ts,
                traces: [
                  {
                    id: uid("tr"),
                    stepType: "HOSPITAL_SCORE",
                    summary: shouldDecrement
                      ? `${h.name} accepted incoming request for ${caseItem.tagId} (1 trauma bed reserved)`
                      : `${h.name} acceptance re-confirmed for ${caseItem.tagId} (bed already reserved)`,
                    evidenceRef: `[ER Desk · ${ts}]`,
                    timestamp: ts,
                  },
                  ...caseItem.traces,
                ],
              }
            : caseItem
        ),
      };
    });
    toast.success("Hospital accepted incoming patient");
  }, []);

  const triggerDeterioration = useCallback(
    (
      label: string,
      note: string,
      source: ClinicalObservation["source"] = "VOICE_RESPONDER",
      bodyZone: BodyZoneId = "head"
    ) => {
      if (stateRef.current.cases.some((c) =>
        c.tagId === stateRef.current.activeTagId && c.status === "ARRIVED_QR_VERIFIED"
      )) {
        toast.info("Arrival is already verified. Record new findings in the hospital case.");
        return;
      }
      const ts = nowIst();
      const isVerified =
        source === "MEDIC_CONFIRMED" ||
        source === "MANUAL_RESPONDER" ||
        source === "QR_VERIFIED";
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => {
            if (c.status === "ARRIVED_QR_VERIFIED") return c;
            const nextVersion = c.alertVersion + 1;
            const obs: ClinicalObservation = {
              id: uid("obs"),
              bodyZone,
              label,
              severityFlag: "RED_FLAG",
              notes: note,
              source,
              verified: isVerified,
              ...(isVerified ? { verifiedBy: "Responder-1" } : {}),
              timestamp: ts,
              alertVersion: nextVersion,
            };
            return {
              ...c,
              priorStatus:
                c.status !== "DETERIORATION_UPDATE" ? c.status : c.priorStatus ?? null,
              status: "DETERIORATION_UPDATE",
              alertVersion: nextVersion,
              requiresFreshAck: true,
              lastUpdatedAt: ts,
              clinicalObservations: [obs, ...c.clinicalObservations],
              traces: [
                {
                  id: uid("tr"),
                  stepType: "ALERT_V2",
                  summary: `Escalated to Alert v${nextVersion}: ${label}`,
                  evidenceRef: `[${source} · ${bodyZone} · ${ts}]`,
                  reasoning:
                    "Critical danger sign reported mid-transport. Hospital must issue fresh acknowledgement.",
                  timestamp: ts,
                },
                ...c.traces,
              ],
            };
          },
          prev
        ),
      }));
      toast.error(`Alert escalated: ${label} — fresh hospital ack required`);
    },
    [updateActiveCase]
  );

  const undoLastDeterioration = useCallback(() => {
    const current = stateRef.current;
    const curCase =
      current.cases.find((c) => c.tagId === current.activeTagId) ?? current.cases[0];
    if (curCase.status === "ARRIVED_QR_VERIFIED") return;
    if (curCase.alertVersion <= 1 && !curCase.requiresFreshAck) {
      toast.info("No active escalation update to undo.");
      return;
    }

    const ts = nowIst();
    setState((prev) => ({
      ...prev,
      cases: updateActiveCase(
        (c) => {
          const prevVersion = c.alertVersion;
          const nextVersion = Math.max(1, c.alertVersion - 1);
          const idxToRemove = c.clinicalObservations.findIndex(
            (o) =>
              o.source === "VOICE_RESPONDER" &&
              o.severityFlag === "RED_FLAG" &&
              !o.verified
          );
          const removedObs =
            idxToRemove >= 0 ? c.clinicalObservations[idxToRemove] : null;
          const nextObs =
            idxToRemove >= 0
              ? c.clinicalObservations.filter((_, i) => i !== idxToRemove)
              : c.clinicalObservations;
          const nextStatus =
            c.status === "DETERIORATION_UPDATE"
              ? c.priorStatus ?? (c.assignedHospitalId ? "ALERT_SENT" : "CAPTURED")
              : c.status;

          return {
            ...c,
            status: nextStatus,
            priorStatus: null,
            alertVersion: nextVersion,
            requiresFreshAck: false,
            lastUpdatedAt: ts,
            clinicalObservations: nextObs,
            traces: [
              {
                id: uid("tr"),
                stepType: "VOICE_RETRACTED",
                summary: removedObs
                  ? `Retracted voice alert "${removedObs.label}" (Alert v${prevVersion} → v${nextVersion})`
                  : `Reverted escalation Alert v${prevVersion} → v${nextVersion}`,
                evidenceRef: `[VOICE_RETRACTED · ${ts}]`,
                reasoning:
                  "Responder retracted the most recent mid-transport escalation; fresh ack cleared.",
                timestamp: ts,
              },
              ...c.traces,
            ],
          };
        },
        prev
      ),
    }));
    toast.info("Last deterioration escalation retracted");
  }, [updateActiveCase]);

  const hospitalAcknowledgeUpdate = useCallback(
    (actor = "ER Desk") => {
      const current = stateRef.current;
      const caseToAcknowledge = current.cases.find((c) => c.tagId === current.activeTagId);
      if (!caseToAcknowledge || !canAcknowledgeHospitalUpdate(caseToAcknowledge)) {
        toast.info("The assigned hospital must accept this case before acknowledging the update.");
        return;
      }
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateCaseById(
          caseToAcknowledge.tagId,
          (c) => {
            if (!canAcknowledgeHospitalUpdate(c)) return c;
            return {
              ...c,
              status: "RE_ACKNOWLEDGED",
              priorStatus: null,
              requiresFreshAck: false,
              lastUpdatedAt: ts,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "ALERT_V2",
                  summary: `${actor} re-acknowledged Alert v${c.alertVersion}`,
                  evidenceRef: `[ER Desk · ${ts}]`,
                  timestamp: ts,
                },
                ...c.traces,
              ],
            };
          },
          prev
        ),
      }));
      toast.success("Fresh acknowledgement recorded");
    },
    [updateCaseById]
  );

  const scanQrArrival = useCallback(
    async (rawInput: string, confirmedBy: string): Promise<{ ok: boolean; message: string }> => {
      const current = stateRef.current;
      const curCase =
        current.cases.find((c) => c.tagId === current.activeTagId) ?? current.cases[0];
      const cleaned = extractQrTagId(rawInput);
      const expected = curCase.tagId.toUpperCase();
      const ts = nowIst();

      if (cleaned !== expected) {
        const msg = `TAG MISMATCH: Scanned ${cleaned || "EMPTY"}, expected ${expected}. Arrival NOT recorded.`;
        setState((prev) => ({
          ...prev,
          cases: updateActiveCase(
            (c) => ({
              ...c,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "QR_CHECK",
                  summary: `BLOCKED wrong QR scan: ${cleaned || "EMPTY"} ≠ ${expected}`,
                  evidenceRef: "[QR Scanner · SAFETY GUARD]",
                  timestamp: ts,
                },
                ...c.traces,
              ],
            }),
            prev
          ),
        }));
        toast.error(msg);
        return { ok: false, message: msg };
      }

      if (curCase.status === "ARRIVED_QR_VERIFIED") {
        const msg = `ALREADY ARRIVED: ${expected} was already verified at ${curCase.arrivedHospital ?? "hospital"}${curCase.arrivedAt ? ` (${curCase.arrivedAt})` : ""}.`;
        toast.warning(msg);
        return { ok: false, message: msg };
      }

      const currentlyOnline =
        browserOnline &&
        !current.simulateOffline &&
        (typeof navigator === "undefined" || navigator.onLine);
      if (!currentlyOnline) {
        const msg = `OFFLINE: Cannot verify QR arrival for ${expected} while offline. Reconnect before confirming arrival.`;
        toast.warning(msg);
        return { ok: false, message: msg };
      }

      if (!curCase.assignedHospitalId) {
        const msg = "NO ASSIGNED HOSPITAL: Accept or approve reroute before recording arrival.";
        toast.warning(msg);
        return { ok: false, message: msg };
      }

      if (curCase.requiresFreshAck) {
        const msg = `ACK PENDING: Acknowledge Alert v${curCase.alertVersion} update before finalizing arrival.`;
        toast.warning(msg);
        return { ok: false, message: msg };
      }

      if (curCase.status !== "ACCEPTED" && curCase.status !== "RE_ACKNOWLEDGED") {
        const msg =
          "ACCEPTANCE REQUIRED: Assigned hospital must accept the request before confirming QR arrival.";
        toast.warning(msg);
        return { ok: false, message: msg };
      }

      const hosp = current.hospitals.find((h) => h.id === curCase.assignedHospitalId);
      const hospName = hosp?.name ?? "Assigned Hospital";
      const scanGeneration = demoGenerationRef.current;
      const canApplyReceipt = (c: RescueCase) =>
        demoGenerationRef.current === scanGeneration &&
        c.assignedHospitalId === curCase.assignedHospitalId &&
        c.alertVersion === curCase.alertVersion &&
        !c.requiresFreshAck &&
        (c.status === "ACCEPTED" || c.status === "RE_ACKNOWLEDGED");

      // Authoritative server verification required before marking arrival verified
      let serverData: {
        ok?: boolean;
        message?: string;
        error?: string;
        evidenceRef?: string;
        timestamp?: string;
      } = {};
      try {
        const res = await fetch("/api/agent/verify-qr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawQr: rawInput,
            expectedTagId: expected,
            assignedHospitalId: curCase.assignedHospitalId,
            assignedHospitalName: hospName,
            requiresFreshAck: curCase.requiresFreshAck,
            alertVersion: curCase.alertVersion,
            confirmedBy,
          }),
          signal: AbortSignal.timeout(8_000),
        });
        serverData = (await res.json().catch(() => ({}))) as typeof serverData;
        if (!res.ok || serverData.ok !== true || !serverData.timestamp) {
          const errMsg = res.ok && serverData.ok === true
            ? "The server receipt did not include a verification timestamp. Scan the wristband again."
            : serverData.message || serverData.error ||
              `Server rejected QR verification (HTTP ${res.status}). Arrival was not recorded.`;
          setState((prev) => ({
            ...prev,
            cases: updateCaseById(
              expected,
              (c) => ({
                ...c,
                traces: [
                  {
                    id: uid("tr"),
                    stepType: "QR_CHECK",
                    summary: `BLOCKED QR verification by server: ${errMsg}`,
                    evidenceRef: `[QR_SERVER_ERROR · HTTP ${res.status}]`,
                    timestamp: ts,
                  },
                  ...c.traces,
                ],
              }),
              prev
            ),
          }));
          toast.error(errMsg);
          return { ok: false, message: errMsg };
        }
      } catch {
        const errMsg = `SERVER UNREACHABLE: Could not verify ${expected} with /api/agent/verify-qr. Arrival NOT recorded.`;
        setState((prev) => ({
          ...prev,
          cases: updateCaseById(
            expected,
            (c) => ({
              ...c,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "QR_CHECK",
                  summary: `BLOCKED QR verification: server unreachable for ${expected}`,
                  evidenceRef: "[QR_SERVER_UNREACHABLE]",
                  timestamp: ts,
                },
                ...c.traces,
              ],
            }),
            prev
          ),
        }));
        toast.error(errMsg);
        return { ok: false, message: errMsg };
      }

      const latestCase = stateRef.current.cases.find((c) => c.tagId === expected);
      if (!latestCase || !canApplyReceipt(latestCase)) {
        const message = "The case changed during verification. Review the latest alert and scan again.";
        toast.warning(message);
        return { ok: false, message };
      }
      const arrivedAt = serverData.timestamp;
      const msg = serverData.message || `VERIFIED: ${expected} received at ${hospName} (${arrivedAt}).`;
      setState((prev) => ({
        ...prev,
        cases: updateCaseById(
          expected,
          (c) => {
            if (!canApplyReceipt(c)) return c;
            return {
              ...c,
              status: "ARRIVED_QR_VERIFIED",
              arrivedAt,
              arrivedHospital: hospName,
              arrivedConfirmedBy: confirmedBy,
              lastUpdatedAt: arrivedAt,
              traces: [
                {
                  id: uid("tr"),
                  stepType: "QR_CHECK",
                  summary: `Physical QR handoff confirmed: ${expected} at ${hospName}`,
                  evidenceRef:
                    serverData.evidenceRef || `[QR_VERIFIED · ${arrivedAt} · ${confirmedBy}]`,
                  timestamp: arrivedAt,
                },
                ...c.traces,
              ],
            };
          },
          prev
        ),
      }));
      toast.success(msg);
      return { ok: true, message: msg };
    },
    [browserOnline, updateActiveCase, updateCaseById]
  );

  const addTrace = useCallback(
    (trace: Omit<AgentTrace, "id" | "timestamp">) => {
      const ts = nowIst();
      setState((prev) => ({
        ...prev,
        cases: updateActiveCase(
          (c) => ({
            ...c,
            traces: [{ ...trace, id: uid("tr"), timestamp: ts }, ...c.traces],
          }),
          prev
        ),
      }));
    },
    [updateActiveCase]
  );

  const submitFamilyInquiry = useCallback(
    (input: {
      reporterName: string;
      contact: string;
      query: string;
      language: "hi-IN" | "en-IN";
      matchedTagId?: string | null;
    }) => {
      const num = 101 + stateRef.current.familyInquiries.length;
      const inq: FamilyInquiry = {
        id: `INQ-${num}`,
        reporterName: input.reporterName.trim() || "Family member",
        contact: input.contact.trim(),
        query: input.query.trim(),
        language: input.language,
        matchedTagId: input.matchedTagId ?? null,
        status: "OPEN",
        createdAt: nowIst(),
      };
      setState((prev) => ({
        ...prev,
        familyInquiries: [inq, ...prev.familyInquiries],
      }));
      toast.success(`Inquiry ${inq.id} logged for Help Desk / Police Liaison review`);
      return inq;
    },
    []
  );

  const answerStatusQuestion = useCallback((_question: string) => {
    const current = stateRef.current;
    const c = current.cases.find((x) => x.tagId === current.activeTagId) ?? current.cases[0];
    const hosp = current.hospitals.find((h) => h.id === c.assignedHospitalId);
    const eta = hosp ? effectiveEta(hosp) : 6;
    if (c.status === "ARRIVED_QR_VERIFIED") {
      return {
        answerHi: `हाँ। ${c.arrivedHospital ?? "अस्पताल"} ने ${c.arrivedAt} बजे क्यूआर टैग ${c.tagId} से पहुँचने की पुष्टि की।`,
        answerEn: `Yes. ${c.arrivedHospital ?? "Hospital"} confirmed physical arrival of ${c.tagId} via QR scan at ${c.arrivedAt}.`,
        evidence: `[QR_VERIFIED · ${c.arrivedAt} · ${c.arrivedConfirmedBy ?? "ER Desk"}]`,
      };
    }
    if (c.status === "DETERIORATION_UPDATE") {
      return {
        answerHi: `अभी नहीं। ${hosp?.name ?? "अस्पताल"} को अपडेटेड अलर्ट v${c.alertVersion} भेजा गया है। नई पुष्टि और क्यूआर स्कैन बाकी है।`,
        answerEn: `Not yet. Updated alert v${c.alertVersion} sent to ${hosp?.name ?? "hospital"}. Fresh acknowledgement and QR arrival scan are still pending.`,
        evidence: `[ALERT_V${c.alertVersion} · REQUIRES_FRESH_ACK]`,
      };
    }
    if (c.status === "ACCEPTED" || c.status === "RE_ACKNOWLEDGED") {
      return {
        answerHi: `${hosp?.name ?? "अस्पताल"} ने अनुरोध स्वीकार किया है। पहुँचने की क्यूआर पुष्टि अभी बाकी है (अनुमानित ${eta} मिनट)।`,
        answerEn: `${hosp?.name ?? "Hospital"} has accepted (${eta} min ETA). Physical QR arrival confirmation is still pending.`,
        evidence: `[STATUS: ${c.status} · NOT_QR_VERIFIED]`,
      };
    }
    if (c.status === "HOSPITAL_DECLINED") {
      const rec = current.hospitals.find((h) => h.id === c.recommendedHospitalId);
      return {
        answerHi: `निकटतम अस्पताल ने मना किया है। ${rec?.name ?? "वैकल्पिक अस्पताल"} के लिए आपकी मंज़ूरी बाकी है।`,
        answerEn: `Closest hospital declined. Reroute to ${rec?.name ?? "backup hospital"} is awaiting approval.`,
        evidence: `[HOSPITAL_DECLINED · REROUTE_PENDING]`,
      };
    }
    return {
      answerHi: `टैग ${c.tagId} अभी घटनास्थल पर दर्ज है। अस्पताल की पुष्टि अभी नहीं हुई है।`,
      answerEn: `Case ${c.tagId} is at scene. Hospital confirmation is still pending.`,
      evidence: `[STATUS: ${c.status} · ${c.location.source}]`,
    };
  }, []);

  const resetDemo = useCallback(() => {
    agentAbortRef.current?.abort();
    agentSeqRef.current += 1;
    demoGenerationRef.current += 1;
    setDemoGeneration(demoGenerationRef.current);
    const fresh: PersistedState = {
      cases: makeInitialCases(nowIst()),
      activeTagId: "SJ-042",
      hospitals: INITIAL_HOSPITALS,
      familyInquiries: [],
      offlineQueue: [],
      simulateOffline: false,
      darkMode: stateRef.current.darkMode,
    };
    setState(fresh);
    toast.success("Demo reset to central Kanpur (SJ-042, SJ-019, SJ-043)");
  }, []);

  return (
    <SanjayContext.Provider
      value={{
        ...state,
        activeCase,
        demoGeneration,
        isOnline,
        setDarkMode,
        setSimulateOffline,
        flushOfflineQueue,
        selectCase,
        createNewCase,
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
        sendPreAlert,
        stageMadhurajDemoRequest,
        hospitalDecline,
        cycleHospitalTraffic,
        approveReroute,
        hospitalAccept,
        triggerDeterioration,
        undoLastDeterioration,
        hospitalAcknowledgeUpdate,
        scanQrArrival,
        addTrace,
        submitFamilyInquiry,
        answerStatusQuestion,
        resetDemo,
      }}
    >
      {children}
    </SanjayContext.Provider>
  );
}

export function useSanjay() {
  const ctx = useContext(SanjayContext);
  if (!ctx) throw new Error("useSanjay must be used inside SanjayProvider");
  return ctx;
}
