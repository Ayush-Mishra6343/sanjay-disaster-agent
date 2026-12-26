export type TriageLevel = "RED" | "AMBER" | "GREEN" | "BLACK" | null;

export type ProvenanceSource =
  | "AI_VISION"
  | "VOICE_RESPONDER"
  | "MEDIC_CONFIRMED"
  | "MANUAL_RESPONDER"
  | "QR_VERIFIED";

export type CaseStatus =
  | "CAPTURED"
  | "HOSPITAL_QUERYING"
  | "HOSPITAL_DECLINED"
  | "ALERT_SENT"
  | "ACCEPTED"
  | "DETERIORATION_UPDATE"
  | "RE_ACKNOWLEDGED"
  | "ARRIVED_QR_VERIFIED";

export type GpsSource = "AUTO_GPS" | "MANUAL_PIN" | "VOICE_LANDMARK" | "DEMO_LOCATION";

export type BodyZoneId =
  | "head"
  | "neck"
  | "chest"
  | "abdomen"
  | "pelvis"
  | "left-shoulder"
  | "right-shoulder"
  | "left-forearm"
  | "right-forearm"
  | "left-hand"
  | "right-hand"
  | "left-thigh"
  | "right-thigh"
  | "left-shin"
  | "right-shin"
  | "upper-back"
  | "lower-back";

export interface BodyZoneMeta {
  id: BodyZoneId;
  label: string;
  side: "front" | "back";
}

export const BODY_ZONES: BodyZoneMeta[] = [
  { id: "head", label: "Head / Forehead", side: "front" },
  { id: "neck", label: "Neck", side: "front" },
  { id: "chest", label: "Chest / Torso", side: "front" },
  { id: "abdomen", label: "Abdomen", side: "front" },
  { id: "pelvis", label: "Pelvis / Hip", side: "front" },
  { id: "left-shoulder", label: "Left Shoulder", side: "front" },
  { id: "right-shoulder", label: "Right Shoulder", side: "front" },
  { id: "left-forearm", label: "Left Forearm", side: "front" },
  { id: "right-forearm", label: "Right Forearm", side: "front" },
  { id: "left-hand", label: "Left Hand / Wrist", side: "front" },
  { id: "right-hand", label: "Right Hand / Wrist", side: "front" },
  { id: "left-thigh", label: "Left Thigh", side: "front" },
  { id: "right-thigh", label: "Right Thigh", side: "front" },
  { id: "left-shin", label: "Left Lower Leg", side: "front" },
  { id: "right-shin", label: "Right Lower Leg", side: "front" },
  { id: "upper-back", label: "Upper Back / Scapula", side: "back" },
  { id: "lower-back", label: "Lower Back / Lumbar", side: "back" },
];

export interface ClinicalObservation {
  id: string;
  bodyZone: BodyZoneId;
  label: string;
  severityFlag: "RED_FLAG" | "CAUTION" | "INFO";
  notes: string;
  source: ProvenanceSource;
  verified: boolean;
  verifiedBy?: string;
  timestamp: string;
  alertVersion: number;
  /** Optional normalized Vision bounding box [ymin, xmin, ymax, xmax] in 0..1000 space */
  box?: [number, number, number, number];
}

export interface IdTrait {
  id: string;
  category: "tattoo" | "scar" | "birthmark" | "watch" | "jewelry" | "clothing" | "appearance";
  bodyZone: BodyZoneId;
  description: string;
  color: string;
  conditionNote?: string;
  source: ProvenanceSource;
  verified: boolean;
  timestamp: string;
}

export interface PersonProfile {
  summaryLine: string;
  complexion?: string;
  hair?: string;
  clothing?: string;
  durableMarks?: string;
  apparentBuild?: string;
  source: ProvenanceSource;
  updatedAt: string;
}

export interface IdAccessAudit {
  id: string;
  actorRole: string;
  actorName: string;
  reason: string;
  timestamp: string;
}

export type TrafficStatus = "CLEAR" | "MODERATE" | "HEAVY" | "BLOCKED";

export interface Hospital {
  id: string;
  name: string;
  shortName: string;
  lat: number;
  lng: number;
  traumaBeds: number;
  icuFull: boolean;
  etaMinutes: number;
  status: "AVAILABLE" | "DECLINED" | "ACCEPTED" | "REROUTED" | "PENDING";
  declineReason?: string;
  trafficStatus?: TrafficStatus;
  trafficDelayMin?: number;
  corridorName?: string;
}

export interface AgentTrace {
  id: string;
  stepType:
    | "VISION_EXTRACT"
    | "VOICE_PARSE"
    | "GPS_LOCK"
    | "HOSPITAL_SCORE"
    | "REROUTE"
    | "ALERT_V1"
    | "ALERT_V2"
    | "VOICE_RETRACTED"
    | "QR_CHECK"
    | "ID_VAULT";
  summary: string;
  evidenceRef: string;
  reasoning?: string;
  timestamp: string;
  requiresApproval?: boolean;
  approved?: boolean;
}

export interface LocationState {
  lat: number;
  lng: number;
  accuracyM: number;
  source: GpsSource;
  landmark: string;
  updatedAt: string;
}

export interface OfflineQueueItem {
  id: string;
  tagId?: string;
  label: string;
  kind?: "observation" | "pre_alert";
  createdAt: string;
  payload: string;
  synced?: boolean;
}

export interface FamilyInquiry {
  id: string;
  reporterName: string;
  contact: string;
  query: string;
  language: "hi-IN" | "en-IN";
  matchedTagId?: string | null;
  status: "OPEN" | "VERIFIED_BY_LIAISON";
  createdAt: string;
}

export interface RescueCase {
  tagId: string;
  triage: TriageLevel;
  suggestedTriage?: { level: Exclude<TriageLevel, null>; reason: string } | null;
  ageGroup?: "adult" | "child";
  respirations?: "Normal" | "Fast (>30)" | "Absent";
  perfusion?: "Strong" | "Weak / Delayed";
  status: CaseStatus;
  priorStatus?: CaseStatus | null;
  alertVersion: number;
  requiresFreshAck: boolean;
  consciousness: "Alert" | "Verbal" | "Pain" | "Unresponsive" | "Brief LOC" | "Unknown";
  assignedHospitalId: string | null;
  recommendedHospitalId: string | null;
  reservedHospitalIds?: string[];
  location: LocationState;
  personProfile?: PersonProfile | null;
  photoThumb?: string | null;
  /** Coarse non-PII descriptor tokens safe for cross-device Family lead matching (never photos/landmarks/names) */
  publicMatchTokens?: string[];
  clinicalObservations: ClinicalObservation[];
  idTraits: IdTrait[];
  idAuditLog: IdAccessAudit[];
  traces: AgentTrace[];
  arrivedAt?: string;
  arrivedHospital?: string;
  arrivedConfirmedBy?: string;
  lastUpdatedAt: string;
}

export const SARVAM_KEYTERMS = [
  "SJ-042",
  "SJ-019",
  "Madhuraj Hospital",
  "LLR Hospital",
  "Hallett Hospital",
  "Regency Hospital",
  "Mariampur Hospital",
  "Fortune Hospital",
  "GSVM Medical College",
  "head injury",
  "forehead wound",
  "unconscious",
  "vomiting",
  "bleeding",
  "forearm",
  "tattoo",
  "watch",
  "blue shirt",
  "muddy",
  "Moti Jheel",
  "Swaroop Nagar",
  "Rawatpur",
  "Kakadeo",
  "Sarvodaya Nagar",
  "START red",
  "hospital",
  "पुष्टि",
  "अस्पताल",
  "बेहोश",
  "उल्टी",
  "चोट",
  "टैटू",
  "घड़ी",
  "सिर",
  "पहुँच गए",
];
