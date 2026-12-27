import { NextRequest } from "next/server";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import {
  enforceNonDiagnosticLanguage,
  safeParseJsonObject,
} from "@/lib/security/safety-guards";
import { geminiFetchWithFailover, isGeminiConfigured } from "@/lib/security/gemini-keys";
import { VisionResponseSchema } from "@/lib/agent/schemas";

export const maxDuration = 60;

const MAX_IMAGE_CHARS = 8_000_000;

const VISION_PROMPT = `You are SANJAY, a rapid disaster-response field agent. A responder just snapped a photo in a chaotic emergency.
Extract TWO things immediately and concisely — NO duplicate items, NO walls of text:

1. PERSON ID SNAPSHOT (objective visible descriptors ONLY — NEVER guess a real name or definitive identity):
   - complexion (e.g. "Fair / light complexion", "Medium brown complexion")
   - hair (e.g. "Short dark wavy hair")
   - clothing (e.g. "Blue & white checkered collared shirt")
   - durableMarks (e.g. "None visible" or "Bird tattoo on left forearm")
   - apparentBuild (e.g. "Adult male, slim build")
   - summaryLine: ONE short line combining them, e.g. "Light-complexioned adult male · Blue & white checkered shirt · Dark wavy hair"

2. GROUPED VISIBLE INJURIES (MAX 4 concise, non-duplicate findings — group multiple marks on the same area into ONE entry):
   - Use plain clear labels like "Forehead & face bleeding" (NOT "red fluid on shirt" repeated 3 times).
   - NEVER diagnose internal injuries, fractures, or definitive medical severity.
   - Do NOT repeat "human confirmation required" inside every note.

3. SUGGESTED TRIAGE (visual red-flag pre-screen only — responder must verify ABC / START vitals): "RED" (head/face/heavy bleeding or appears unconscious), "AMBER" (moderate visible limb injury), or "GREEN" (minor scrape/intact).

Return strict JSON (optional "box" field uses normalized 0..1000 coordinates framing the visible wound/fluid mark; omit if unsure):
{
  "personProfile": {
    "summaryLine": "one crisp sentence",
    "complexion": "short descriptor",
    "hair": "short descriptor",
    "clothing": "shirt/pants colors & pattern",
    "durableMarks": "tattoos/scars/watch or None visible",
    "apparentBuild": "adult/child, build"
  },
  "suggestedTriage": "RED|AMBER|GREEN",
  "triageReason": "max 12 words e.g. Visible head/face bleeding; verify ABC/START vitals",
  "observations": [
    { "bodyZone": "head|neck|chest|abdomen|pelvis|left-shoulder|right-shoulder|left-forearm|right-forearm|left-hand|right-hand|left-thigh|right-thigh|left-shin|right-shin|upper-back|lower-back", "label": "short unique title", "severityFlag": "RED_FLAG|CAUTION|INFO", "notes": "1 concise sentence", "box": [ymin, xmin, ymax, xmax] }
  ],
  "idTraits": [
    { "category": "appearance|clothing|tattoo|scar|birthmark|watch|jewelry", "bodyZone": "same enum", "description": "short objective clue", "color": "color", "conditionNote": "optional e.g. bloodstained / muddy" }
  ]
}`;

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:vision", 20, 60_000);
  if (limited) return limited;

  if (!isGeminiConfigured()) {
    return secureJson({
      configured: false,
      note: "GEMINI_API_KEY is not set yet. Add it in .env.local to run live Gemini Vision analysis.",
      observations: [],
      idTraits: [],
    });
  }

  const body = await readJsonWithLimit<{
    imageBase64?: string;
    mimeType?: string;
    mediaKind?: "photo" | "video_frame" | "camera";
  }>(req, MAX_IMAGE_CHARS + 10_000);
  if (!body.ok) return body.response;

  try {
    const { imageBase64, mimeType = "image/jpeg", mediaKind = "photo" } = body.data;

    if (!imageBase64 || imageBase64.length > MAX_IMAGE_CHARS) {
      return secureJson(
        { error: "Invalid or oversized image payload", code: "BAD_IMAGE" },
        { status: 400 }
      );
    }

    const cleanBase64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return secureJson(
        { error: "Unsupported image MIME type. Use image/jpeg, image/png, or image/webp.", code: "UNSUPPORTED_MEDIA_TYPE" },
        { status: 415 }
      );
    }
    const safeMime = mimeType;

    const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
    const upstream = await geminiFetchWithFailover(
      model,
      {
        contents: [
          {
            parts: [
              { text: `${VISION_PROMPT}\nMedia source: ${mediaKind}.` },
              { inline_data: { mime_type: safeMime, data: cleanBase64 } },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      },
      25_000
    );

    if (!upstream) {
      return secureJson({ error: "No Gemini API key available" }, { status: 503 });
    }
    const data = await upstream.json();
    if (!upstream.ok) {
      return secureJson(
        { error: "Vision analysis failed", status: upstream.status },
        { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 }
      );
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const parsedObj = safeParseJsonObject(rawText);
    const validated = parsedObj ? VisionResponseSchema.safeParse(parsedObj) : null;

    if (!validated || !validated.success) {
      return secureJson(
        {
          error: "Vision output failed schema validation",
          code: "INVALID_VISION_SCHEMA",
          configured: true,
        },
        { status: 502 }
      );
    }

    // Deduplicate any repeated labels on the same body zone
    const seenKeys = new Set<string>();
    const safeObs = validated.data.observations
      .filter((o) => {
        const key = `${o.bodyZone}:${o.label.toLowerCase().trim()}`;
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
        return true;
      })
      .map((o) => ({
        ...o,
        label: enforceNonDiagnosticLanguage(o.label).text,
        notes: enforceNonDiagnosticLanguage(o.notes).text,
      }));

    return secureJson({
      configured: true,
      model,
      mediaKind,
      schemaValidated: true,
      personProfile: validated.data.personProfile ?? null,
      suggestedTriage: validated.data.suggestedTriage ?? null,
      triageReason: validated.data.triageReason ?? null,
      observations: safeObs,
      idTraits: validated.data.idTraits,
    });
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
    return secureJson(
      { error: isTimeout ? "Vision request timed out" : "Vision proxy error" },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
