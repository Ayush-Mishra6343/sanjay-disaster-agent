import { NextRequest } from "next/server";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import { sanitizeUserText } from "@/lib/security/safety-guards";

export const preferredRegion = "bom1";
export const maxDuration = 20;

const SUPPORTED_LANGS = new Set([
  "hi-IN",
  "en-IN",
  "bn-IN",
  "ta-IN",
  "te-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "pa-IN",
  "od-IN",
]);

const DEFAULT_SPEAKER: Record<string, string> = {
  "hi-IN": "kavya_hi_conversational",
  "en-IN": "simran_en_customer",
};

const ALLOWED_SPEAKERS = new Set([
  "kavya_hi_conversational",
  "simran_en_customer",
]);

function getSarvamKeys(): string[] {
  const keys = [process.env.SARVAM_API_KEY, process.env.SARVAM_BACKUP_API_KEY]
    .map((k) => (k ?? "").trim())
    .filter(Boolean);
  return Array.from(new Set(keys));
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:voice:tts", 25, 60_000);
  if (limited) return limited;

  const keys = getSarvamKeys();
  if (keys.length === 0) {
    return secureJson({
      configured: false,
      audioBase64: null,
      note: "SARVAM_API_KEY not configured yet. Using browser Web Speech fallback.",
    });
  }

  const body = await readJsonWithLimit<{
    text?: string;
    language_code?: string;
    speaker?: string;
  }>(req, 16_000);
  if (!body.ok) return body.response;

  try {
    const cleanText = sanitizeUserText(body.data.text ?? "", 2000);
    if (!cleanText) {
      return secureJson({ error: "Missing text" }, { status: 400 });
    }
    const lang = SUPPORTED_LANGS.has(body.data.language_code ?? "")
      ? body.data.language_code!
      : "hi-IN";
    const requestedSpeaker = body.data.speaker ?? "";
    const resolvedSpeaker = ALLOWED_SPEAKERS.has(requestedSpeaker)
      ? requestedSpeaker
      : DEFAULT_SPEAKER[lang] || "kavya_hi_conversational";

    let lastStatus = 502;
    for (const apiKey of keys) {
      const upstream = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          text: cleanText,
          target_language_code: lang,
          model: "bulbul:v4-flash",
          speaker: resolvedSpeaker,
          enable_preprocessing: true,
          pace: 1.05,
        }),
        signal: AbortSignal.timeout(7_000),
      });

      const data = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        return secureJson({
          configured: true,
          model: "bulbul:v4-flash",
          speaker: resolvedSpeaker,
          audioBase64: data?.audios?.[0] ?? null,
        });
      }
      lastStatus = upstream.status;
      if (![401, 403, 429, 500, 502, 503, 504].includes(upstream.status)) {
        break;
      }
    }

    return secureJson(
      { error: "Text-to-speech request failed", status: lastStatus },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
    return secureJson(
      { error: isTimeout ? "TTS request timed out" : "TTS proxy error" },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
