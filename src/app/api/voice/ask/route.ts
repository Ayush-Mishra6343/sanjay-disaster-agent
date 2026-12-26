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
  const isHowToOrWhere =
    /\b(?:how (?:do i|can i|to)|where (?:do i|can i|should i|is|are|to)|guide me|take me to|show me how)\b/.test(lower) ||
    /कैसे|कहाँ.*(?:जोड़|स्कैन|खोज|प्रिंट|जाऊँ|जाएं|करें)/.test(utterance);
  const wantsNav =
    /^(?:please\s+)?(?:open|go to|show|navigate to|switch to|view)\b/.test(lower) ||
    lower.includes("खोलो") ||
    lower.includes("दिखाओ") ||
    lower.includes("चलो");
  if (!wantsNav && !isHowToOrWhere) return null;

  if (
    lower.includes("add a patient") ||
    lower.includes("add patient") ||
    lower.includes("new patient") ||
    lower.includes("new person") ||
    lower.includes("field") ||
    lower.includes("capture") ||
    lower.includes("camera") ||
    lower.includes("photo") ||
    lower.includes("फ़ोटो") ||
    lower.includes("फोटो") ||
    lower.includes("जोड़")
  ) {
    return { type: "open_route", target: "/field" };
  }
  if (
    lower.includes("scan") ||
    lower.includes("reroute") ||
    lower.includes("decline") ||
    lower.includes("accept") ||
    lower.includes("reception") ||
    (wantsNav && (lower.includes("hospital") || lower.includes("अस्पताल") || /\ber\b/.test(lower)))
  ) {
    return { type: "open_route", target: "/hospital" };
  }
  if (lower.includes("family") || lower.includes("missing") || lower.includes("परिवार") || lower.includes("reunif")) {
    return { type: "open_route", target: "/family" };
  }
  if (lower.includes("wristband") || lower.includes("print") || lower.includes("tag") || lower.includes("qr") || lower.includes("टैग")) {
    return { type: "open_route", target: "/tag" };
  }
  if (lower.includes("health") || lower.includes("system status") || lower.includes("api status")) {
    return { type: "open_route", target: "/health" };
  }
  if (lower.includes("live map") || lower.includes("all tags") || lower.includes("command")) {
    return { type: "open_route", target: "/" };
  }
  return null;
}

const ROUTE_GUIDANCE: Record<string, { name: string; hi: string; en: string; ev: string }> = {
  "/": {
    name: "Live Map",
    hi: "'Live Map' पर सभी मरीज़ों, अस्पतालों और रूट को एक साथ देख सकते हैं।",
    en: "Go to Live Map (/) to track all active patient tags, hospital beds, and routes across Kanpur.",
    ev: "[MAP · /]",
  },
  "/field": {
    name: "Add Patient",
    hi: "'Add Patient' पर जाएँ — फोटो जोड़ें, चोट की जाँच करें, प्रायोरिटी चुनें और अस्पताल को अलर्ट भेजें।",
    en: "Go to Add Patient (/field) — upload or snap a photo, confirm injuries, pick triage priority, and alert a hospital.",
    ev: "[NEW_TAG · /field]",
  },
  "/hospital": {
    name: "Hospitals",
    hi: "'Hospitals' पर जाएँ — मरीज़ स्वीकार करें, रीरूट मंज़ूर करें, Alert v2 पुष्टि करें और QR स्कैन करें।",
    en: "Go to Hospitals (/hospital) — accept requests, approve reroutes, acknowledge Alert v2, and scan the QR wristband.",
    ev: "[HOSPITAL · /hospital]",
  },
  "/family": {
    name: "Find Family",
    hi: "'Find Family' पर जाएँ — टैटू, चूड़ी या कपड़ों के विवरण से गोपनीय तरीके से खोजें।",
    en: "Go to Find Family (/family) — search by tattoo, jewelry, or clothing clues with zero public victim photos.",
    ev: "[REUNIFY · /family]",
  },
  "/tag": {
    name: "QR Wristbands",
    hi: "'QR Wristbands' पर जाएँ — प्रिंट या स्कैन करने योग्य मरीज़ टैग खोलें।",
    en: "Go to QR Wristbands (/tag) — view or print scannable wristbands (SJ-042, SJ-019, SJ-044, decoy SJ-999).",
    ev: "[QR · /tag]",
  },
  "/health": {
    name: "System Status",
    hi: "'System Status' पर जाएँ — वॉइस, विज़न, रूटिंग और सिस्टम हेल्थ देखें।",
    en: "Go to System Status (/health) — check live voice, vision, routing, and API readiness.",
    ev: "[HEALTH · /health]",
  },
};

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
  const asksToAddNow =
    /\b(?:please\s+add|add a (?:patient|person)|create (?:a )?(?:new )?(?:patient|person|tag)|new person|new tag)\b/.test(lower) ||
    lower.includes("नया केस") ||
    lower.includes("नया व्यक्ति") ||
    lower.includes("मरीज़ जोड़");
  if (asksToAddNow) {
    return {
      intent: "new_person",
      replyHi: "नया टैग बन रहा है। 'Add Patient' पर जा रहे हैं — फोटो जोड़ें, प्रायोरिटी चुनें और अस्पताल को अलर्ट भेजें।",
      replyEn: "Creating a new tag and opening Add Patient — upload or snap a photo, set triage priority, and alert a hospital.",
      evidence: `[NEW_TAG · /field]`,
      observation: null,
      action: { type: "new_person", target: "/field" } as VoiceAction,
    };
  }
  if (navAction?.type === "open_route" && navAction.target) {
    const meta = ROUTE_GUIDANCE[navAction.target] ?? {
      hi: "निर्देशित पेज खुल रहा है।",
      en: "Opening the requested page.",
      ev: "[NAV]",
    };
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
      replyHi: "नया टैग बन रहा है। 'Add Patient' पर जाएँ — फोटो जोड़ें, प्रायोरिटी चुनें और अस्पताल को अलर्ट भेजें।",
      replyEn: "Creating a new tag and opening Add Patient — attach a photo, set triage priority, and alert a hospital.",
      evidence: `[NEW_TAG · /field]`,
      observation: null,
      action: { type: "new_person", target: "/field" } as VoiceAction,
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
Follow Cognitive Load Theory: MAX 26 words per spoken reply. Never ramble. Never invent beds, arrival times, or identities. Never diagnose internal injuries.
Never output "ARRIVED_NULL" in evidence tags — use [STATUS · PENDING] when not arrived.

App pages you can direct responders to (always name the exact page and next step when someone asks "how" or "where" to do something!):
- Live Map (/): track all active patient tags, hospital capacity, and street routes
- Add Patient (/field): upload/snap a photo, confirm injuries, pick triage priority, and alert a hospital
- Hospitals (/hospital): simulate decline/reroute, accept incoming requests, acknowledge Alert v2, and scan arrival QR wristbands
- Find Family (/family): privacy-safe search by tattoo/bangle/clothing clues (no public victim photos)
- QR Wristbands (/tag): display or print scannable patient tags (SJ-042, SJ-019, SJ-044, decoy SJ-999)
- System Status (/health): check live voice, vision, routing, and API health

When intent is "new_person", ALWAYS set action {"type":"new_person","target":"/field"}, evidence "[NEW_TAG · /field]", and tell the user clearly to go to Add Patient to attach a photo, set triage priority, and alert a hospital. NEVER ask them to type person details into the voice bar.
When the user asks "how do I..." or "where do I...", explain the exact page name and steps briefly AND set action {"type":"open_route","target":"<matching route>"}.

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
    let evidence = rawEvidence.replace(/ARRIVED_NULL/gi, "PENDING");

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

    const pureHowToQuestion =
      /\b(?:how (?:do i|can i|to)|where (?:do i|can i|should i|to))\b/i.test(utterance) &&
      !/\b(?:please\s+add|add now|create now|make (?:a )?new)\b/i.test(utterance);
    const effectiveIntent =
      intent === "new_person" && pureHowToQuestion ? "answer" : intent;
    const action =
      effectiveIntent === "answer" && intent === "new_person"
        ? ({ type: "open_route", target: "/field" } as VoiceAction)
        : sanitizeAction(obj.action, effectiveIntent, body.hospitals) ??
          detectNavigationAction(utterance);
    if (
      action?.type === "open_route" &&
      action.target &&
      ROUTE_GUIDANCE[action.target] &&
      /STATUS\s*·\s*PENDING/i.test(evidence)
    ) {
      evidence = ROUTE_GUIDANCE[action.target].ev;
    }

    return secureJson({
      engine: model,
      intent: effectiveIntent,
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
