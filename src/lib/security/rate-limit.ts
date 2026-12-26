/**
 * Lightweight in-memory sliding-window rate limiter + request safety utilities.
 * Note: For multi-instance production (e.g. Vercel serverless), swap Map store
 * for Upstash Redis / Supabase RPC while keeping the same interface.
 */

import { NextRequest, NextResponse } from "next/server";

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_KEYS = 5_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export function checkRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;

  // Bounded eviction to prevent unbounded memory growth
  if (buckets.size > MAX_TRACKED_KEYS) {
    for (const [k, b] of buckets) {
      if (b.timestamps.every((t) => t < cutoff)) buckets.delete(k);
      if (buckets.size <= MAX_TRACKED_KEYS / 2) break;
    }
  }

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    buckets.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + windowMs,
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    resetAtMs: now + windowMs,
  };
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim().slice(0, 64);
  return "local-client";
}

export function enforceRateLimit(
  req: NextRequest,
  routeTag: string,
  limit = 30,
  windowMs = 60_000
): NextResponse | null {
  const ip = getClientIp(req);
  const res = checkRateLimit(`${routeTag}:${ip}`, limit, windowMs);
  if (res.allowed) return null;

  const retryAfterSec = Math.max(1, Math.ceil((res.resetAtMs - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: "Too many requests. Please slow down.",
      code: "RATE_LIMITED",
      retryAfterSec,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}

/**
 * Standard security headers appended to JSON API responses.
 */
export function secureJson<T>(
  data: T,
  init?: { status?: number; headers?: Record<string, string> }
): NextResponse {
  return NextResponse.json(data, {
    status: init?.status ?? 200,
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...(init?.headers ?? {}),
    },
  });
}

/**
 * Read request body safely with an explicit byte limit before JSON.parse.
 */
export async function readJsonWithLimit<T = unknown>(
  req: NextRequest,
  maxBytes = 256_000
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > maxBytes) {
    return {
      ok: false,
      response: secureJson(
        { error: "Payload too large", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      ),
    };
  }
  try {
    const raw = await req.text();
    if (raw.length > maxBytes) {
      return {
        ok: false,
        response: secureJson(
          { error: "Payload too large", code: "PAYLOAD_TOO_LARGE" },
          { status: 413 }
        ),
      };
    }
    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return {
      ok: false,
      response: secureJson(
        { error: "Malformed JSON body", code: "INVALID_JSON" },
        { status: 400 }
      ),
    };
  }
}
