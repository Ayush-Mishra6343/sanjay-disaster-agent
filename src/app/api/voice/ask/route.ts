import { NextRequest } from "next/server";
import { z } from "zod";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import {
  enforceNonDiagnosticLanguage,
  extractActiveRedFlags,
  safeParseJsonObject,
  sanitizeUserText,
} from "@/lib/security/safety-guards";
import { geminiFetchWithFailover, isGeminiConfigured } from "@/lib/security/gemini-keys";
import { BODY_ZONES, type BodyZoneId } from "@/lib/sanjay-types";
import { getSarvamLanguage, type SarvamLangCode } from "@/lib/sarvam-languages";

export const preferredRegion = "bom1";
export const maxDuration = 30;

const BODY_ZONE_VALUES = BODY_ZONES.map((z) => z.id) as [BodyZoneId, ...BodyZoneId[]];

const ObservationSchema = z.object({
  bodyZone: z.enum(BODY_ZONE_VALUES),
  label: z.string().trim().min(1).max(80),
  severityFlag: z.enum(["RED_FLAG", "CAUTION", "INFO"]),
});

const ALLOWED_ROUTES = new Set(["/", "/field", "/hospital", "/family", "/tag", "/health"]);

const ActionSchema = z.object({
  type: z.enum(["open_route", "new_person", "focus_hospital"]).nullable(),
  target: z.string().trim().max(64).optional(),
});

export type VoiceAction = {
  type: "open_route" | "new_person" | "focus_hospital" | null;
  target?: string;
} | null;

function sanitizeAction(
  rawAction: unknown,
  intent: string,
  hospitals: AskBody["hospitals"]
): VoiceAction {
  if (intent === "new_person") {
    return { type: "new_person" };
  }
  const parsed = ActionSchema.safeParse(rawAction);
  if (!parsed.success || !parsed.data.type) return null;

  const { type, target } = parsed.data;
  if (type === "new_person") {
    return { type: "new_person" };
  }
  if (type === "open_route") {
    const cleanTarget = target ? sanitizeUserText(target, 32) : "";
    if (!ALLOWED_ROUTES.has(cleanTarget)) return null;
    return { type: "open_route", target: cleanTarget };
  }
  if (type === "focus_hospital") {
    const cleanTarget = target ? sanitizeUserText(target, 64) : "";
    if (!cleanTarget) return null;
    const exists = (hospitals ?? []).some((h) => h.id === cleanTarget);
    if (!exists && (hospitals?.length ?? 0) > 0) return null;
    return { type: "focus_hospital", target: cleanTarget };
  }
  return null;
}

function detectNavigationAction(utterance: string): VoiceAction {
  const lower = utterance.toLowerCase().trim();
  // Match leading navigation verbs only so questions like "Which hospital is open?" answer instead of redirecting!
  const wantsNav = /^(?:please\s+)?(?:open|go to|show|navigate to|switch to|view)\b/.test(lower) ||
    lower.includes("खोलो") ||
    lower.includes("दिखाओ") ||
    lower.includes("चलो");
  if (!wantsNav) return null;

  if (lower.includes("hospital") || lower.includes("अस्पताल") || /\ber\b/.test(lower)) {
    return { type: "open_route", target: "/hospital" };
  }
  if (lower.includes("family") || lower.includes("परिवार") || lower.includes("reunif")) {
    return { type: "open_route", target: "/family" };
  }
  if (lower.includes("field") || lower.includes("capture") || lower.includes("camera") || lower.includes("फ़ोटो") || lower.includes("फोटो")) {
    return { type: "open_route", target: "/field" };
  }
  if (lower.includes("tag") || lower.includes("qr") || lower.includes("टैग")) {
    return { type: "open_route", target: "/tag" };
  }
  return null;
}

interface AskBody {
  utterance?: string;
  language?: SarvamLangCode | string;
  activeCase?: {
    tagId?: string;
    triage?: string | null;
    status?: string;
    alertVersion?: number;
    requiresFreshAck?: boolean;
    consciousness?: string;
    landmark?: string;
    assignedHospital?: string | null;
    recommendedHospital?: string | null;
    arrivedHospital?: string | null;
    arrivedAt?: string | null;
    personSummary?: string | null;
    observations?: string[];
  };
  allTags?: { tagId: string; triage: string | null; status: string; landmark: string }[];
  hospitals?: {
    id: string;
    name: string;
    shortName: string;
    traumaBeds: number;
    icuFull: boolean;
    effectiveEta: number;
    trafficStatus: string;
    status: string;
  }[];
}

function isArrivalQuestion(text: string) {
  return /पहु(?:ँ|ं)?च|\b(?:arriv(?:e[ds]?|ing|al)|reach(?:ed|es)?|status)\b/iu.test(text);
}

function arrivalStatusReply(c: NonNullable<AskBody["activeCase"]>, utterance: string) {
  const requestedTag = utterance.match(/\bSJ-\d+\b/i)?.[0].toUpperCase();
  if (requestedTag && requestedTag !== c.tagId?.toUpperCase()) {
    return {
      intent: "status_check",
      replyHi: `अस्पताल पहुँचने की स्थिति देखने के लिए ${requestedTag} चुनें।`,
      replyEn: `Select ${requestedTag} to check its hospital arrival status.`,
      evidence: "[STATUS · SELECT_CASE]",
      observation: null,
      action: null as VoiceAction,
    };
  }
  const status = c.status ?? "CAPTURED";
  const arrived = status === "ARRIVED_QR_VERIFIED" && c.arrivedHospital && c.arrivedAt;
  const accepted = (status === "ACCEPTED" || status === "RE_ACKNOWLEDGED") && c.assignedHospital;
  return {
    intent: "status_check",
    replyHi: arrived
      ? `हाँ। ${c.arrivedHospital} ने ${c.arrivedAt} पर क्यूआर स्कैन से पहुँचने की पुष्टि की।`
      : accepted
        ? "अभी नहीं। अस्पताल ने अनुरोध स्वीकार किया है। पहुँचने की क्यूआर पुष्टि अभी बाकी है।"
        : "अस्पताल पहुँचने की क्यूआर पुष्टि अभी बाकी है।",
    replyEn: arrived
      ? `${c.arrivedHospital} verified arrival of ${c.tagId ?? "the patient"} by QR at ${c.arrivedAt}.`
      : accepted
        ? `${c.assignedHospital} accepted the request. QR arrival confirmation is still pending.`
        : "QR arrival confirmation is still pending.",
    evidence: arrived
      ? "[STATUS · ARRIVED_QR_VERIFIED]"
      : `[STATUS · ${status === "ARRIVED_QR_VERIFIED" ? "PENDING" : status}]`,
    observation: null,
    action: null as VoiceAction,
  };
}

function deterministicFallback(utterance: string, body: AskBody) {
  const lower = utterance.toLowerCase();
  const c = body.activeCase ?? {};
  const hosps = body.hospitals ?? [];
  const openHosps = hosps
    .filter((h) => h.status !== "DECLINED" && !h.icuFull && h.traumaBeds > 0 && h.trafficStatus !== "BLOCKED")
    .sort((a, b) => a.effectiveEta - b.effectiveEta);
  const best = openHosps[0];

  const redCheck = extractActiveRedFlags([utterance]);
  if (redCheck.requiresFreshErAck) {
    const flagSummary = redCheck.flags[0] || "Critical danger sign";
    return {
      intent: "deterioration",
      replyHi: `गंभीर बदलाव मिला: ${flagSummary}। प्रस्तावित कार्रवाई — अलर्ट v${(c.alertVersion ?? 1) + 1} के लिए नई ER पुष्टि जरूरी।`,
      replyEn: `Critical finding: ${flagSummary}. Proposed action — escalate to Alert v${(c.alertVersion ?? 1) + 1} for fresh ER confirmation.`,
      evidence: `[SAFETY_GUARD · RED_FLAG]`,
      observation: null,
      action: null as VoiceAction,
    };
  }

  const navAction = detectNavigationAction(utterance);
  if (navAction?.type === "open_route" && navAction.target) {
    const labelMap: Record<string, { hi: string; en: string; ev: string }> = {
      "/hospital": { hi: "अस्पताल ER व्यू खुल रहा है।", en: "Opening Hospital ER view.", ev: "[NAV · HOSPITAL]" },
      "/family": { hi: "परिवार खोज व्यू खुल रहा है।", en: "Opening Family reunification view.", ev: "[REUNIFY · FAMILY]" },
      "/field": { hi: "फ़ील्ड कैप्चर व्यू खुल रहा है।", en: "Opening Field capture view.", ev: "[VOICE · FIELD]" },
      "/tag": { hi: "टैग और QR व्यू खुल रहा है।", en: "Opening Tags & QR view.", ev: "[QR · TAGS]" },
    };
    const meta = labelMap[navAction.target] ?? { hi: "व्यू खुल रहा है।", en: "Opening requested view.", ev: "[NAV]" };
    return {
      intent: "answer",
      replyHi: meta.hi,
      replyEn: meta.en,
      evidence: meta.ev,
      observation: null,
      action: navAction,
    };
  }

  if (isArrivalQuestion(lower)) {
    return arrivalStatusReply(c, utterance);
  }

  if (
    lower.includes("hospital") ||
    lower.includes("अस्पताल") ||
    lower.includes("bed") ||
    lower.includes("खाली") ||
    lower.includes("route") ||
    lower.includes("closest") ||
    lower.includes("nearest")
  ) {
    if (!best) {
      return {
        intent: "hospital_query",
        replyHi: "अभी कोई खुला ट्रॉमा अस्पताल उपलब्ध नहीं है। जिला कंट्रोल से मैन्युअल डिस्पैच करें।",
        replyEn: "No open trauma hospital with beds is available right now. Escalate to District Control.",
        evidence: `[HOSPITALS · 0_OPEN]`,
        observation: null,
        action: null as VoiceAction,
      };
    }
    return {
      intent: "hospital_query",
      replyHi: `${best.shortName} सबसे तेज़ खुला विकल्प है — ${best.effectiveEta} मिनट, ${best.traumaBeds} बेड उपलब्ध।`,
      replyEn: `${best.shortName} is the fastest open option — ${best.effectiveEta} min away with ${best.traumaBeds} open bed${best.traumaBeds === 1 ? "" : "s"}.`,
      evidence: `[HOSPITALS · ${openHosps.length}_OPEN]`,
      observation: null,
      action: null as VoiceAction,
    };
  }

  if (lower.includes("new person") || lower.includes("new tag") || lower.includes("नया केस") || lower.includes("नया व्यक्ति")) {
    return {
      intent: "new_person",
      replyHi: "Proposed action: नया रेस्क्यू टैग स्थानीय रूप से जोड़ने का अनुरोध।",
      replyEn: "Proposed action: create a new rescue tag locally on the Kanpur map.",
      evidence: `[NEW_TAG_PROPOSED]`,
      observation: null,
      action: { type: "new_person" } as VoiceAction,
    };
  }

  if (lower.includes("कहाँ") || lower.includes("where")) {
    return arrivalStatusReply(c, utterance);
  }

  return {
    intent: "answer",
    replyHi: `टैग ${c.tagId ?? "SJ-042"} (${c.triage ?? "ट्राइएज बाकी"}) — ${best ? `${best.shortName} ${best.effectiveEta} मिनट दूर` : "अस्पताल चयन जारी"}।`,
    replyEn: `Tag ${c.tagId ?? "SJ-042"} (${c.triage ?? "needs triage"}) — ${best ? `${best.shortName} is ${best.effectiveEta}m away` : "awaiting hospital"}. Total active tags: ${body.allTags?.length ?? 1}.`,
    evidence: `[CONTEXT · ${c.tagId ?? "SJ-042"}]`,
    observation: null,
    action: null as VoiceAction,
  };
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:voice:ask", 35, 60_000);
  if (limited) return limited;

  const parsed = await readJsonWithLimit<AskBody>(req, 32_000);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data ?? {};
  const utterance = sanitizeUserText(body.utterance ?? "", 400);
  if (!utterance) {
    return secureJson({ error: "Missing utterance" }, { status: 400 });
  }

  // Safety-first: check clause-scoped deterioration deterministically BEFORE LLM latency
  const redCheck = extractActiveRedFlags([utterance]);
  if (redCheck.requiresFreshErAck) {
    const c = body.activeCase ?? {};
    const nextV = (c.alertVersion ?? 1) + 1;
    const flagSummary = redCheck.flags[0] || "Critical danger sign";
    return secureJson({
      engine: "safety_guard",
      intent: "deterioration",
      replyHi: `गंभीर बदलाव मिला: ${flagSummary}। प्रस्तावित कार्रवाई — अलर्ट v${nextV} के लिए नई ER पुष्टि जरूरी।`,
      replyEn: `Critical finding: ${flagSummary}. Proposed action — escalate to Alert v${nextV} for fresh ER confirmation.`,
      evidence: `[ALERT_V${nextV} · SAFETY_GUARD]`,
      flags: redCheck.flags,
      observation: null,
      action: null,
    });
  }

  if (!isGeminiConfigured()) {
    return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
  }

  const targetLang = getSarvamLanguage(body.language);
  const needsOtherIndic = targetLang.code !== "en-IN" && targetLang.code !== "hi-IN";
  if (!needsOtherIndic && isArrivalQuestion(utterance) && !detectNavigationAction(utterance)) {
    return secureJson({ engine: "deterministic", ...arrivalStatusReply(body.activeCase ?? {}, utterance) });
  }

  const prompt = `You are SANJAY, a calm, concise, life-safety voice agent for disaster response in Kanpur.
Follow Cognitive Load Theory: MAX 22 words per spoken reply. Never ramble. Never invent beds, arrival times, or identities. Never diagnose internal injuries.
Never output "ARRIVED_NULL" in evidence tags — use [STATUS · PENDING] when not arrived.

Current context JSON:
${JSON.stringify({
  activeCase: body.activeCase ?? {},
  allTagsCount: body.allTags?.length ?? 0,
  allTags: (body.allTags ?? []).slice(0, 8),
  hospitals: body.hospitals ?? [],
})}

Responder said: "${utterance}"
Preferred reply language: ${targetLang.english} (${targetLang.native}, code ${targetLang.code})

Choose ONE intent:
- "hospital_query": asking which hospitals are open, closest, full, beds, ETA, or traffic
- "status_check": asking whether patient arrived, current status, tag details, or how many tags
- "new_person": explicitly asking to add/create a new rescue person/tag
- "log_observation": explicitly reporting a NEW visible injury, symptom, bleeding, or wound to record
- "answer": any other question about the scene, person description, navigation, or capabilities

Return STRICT JSON:
{
  "intent": "hospital_query|status_check|new_person|log_observation|answer",
  "replyHi": "concise natural Hindi reply (max 22 words, Devanagari)",
  "replyEn": "concise natural English reply (max 22 words)",
  "replyLocal": "${
    needsOtherIndic
      ? `concise natural ${targetLang.english} reply in authentic ${targetLang.native} script (max 22 words)`
      : targetLang.code === "hi-IN"
      ? "same concise Hindi Devanagari reply"
      : "same concise English reply"
  }",
  "evidence": "short bracket tag e.g. [HOSPITALS · 4_OPEN] or [STATUS · PENDING] or [QR_VERIFIED]",
  "observation": null OR { "bodyZone": "${BODY_ZONE_VALUES.join("|")}", "label": "short label max 80 chars", "severityFlag": "RED_FLAG|CAUTION|INFO" },
  "action": null OR { "type": "open_route|new_person|focus_hospital", "target": "optional route (/hospital|/family|/field|/tag) or hospital id" }
}`;

  try {
    const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
    const upstream = await geminiFetchWithFailover(
      model,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.15 },
      },
      12_000,
      13
    );
    if (!upstream || !upstream.ok) {
      return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
    }
    const json = await upstream.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const obj = safeParseJsonObject(raw);
    if (!obj || typeof obj.replyEn !== "string") {
      return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
    }

    const allowedIntents = new Set(["hospital_query", "status_check", "new_person", "log_observation", "answer"]);
    const intent = allowedIntents.has(String(obj.intent)) ? String(obj.intent) : "answer";
    if (intent === "status_check" && !needsOtherIndic) {
      return secureJson({ engine: "deterministic", ...arrivalStatusReply(body.activeCase ?? {}, utterance) });
    }
    const replyEn = enforceNonDiagnosticLanguage(sanitizeUserText(String(obj.replyEn), 260)).text;
    const replyHi = enforceNonDiagnosticLanguage(sanitizeUserText(String(obj.replyHi || obj.replyEn), 260)).text;
    const fallbackLocal = targetLang.code === "hi-IN" ? replyHi : replyEn;
    const replyLocal = enforceNonDiagnosticLanguage(
      sanitizeUserText(String(obj.replyLocal || fallbackLocal), 260)
    ).text;
    const rawEvidence = sanitizeUserText(String(obj.evidence || `[GEMINI · ${intent.toUpperCase()}]`), 60);
    const evidence = rawEvidence.replace(/ARRIVED_NULL/gi, "PENDING");

    let validatedObservation: z.infer<typeof ObservationSchema> | null = null;
    if (intent === "log_observation" && obj.observation) {
      const obsParsed = ObservationSchema.safeParse(obj.observation);
      if (obsParsed.success) {
        const cleanLabel = enforceNonDiagnosticLanguage(
          sanitizeUserText(obsParsed.data.label, 80)
        )
          .text.slice(0, 80)
          .trim();
        if (cleanLabel) {
          validatedObservation = {
            bodyZone: obsParsed.data.bodyZone,
            label: cleanLabel,
            severityFlag: obsParsed.data.severityFlag,
          };
        }
      }
    }

    const action =
      sanitizeAction(obj.action, intent, body.hospitals) ?? detectNavigationAction(utterance);

    return secureJson({
      engine: model,
      intent,
      language: targetLang.code,
      replyHi,
      replyEn,
      replyLocal,
      evidence,
      observation: validatedObservation,
      action,
    });
  } catch {
    return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
  }
}
