import { NextRequest } from "next/server";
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

export const maxDuration = 30;

interface AskBody {
  utterance?: string;
  language?: "hi-IN" | "en-IN";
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
    return {
      intent: "deterioration",
      replyHi: `गंभीर बदलाव दर्ज। अलर्ट v${(c.alertVersion ?? 1) + 1} भेजा जा रहा है, अस्पताल से नई पुष्टि जरूरी है।`,
      replyEn: `Critical change detected. Escalating to Alert v${(c.alertVersion ?? 1) + 1} — fresh ER acknowledgement required.`,
      evidence: `[SAFETY_GUARD · RED_FLAG]`,
      observation: null,
    };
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
      };
    }
    return {
      intent: "hospital_query",
      replyHi: `${best.shortName} सबसे तेज़ खुला विकल्प है — ${best.effectiveEta} मिनट, ${best.traumaBeds} बेड उपलब्ध।`,
      replyEn: `${best.shortName} is the fastest open option — ${best.effectiveEta} min away with ${best.traumaBeds} open bed${best.traumaBeds === 1 ? "" : "s"}.`,
      evidence: `[HOSPITALS · ${openHosps.length}_OPEN]`,
      observation: null,
    };
  }

  if (lower.includes("new person") || lower.includes("new tag") || lower.includes("नया केस") || lower.includes("नया व्यक्ति")) {
    return {
      intent: "new_person",
      replyHi: "नया रेस्क्यू टैग बनाकर मैप पर जोड़ा गया।",
      replyEn: "Created a new rescue tag and pinned it on the Kanpur map.",
      evidence: `[NEW_TAG_CREATED]`,
      observation: null,
    };
  }

  if (
    lower.includes("पहुँच") ||
    lower.includes("arrived") ||
    lower.includes("reached") ||
    lower.includes("status") ||
    lower.includes("कहाँ") ||
    lower.includes("where")
  ) {
    if (c.status === "ARRIVED_QR_VERIFIED") {
      return {
        intent: "status_check",
        replyHi: `हाँ। ${c.arrivedHospital ?? "अस्पताल"} ने ${c.arrivedAt ?? "अभी"} बजे क्यूआर से पुष्टि की।`,
        replyEn: `Yes. ${c.arrivedHospital ?? "Hospital"} confirmed arrival of ${c.tagId ?? "tag"} via QR at ${c.arrivedAt ?? "now"}.`,
        evidence: `[QR_VERIFIED]`,
        observation: null,
      };
    }
    return {
      intent: "status_check",
      replyHi: `अभी नहीं। ${c.tagId ?? "केस"} अभी ${c.assignedHospital ? `${c.assignedHospital} की ओर है` : "घटनास्थल पर है"}। क्यूआर पुष्टि बाकी है।`,
      replyEn: `Not yet. ${c.tagId ?? "Case"} is ${c.assignedHospital ? `assigned to ${c.assignedHospital}` : "at scene"}. QR confirmation is still pending.`,
      evidence: `[STATUS · ${c.status ?? "CAPTURED"}]`,
      observation: null,
    };
  }

  return {
    intent: "answer",
    replyHi: `टैग ${c.tagId ?? "SJ-042"} (${c.triage ?? "ट्राइएज बाकी"}) — ${best ? `${best.shortName} ${best.effectiveEta} मिनट दूर` : "अस्पताल चयन जारी"}।`,
    replyEn: `Tag ${c.tagId ?? "SJ-042"} (${c.triage ?? "needs triage"}) — ${best ? `${best.shortName} is ${best.effectiveEta}m away` : "awaiting hospital"}. Total active tags: ${body.allTags?.length ?? 1}.`,
    evidence: `[CONTEXT · ${c.tagId ?? "SJ-042"}]`,
    observation: null,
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
    return secureJson({
      engine: "safety_guard",
      intent: "deterioration",
      replyHi: `गंभीर बदलाव दर्ज। अलर्ट v${nextV} भेजा गया, अस्पताल से नई पुष्टि माँगी गई है।`,
      replyEn: `Critical danger sign logged. Escalated to Alert v${nextV} — fresh ER acknowledgement requested.`,
      evidence: `[ALERT_V${nextV} · SAFETY_GUARD]`,
      observation: null,
    });
  }

  if (!isGeminiConfigured()) {
    return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
  }

  const prompt = `You are SANJAY, a calm, concise, life-safety voice agent for disaster response in Kanpur.
Follow Cognitive Load Theory: MAX 22 words per spoken reply. Never ramble. Never invent beds, arrival times, or identities. Never diagnose internal injuries.

Current context JSON:
${JSON.stringify({
  activeCase: body.activeCase ?? {},
  allTagsCount: body.allTags?.length ?? 0,
  allTags: (body.allTags ?? []).slice(0, 8),
  hospitals: body.hospitals ?? [],
})}

Responder said: "${utterance}"

Choose ONE intent:
- "hospital_query": asking which hospitals are open, closest, full, beds, ETA, or traffic
- "status_check": asking whether patient arrived, current status, tag details, or how many tags
- "new_person": explicitly asking to add/create a new rescue person/tag
- "log_observation": explicitly reporting a NEW visible injury, symptom, bleeding, or wound to record
- "answer": any other question about the scene, person description, or capabilities

Return STRICT JSON:
{
  "intent": "hospital_query|status_check|new_person|log_observation|answer",
  "replyHi": "concise natural Hindi reply (max 22 words, Devanagari)",
  "replyEn": "concise natural English reply (max 22 words)",
  "evidence": "short bracket tag e.g. [HOSPITALS · 4_OPEN] or [QR_PENDING]",
  "observation": null OR { "bodyZone": "head|neck|chest|abdomen|pelvis|left-forearm|right-forearm|left-hand|right-hand|left-shin|right-shin", "label": "short label", "severityFlag": "RED_FLAG|CAUTION|INFO" }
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
      3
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
    const replyEn = enforceNonDiagnosticLanguage(sanitizeUserText(String(obj.replyEn), 260)).text;
    const replyHi = enforceNonDiagnosticLanguage(sanitizeUserText(String(obj.replyHi || obj.replyEn), 260)).text;
    const evidence = sanitizeUserText(String(obj.evidence || `[GEMINI · ${intent.toUpperCase()}]`), 60);

    return secureJson({
      engine: model,
      intent,
      replyHi,
      replyEn,
      evidence,
      observation: intent === "log_observation" && obj.observation && typeof obj.observation === "object" ? obj.observation : null,
    });
  } catch {
    return secureJson({ engine: "deterministic", ...deterministicFallback(utterance, body) });
  }
}
