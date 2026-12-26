/**
 * Resilient round-robin Gemini API key failover helper.
 * Reads GEMINI_API_KEYS (comma-separated) or single GEMINI_API_KEY.
 * Automatically skips keys returning 401/403/429/503 without leaking secrets.
 */

let cursor = 0;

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

export async function geminiFetchWithFailover(
  model: string,
  payload: unknown,
  timeoutMs = 12_000,
  maxAttempts = 4
): Promise<Response | null> {
  const keys = getGeminiKeyPool();
  if (keys.length === 0) return null;

  const attempts = Math.min(maxAttempts, keys.length);
  let lastRes: Response | null = null;

  for (let i = 0; i < attempts; i++) {
    const key = keys[(cursor + i) % keys.length];
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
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
        cursor = (cursor + i + 1) % keys.length;
        return res;
      }

      lastRes = res;
      // Only fail over on auth/quota/overload statuses
      if (![401, 403, 429, 500, 503, 504].includes(res.status)) {
        return res;
      }
    } catch {
      // Timeout or network hiccup -> try next key
    }
  }

  return lastRes;
}
