/**
 * Resilient round-robin Gemini API key failover helper with cooldown circuit-breaker.
 * Reads GEMINI_API_KEYS (comma-separated) or single GEMINI_API_KEY.
 * Automatically cools down dead/exhausted keys (401/403: 1h, 429: 2m, 5xx: 30s)
 * without leaking raw secrets.
 */

let cursor = 0;
const cooldownUntil = new Map<string, number>();

const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest"];

export function getGeminiKeyPool(): string[] {
  const multi = (process.env.GEMINI_API_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  if (multi.length > 0) return multi;
  const single = (process.env.GEMINI_API_KEY || "").trim();
  return single ? [single] : [];
}

export function isGeminiConfigured(): boolean {
  return getGeminiKeyPool().length > 0;
}

function cooldownMsForStatus(status: number): number {
  if (status === 401 || status === 403) return 60 * 60 * 1000; // 1 hour (disabled/invalid key)
  if (status === 429) return 60 * 1000; // 1 minute per (model, key) bucket
  return 20 * 1000; // 20 seconds (transient 5xx)
}

export async function geminiFetchWithFailover(
  model: string,
  payload: unknown,
  timeoutMs = 12_000,
  maxAttempts?: number
): Promise<Response | null> {
  const keys = getGeminiKeyPool();
  if (keys.length === 0) return null;

  const modelChain = Array.from(new Set([model, ...FALLBACK_MODELS]));
  let lastRes: Response | null = null;

  for (const currentModel of modelChain) {
    const now = Date.now();
    const rotated = keys.map((_, i) => keys[(cursor + i) % keys.length]);
    const healthy = rotated.filter((k) => (cooldownUntil.get(`${currentModel}:${k}`) ?? 0) <= now);
    const candidates = healthy.length > 0 ? healthy : rotated;
    const limit = Math.min(maxAttempts ?? candidates.length, candidates.length);

    for (let i = 0; i < limit; i++) {
      const key = candidates[i];
      const bucket = `${currentModel}:${key}`;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );

        if (res.ok) {
          cooldownUntil.delete(bucket);
          const origIdx = keys.indexOf(key);
          if (origIdx >= 0) cursor = (origIdx + 1) % keys.length;
          return res;
        }

        lastRes = res;
        if (![401, 403, 404, 429, 500, 503, 504].includes(res.status)) {
          return res;
        }
        // Permanently invalid keys cool down across all models
        if (res.status === 401 || res.status === 403) {
          for (const m of modelChain) cooldownUntil.set(`${m}:${key}`, Date.now() + cooldownMsForStatus(res.status));
        } else {
          cooldownUntil.set(bucket, Date.now() + cooldownMsForStatus(res.status));
        }
      } catch {
        cooldownUntil.set(bucket, Date.now() + 15_000);
      }
    }
  }

  return lastRes;
}
