import { NextRequest } from "next/server";
import { enforceRateLimit, secureJson } from "@/lib/security/rate-limit";
import { sanitizeUserText } from "@/lib/security/safety-guards";
import { SARVAM_KEYTERMS } from "@/lib/sanjay-types";

export const preferredRegion = "bom1";
export const maxDuration = 20;

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const ALLOWED_MIME_PREFIXES = ["audio/", "video/webm"];

function extFromMime(mime: string): string {
  if (mime.includes("mp4") || mime.includes("m4a")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

function getSarvamKeys(): string[] {
  const keys = [process.env.SARVAM_API_KEY, process.env.SARVAM_BACKUP_API_KEY]
    .map((k) => (k ?? "").trim())
    .filter(Boolean);
  return Array.from(new Set(keys));
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:voice:stt", 25, 60_000);
  if (limited) return limited;

  const keys = getSarvamKeys();
  if (keys.length === 0) {
    return secureJson({
      transcript: "",
      configured: false,
      note: "SARVAM_API_KEY not configured yet. Add it in .env.local to enable live saaras:v4 STT.",
      keytermsCount: SARVAM_KEYTERMS.length,
    });
  }

  try {
    const incoming = await req.formData();
    const file = incoming.get("file");
    const langHintRaw = String(incoming.get("language_code") ?? "").trim();
    const allowedLangHints = new Set(["hi-IN", "en-IN", "bn-IN", "ta-IN", "te-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "pa-IN", "od-IN", "unknown"]);
    const langHint = allowedLangHints.has(langHintRaw) ? langHintRaw : "unknown";

    if (!file || !(file instanceof Blob)) {
      return secureJson({ error: "Missing audio file" }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_AUDIO_BYTES) {
      return secureJson(
        { error: "Audio file must be between 1 byte and 10 MB" },
        { status: 413 }
      );
    }

    // CRITICAL FIX: Chrome/Edge MediaRecorder attaches `;codecs=opus` which Sarvam rejects with HTTP 400.
    // Strip codec parameters and rebuild a clean Blob with the base MIME type.
    const rawMime = (file.type || "audio/webm").toLowerCase();
    const cleanMime = rawMime.split(";")[0].trim() || "audio/webm";
    if (!ALLOWED_MIME_PREFIXES.some((p) => cleanMime.startsWith(p))) {
      return secureJson({ error: "Unsupported audio format" }, { status: 415 });
    }

    const audioBytes = await file.arrayBuffer();
    const normalizedBlob = new Blob([audioBytes], {
      type: cleanMime === "video/webm" ? "audio/webm" : cleanMime,
    });
    const ext = extFromMime(cleanMime);
    const keyterms = SARVAM_KEYTERMS.slice(0, 50).map((t) => t.slice(0, 64));

    const startedAt = Date.now();
    let lastStatus = 502;
    let lastDetail = "";

    for (const apiKey of keys) {
      const body = new FormData();
      body.append("file", normalizedBlob, `utterance.${ext}`);
      body.append("model", "saaras:v4");
      body.append("mode", "codemix");
      if (langHint !== "unknown") {
        body.append("language_code", langHint);
      }
      body.append("keyterms", JSON.stringify(keyterms));

      const upstream = await fetch("https://api.sarvam.ai/speech-to-text", {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body,
        signal: AbortSignal.timeout(7_000),
      });

      const data = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        return secureJson({
          transcript: sanitizeUserText(String(data.transcript ?? ""), 500),
          languageCode: data.language_code ?? langHint,
          model: "saaras:v4",
          mode: "codemix",
          configured: true,
          latencyMs: Date.now() - startedAt,
        });
      }

      lastStatus = upstream.status;
      lastDetail = sanitizeUserText(
        String(data?.error?.message ?? data?.message ?? ""),
        160
      );
      // Fail over on auth/quota/server errors only
      if (![401, 403, 429, 500, 502, 503, 504].includes(upstream.status)) {
        break;
      }
    }

    return secureJson(
      {
        error: lastDetail
          ? `Sarvam STT failed: ${lastDetail}`
          : "Speech recognition request failed",
        status: lastStatus,
      },
      { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502 }
    );
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
    return secureJson(
      { error: isTimeout ? "STT request timed out" : "STT proxy error" },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
