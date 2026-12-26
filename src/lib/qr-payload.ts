/**
 * Shared QR wristband payload helpers (client & server safe, zero PII).
 * Supports BOTH:
 * - Smart URL QRs (opened by any phone camera): https://.../hospital?qr=SJ-044%7CRED&h=LLR&s=ACCEPTED&v=2&lm=Govind+Nagar
 * - Offline plain tokens (typed or legacy printed tags): SJ-044|RED
 */

const DEFAULT_PUBLIC_ORIGIN = "https://sanjay-disaster-agent.vercel.app";

export interface QrWristbandMeta {
  hospital?: string | null;
  status?: string | null;
  alertVersion?: number | null;
  landmark?: string | null;
}

export interface ParsedQrWristband extends QrWristbandMeta {
  rawQr: string;
  payload: string;
  tagId: string;
  triage: string;
}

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

export function buildWristbandQrUrl(
  token: string,
  origin?: string,
  meta?: QrWristbandMeta
): string {
  const base =
    origin && /^https?:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin)
      ? origin.replace(/\/+$/, "")
      : DEFAULT_PUBLIC_ORIGIN;
  const params = new URLSearchParams();
  params.set("qr", token);
  if (meta?.hospital) params.set("h", meta.hospital.slice(0, 24));
  if (meta?.status) params.set("s", meta.status.slice(0, 24));
  if (meta?.alertVersion && meta.alertVersion > 0) params.set("v", String(meta.alertVersion));
  if (meta?.landmark) {
    const shortLm = meta.landmark.replace(/\s*\(Demo\)\s*$/i, "").split(",")[0].trim().slice(0, 28);
    if (shortLm) params.set("lm", shortLm);
  }
  return `${base}/hospital?${params.toString()}`;
}

export function parseQrWristbandSearch(search: string): ParsedQrWristband | null {
  const params = new URLSearchParams(search);
  const rawQr = params.get("qr");
  if (!rawQr) return null;
  const payload = extractQrPayload(rawQr);
  const parts = payload.toUpperCase().split("|");
  const tagId = (parts[0] ?? "").trim();
  if (!tagId) return null;
  const triage = (parts[1] ?? "UNASSIGNED").trim();
  const alertRaw = Number(params.get("v") || "0");
  return {
    rawQr,
    payload,
    tagId,
    triage,
    hospital: params.get("h") || null,
    status: params.get("s") || null,
    alertVersion: Number.isFinite(alertRaw) && alertRaw > 0 ? alertRaw : null,
    landmark: params.get("lm") || null,
  };
}
