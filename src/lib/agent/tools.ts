/**
 * SANJAY Typed Agent Tool Registry (6 executable tools + Gemini declarations).
 * Single source of truth: tool schema, execution logic, and evidence format live together.
 */

import { extractQrTagId } from "../qr-payload";
import {
  extractActiveRedFlags,
  enforceNonDiagnosticLanguage,
  sanitizeUserText,
} from "../security/safety-guards";
import type {
  AgentRequest,
  HospitalInput,
  IdTraitInput,
  VerifyQrRequest,
} from "./schemas";

export interface RankedHospital extends HospitalInput {
  effectiveEta: number;
  score: number;
  eligible: boolean;
  disqualifyReasons: string[];
}

export interface RedFlagAssessment {
  flags: string[];
  urgencyLevel: "IMMEDIATE" | "DELAYED" | "MINOR";
  requiresFreshErAck: boolean;
  safetyNote: string;
}

export interface ReroutePlan {
  recommendedHospital: RankedHospital | null;
  bypassed: { id: string; name: string; reasons: string[] }[];
  reasoning: string;
  requiresResponderApproval: true;
}

export interface QrVerificationResult {
  ok: boolean;
  code:
    | "QR_VERIFIED"
    | "TAG_MISMATCH"
    | "NO_ASSIGNED_HOSPITAL"
    | "ACK_PENDING"
    | "EMPTY_QR";
  scannedTagId: string;
  expectedTagId: string;
  message: string;
  evidenceRef: string;
  timestamp: string;
}

export interface StatusEvidenceResult {
  answerHi: string;
  answerEn: string;
  evidenceRef: string;
  verifiedArrival: boolean;
}

export interface ReunificationMatchResult {
  tagId: string;
  score: number;
  confidenceLabel: "Possible lead — human review required" | "Weak clue only";
  matchedTraits: {
    id: string;
    category: IdTraitInput["category"];
    bodyZone: string;
    description: string;
    durable: boolean;
    reason: string;
  }[];
  warning: string;
  auditRef: string;
}

export interface ToolTraceEntry {
  stepIndex: number;
  tool: string;
  executor: "gemini_tool_call" | "deterministic_tool";
  summary: string;
  evidenceRef: string;
  latencyMs: number;
  output: unknown;
}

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

/** Tool 1: CDC-aligned red-flag assessment with bilingual negation safety. */
export function runAssessRedFlags(input: {
  redFlags: string[];
  consciousness: string;
  utterance?: string;
}): RedFlagAssessment {
  const texts = [
    ...input.redFlags,
    input.consciousness && input.consciousness !== "Unknown" ? input.consciousness : "",
    input.utterance ? sanitizeUserText(input.utterance, 400) : "",
  ].filter(Boolean);

  const { flags, requiresFreshErAck } = extractActiveRedFlags(texts);
  const urgencyLevel: RedFlagAssessment["urgencyLevel"] =
    requiresFreshErAck || flags.some((f) => f.includes("Head trauma") || f.includes("bleeding"))
      ? "IMMEDIATE"
      : flags.length > 0
      ? "DELAYED"
      : "MINOR";

  return {
    flags,
    urgencyLevel,
    requiresFreshErAck,
    safetyNote:
      "Danger-sign screen only. Internal injury severity requires trained clinician assessment.",
  };
}

/** Tool 2: Multi-factor hospital scorer combining beds, ICU, declines & traffic-adjusted ETA. */
export function runScoreHospitalsTraffic(hospitals: HospitalInput[]): RankedHospital[] {
  return hospitals
    .map((h) => {
      const delay = h.trafficStatus === "BLOCKED" ? 999 : h.trafficDelayMin ?? 0;
      const effectiveEta = h.etaMinutes + delay;
      const disqualifyReasons: string[] = [];

      if (h.status === "DECLINED") {
        disqualifyReasons.push(h.declineReason || "Hospital declined request");
      }
      if (h.icuFull) disqualifyReasons.push("ICU full");
      if (h.traumaBeds <= 0) disqualifyReasons.push("No trauma beds available");
      if (h.trafficStatus === "BLOCKED") {
        disqualifyReasons.push(`Corridor flooded / blocked (${h.corridorName || "main route"})`);
      }

      const eligible = disqualifyReasons.length === 0;
      let score = 120 - effectiveEta * 3.5;

      if (h.traumaBeds > 0) score += 28 + Math.min(h.traumaBeds, 10) * 3;
      else score -= 65;

      if (h.icuFull) score -= 55;
      if (h.status === "DECLINED") score -= 200;
      if (h.trafficStatus === "MODERATE") score -= 8;
      if (h.trafficStatus === "HEAVY") score -= 24;
      if (h.trafficStatus === "BLOCKED") score -= 250;

      return {
        ...h,
        effectiveEta,
        score: Math.round(score * 10) / 10,
        eligible,
        disqualifyReasons,
      };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return b.score - a.score;
    });
}

/** Tool 3: Build human-approved reroute recommendation with clear explanation of bypassed sites. */
export function runPlanReroute(
  ranked: RankedHospital[],
  redFlags: string[]
): ReroutePlan {
  const best = ranked.find((h) => h.eligible) ?? null;
  const bypassed = ranked
    .filter((h) => h.disqualifyReasons.length > 0 || (best && h.id !== best.id && (h.trafficDelayMin ?? 0) >= 8))
    .map((h) => ({
      id: h.id,
      name: h.name,
      reasons:
        h.disqualifyReasons.length > 0
          ? h.disqualifyReasons
          : [`Heavy traffic delay (+${h.trafficDelayMin ?? 0}m, ${h.effectiveEta}m total)`],
    }));

  const bypassText = bypassed
    .slice(0, 2)
    .map((b) => `${b.name} (${b.reasons.join(", ")})`)
    .join("; ");

  const rawReasoning = best
    ? `Recommended ${best.name}: ${best.traumaBeds} trauma beds open, ICU available, ${best.effectiveEta}m traffic-adjusted ETA (${(best.trafficStatus ?? "CLEAR").toLowerCase()} corridor).${
        bypassText ? ` Bypassed: ${bypassText}.` : ""
      }${redFlags.length ? ` Active red flags: ${redFlags.join(", ")}.` : ""} Responder approval required.`
    : "No eligible open trauma hospital found on unblocked corridors. Escalate immediately to District Control.";

  return {
    recommendedHospital: best,
    bypassed,
    reasoning: enforceNonDiagnosticLanguage(rawReasoning).text,
    requiresResponderApproval: true,
  };
}

/** Tool 4: Strict physical QR handoff gate (blocks mismatch, unassigned hospital, or unacked v2). */
export function runVerifyQrHandoff(req: VerifyQrRequest): QrVerificationResult {
  const ts = nowIst();
  const scannedTagId = extractQrTagId(req.rawQr);
  const expectedTagId = req.expectedTagId.trim().toUpperCase();

  if (!scannedTagId) {
    return {
      ok: false,
      code: "EMPTY_QR",
      scannedTagId: "",
      expectedTagId,
      message: "QR payload is empty. Scan the physical wrist tag again.",
      evidenceRef: `[QR_BLOCKED · EMPTY · ${ts}]`,
      timestamp: ts,
    };
  }

  if (scannedTagId !== expectedTagId) {
    return {
      ok: false,
      code: "TAG_MISMATCH",
      scannedTagId,
      expectedTagId,
      message: `TAG MISMATCH: Scanned ${scannedTagId}, expected ${expectedTagId}. Arrival NOT recorded.`,
      evidenceRef: `[QR_MISMATCH · ${scannedTagId}≠${expectedTagId} · ${ts}]`,
      timestamp: ts,
    };
  }

  if (!req.assignedHospitalId) {
    return {
      ok: false,
      code: "NO_ASSIGNED_HOSPITAL",
      scannedTagId,
      expectedTagId,
      message: "NO ASSIGNED HOSPITAL: Accept or approve hospital reroute before recording arrival.",
      evidenceRef: `[QR_BLOCKED · UNASSIGNED · ${ts}]`,
      timestamp: ts,
    };
  }

  if (req.requiresFreshAck) {
    return {
      ok: false,
      code: "ACK_PENDING",
      scannedTagId,
      expectedTagId,
      message: `ACK PENDING: Acknowledge Alert v${req.alertVersion} update before finalizing handoff.`,
      evidenceRef: `[QR_BLOCKED · ACK_V${req.alertVersion}_PENDING · ${ts}]`,
      timestamp: ts,
    };
  }

  const hospName = req.assignedHospitalName || req.assignedHospitalId;
  return {
    ok: true,
    code: "QR_VERIFIED",
    scannedTagId,
    expectedTagId,
    message: `VERIFIED: ${expectedTagId} received at ${hospName} (${ts}).`,
    evidenceRef: `[QR_VERIFIED · ${expectedTagId} · ${ts} · ${sanitizeUserText(req.confirmedBy, 60)}]`,
    timestamp: ts,
  };
}

/** Tool 5: WireVoice evidence-anchored bilingual status builder (never hallucinates arrival). */
export function runCheckStatusEvidence(req: AgentRequest): StatusEvidenceResult {
  const assigned = req.hospitals.find((h) => h.id === req.assignedHospitalId);
  const effEta = assigned ? assigned.etaMinutes + (assigned.trafficDelayMin ?? 0) : null;

  if (req.status === "ARRIVED_QR_VERIFIED") {
    return {
      answerHi: `हाँ। ${req.arrivedHospital ?? "अस्पताल"} ने ${req.arrivedAt ?? "अभी"} बजे क्यूआर टैग ${req.tagId} से पहुँचने की पुष्टि की।`,
      answerEn: `Yes. ${req.arrivedHospital ?? "Hospital"} confirmed physical arrival of ${req.tagId} via QR scan at ${req.arrivedAt ?? "now"}.`,
      evidenceRef: `[QR_VERIFIED · ${req.arrivedAt ?? "verified"} · ${req.arrivedConfirmedBy ?? "ER Desk"}]`,
      verifiedArrival: true,
    };
  }

  if (req.status === "DETERIORATION_UPDATE" || req.requiresFreshAck) {
    return {
      answerHi: `अभी नहीं। ${assigned?.name ?? "अस्पताल"} को अपडेटेड अलर्ट v${req.alertVersion} भेजा गया है। नई पुष्टि और क्यूआर स्कैन बाकी है।`,
      answerEn: `Not yet. Escalated alert v${req.alertVersion} sent to ${assigned?.name ?? "hospital"}. Fresh acknowledgement and QR arrival scan are still pending.`,
      evidenceRef: `[ALERT_V${req.alertVersion} · REQUIRES_FRESH_ACK]`,
      verifiedArrival: false,
    };
  }

  if (req.status === "ACCEPTED" || req.status === "RE_ACKNOWLEDGED") {
    return {
      answerHi: `${assigned?.name ?? "अस्पताल"} ने अनुरोध स्वीकार किया है${effEta ? ` (लगभग ${effEta} मिनट)` : ""}। पहुँचने की क्यूआर पुष्टि अभी बाकी है।`,
      answerEn: `${assigned?.name ?? "Hospital"} accepted the request${effEta ? ` (traffic-adjusted ETA ${effEta} min)` : ""}. Physical QR arrival confirmation is still pending.`,
      evidenceRef: `[STATUS: ${req.status} · NOT_QR_VERIFIED]`,
      verifiedArrival: false,
    };
  }

  if (req.status === "HOSPITAL_DECLINED") {
    return {
      answerHi: `निकटतम अस्पताल ने मना किया है। वैकल्पिक अस्पताल के लिए आपकी मंज़ूरी बाकी है।`,
      answerEn: `Closest hospital declined. Autonomous reroute recommendation is awaiting responder approval.`,
      evidenceRef: `[HOSPITAL_DECLINED · REROUTE_PENDING]`,
      verifiedArrival: false,
    };
  }

  return {
    answerHi: `टैग ${req.tagId} अभी घटनास्थल पर दर्ज है। अस्पताल की पुष्टि अभी नहीं हुई है।`,
    answerEn: `Case ${req.tagId} is captured on scene. Hospital alert has not yet been confirmed.`,
    evidenceRef: `[STATUS: ${req.status}]`,
    verifiedArrival: false,
  };
}

/** Tool 6: Restricted ID-Vault reunification matcher (prioritizes durable traits over muddy clothing). */
const SYNONYM_GROUPS: string[][] = [
  ["bird", "flying", "पक्षी", "चिड़िया", "चिडिया", "उड़ता"],
  ["tattoo", "ink", "टैटू"],
  ["watch", "wristwatch", "analog", "strap", "घड़ी", "घडी"],
  ["blue", "navy", "नीला", "नीली"],
  ["shirt", "collar", "collared", "cotton", "शर्ट", "कमीज"],
  ["scar", "mark", "चोट का निशान", "दाग"],
  ["forearm", "arm", "wrist", "हाथ", "बांह", "कलाई"],
  ["black", "dark", "काला", "काली"],
];

function expandQueryTerms(raw: string): Set<string> {
  const clean = sanitizeUserText(raw, 240).toLowerCase();
  const tokens = clean
    .split(/[\s,.;:/|()]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const out = new Set<string>(tokens);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((g) => clean.includes(g))) {
      group.forEach((g) => out.add(g));
    }
  }
  return out;
}

export function runDraftReunificationQuery(input: {
  query: string;
  tagId: string;
  traits: IdTraitInput[];
  actorName: string;
  actorRole: string;
  reason: string;
}): ReunificationMatchResult {
  const terms = expandQueryTerms(input.query);
  const matchedTraits: ReunificationMatchResult["matchedTraits"] = [];
  let score = 0;

  for (const t of input.traits) {
    const hay = `${t.category} ${t.bodyZone} ${t.description} ${t.color} ${t.conditionNote ?? ""}`.toLowerCase();
    const hits = Array.from(terms).filter((term) => hay.includes(term));
    if (hits.length === 0) continue;

    const durable = t.category === "tattoo" || t.category === "scar" || t.category === "birthmark" || t.category === "watch" || t.category === "jewelry";
    const obscured = (t.conditionNote ?? "").toLowerCase().includes("muddy") && !durable;
    const weight = durable ? 32 : obscured ? 8 : 14;
    score += weight + Math.min(hits.length * 4, 12);

    matchedTraits.push({
      id: t.id,
      category: t.category,
      bodyZone: t.bodyZone,
      description: t.description,
      durable,
      reason: durable
        ? `Durable trait matched (${hits.slice(0, 3).join(", ")})`
        : obscured
        ? `Secondary obscured clothing clue (${hits.slice(0, 2).join(", ")}) — never standalone ID`
        : `Clue matched (${hits.slice(0, 3).join(", ")})`,
    });
  }

  const normalizedScore = Math.min(100, score);
  const ts = nowIst();
  return {
    tagId: input.tagId,
    score: normalizedScore,
    confidenceLabel:
      normalizedScore >= 32 && matchedTraits.some((m) => m.durable)
        ? "Possible lead — human review required"
        : "Weak clue only",
    matchedTraits,
    warning:
      "Clothing and visual clues are NEVER definitive identity matches. Authorized human liaison verification is mandatory.",
    auditRef: `[ID_AUDIT · ${sanitizeUserText(input.actorName, 40)} · ${input.actorRole} · ${ts}]`,
  };
}

/** Gemini function declarations matching our executable tools. */
export const GEMINI_TOOL_DECLARATIONS = [
  {
    functionDeclarations: [
      {
        name: "assess_red_flags",
        description:
          "Evaluate documented symptoms and optional responder utterance for CDC TBI / airway / bleeding red flags (handles Hindi/English negations).",
        parameters: {
          type: "OBJECT",
          properties: {
            note: { type: "STRING", description: "Brief reason for running red-flag assessment" },
          },
        },
      },
      {
        name: "score_hospitals_traffic",
        description:
          "Rank all nearby hospitals by trauma beds, ICU availability, decline status, and traffic-adjusted ETA.",
        parameters: {
          type: "OBJECT",
          properties: {
            includeBlockedNote: { type: "STRING" },
          },
        },
      },
      {
        name: "plan_reroute",
        description:
          "Generate a human-approvable hospital reroute recommendation explaining which hospitals were bypassed and why.",
        parameters: {
          type: "OBJECT",
          properties: {
            preferredHospitalId: { type: "STRING" },
          },
        },
      },
      {
        name: "check_status_evidence",
        description:
          "Produce an evidence-anchored Hindi & English arrival status message (never claims arrival unless QR verified).",
        parameters: {
          type: "OBJECT",
          properties: {
            question: { type: "STRING" },
          },
        },
      },
    ],
  },
];
