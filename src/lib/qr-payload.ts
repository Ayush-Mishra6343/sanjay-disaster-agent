/**
 * Shared QR wristband payload helpers (client & server safe, zero PII).
 * Supports BOTH:
 * - Smart URL QRs (opened by any phone camera): https://.../hospital?qr=SJ-044%7CRED
 * - Offline plain tokens (typed or legacy printed tags): SJ-044|RED
 */

const DEFAULT_PUBLIC_ORIGIN = "https://sanjay-disaster-agent.vercel.app";

export function extractQrPayload(rawInput: string): string {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) return "";

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get("qr");
      if (fromQuery) return fromQuery.trim();
    } catch {
      // Fall through to plain token parsing
    }
  }

  // Handle query-string fragments like "?qr=SJ-044|RED"
  const match = trimmed.match(/[?&]qr=([^&#]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }

  return trimmed;
}

export function extractQrTagId(rawInput: string): string {
  const payload = extractQrPayload(rawInput);
  return (payload.toUpperCase().split("|")[0] ?? "").trim();
}

export function buildWristbandQrUrl(token: string, origin?: string): string {
  const base =
    origin && /^https?:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin)
      ? origin.replace(/\/+$/, "")
      : DEFAULT_PUBLIC_ORIGIN;
  return `${base}/hospital?qr=${encodeURIComponent(token)}`;
}
