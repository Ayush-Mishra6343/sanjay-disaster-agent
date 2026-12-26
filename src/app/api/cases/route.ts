/**
 * Server-side cloud persistence endpoint for operational disaster-response records.
 * Security invariants:
 * - Requires SUPABASE_SERVICE_ROLE_KEY on the server (never exposes DB writes to anon key).
 * - Never returns or mutates Restricted ID Vault tables (`id_traits`, `id_access_audit`).
 * - Validates coordinates stay inside Kanpur bounds and caps payload size & rate.
 */

import { NextRequest } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/agent/supabase-server";
import { isValidKanpurCoord } from "@/lib/kanpur-geo";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import { sanitizeUserText } from "@/lib/security/safety-guards";

const CaseUpsertSchema = z.object({
  tagId: z.string().trim().regex(/^SJ-\d{1,6}$/i),
  triage: z.enum(["RED", "AMBER", "GREEN", "BLACK"]).nullable(),
  status: z.enum([
    "CAPTURED",
    "HOSPITAL_QUERYING",
    "HOSPITAL_DECLINED",
    "ALERT_SENT",
    "ACCEPTED",
    "DETERIORATION_UPDATE",
    "RE_ACKNOWLEDGED",
    "ARRIVED_QR_VERIFIED",
  ]),
  alertVersion: z.number().int().min(1).max(100),
  requiresFreshAck: z.boolean(),
  assignedHospitalId: z.string().trim().max(64).nullable(),
  recommendedHospitalId: z.string().trim().max(64).nullable(),
  lat: z.number().finite(),
  lng: z.number().finite(),
  accuracyM: z.number().finite().min(0).max(50_000).default(0),
  source: z.enum(["AUTO_GPS", "MANUAL_PIN", "VOICE_LANDMARK", "DEMO_LOCATION"]),
  landmark: z.string().trim().max(160),
  consciousness: z.string().trim().max(40).default("Unknown"),
  arrivedHospital: z.string().trim().max(120).nullable().optional(),
  arrivedConfirmedBy: z.string().trim().max(80).nullable().optional(),
});

function hasServiceRoleKey(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:cases:get", 60, 60_000);
  if (limited) return limited;

  if (!hasServiceRoleKey()) {
    return secureJson({
      configured: false,
      note: "Add SUPABASE_SERVICE_ROLE_KEY on the server to enable cloud case reads.",
      cases: [],
      hospitals: [],
    });
  }

  const sb = getServerSupabase();
  if (!sb) {
    return secureJson({ configured: false, cases: [], hospitals: [] });
  }

  const [hospRes, casesRes] = await Promise.all([
    sb.from("hospitals").select("*").order("eta_minutes", { ascending: true }),
    sb
      .from("rescue_cases")
      .select(
        "tag_id,triage,status,alert_version,requires_fresh_ack,assigned_hospital_id,recommended_hospital_id,lat,lng,gps_accuracy_m,gps_source,landmark,consciousness,arrived_at,arrived_hospital,arrived_confirmed_by,updated_at"
      )
      .order("updated_at", { ascending: false })
      .limit(100),
  ]);

  if (hospRes.error || casesRes.error) {
    return secureJson(
      { error: "Failed to read cloud state", configured: true },
      { status: 500 }
    );
  }

  return secureJson({
    configured: true,
    hospitals: hospRes.data ?? [],
    cases: casesRes.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:cases:post", 40, 60_000);
  if (limited) return limited;

  if (!hasServiceRoleKey()) {
    return secureJson(
      {
        configured: false,
        error: "Cloud writes require SUPABASE_SERVICE_ROLE_KEY on the server.",
      },
      { status: 503 }
    );
  }

  const body = await readJsonWithLimit(req, 32_000);
  if (!body.ok) return body.response;

  const parsed = CaseUpsertSchema.safeParse(body.data);
  if (!parsed.success) {
    return secureJson(
      {
        error: "Invalid case payload",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const c = parsed.data;
  if (!isValidKanpurCoord(c.lat, c.lng)) {
    return secureJson(
      { error: "Coordinates outside Kanpur bounds", code: "INVALID_COORDS" },
      { status: 400 }
    );
  }

  const sb = getServerSupabase();
  if (!sb) {
    return secureJson({ error: "Supabase unavailable" }, { status: 503 });
  }

  const { error } = await sb.from("rescue_cases").upsert(
    {
      tag_id: c.tagId.toUpperCase(),
      triage: c.triage,
      status: c.status,
      alert_version: c.alertVersion,
      requires_fresh_ack: c.requiresFreshAck,
      assigned_hospital_id: c.assignedHospitalId,
      recommended_hospital_id: c.recommendedHospitalId,
      lat: c.lat,
      lng: c.lng,
      gps_accuracy_m: c.accuracyM,
      gps_source: c.source,
      landmark: sanitizeUserText(c.landmark, 160),
      consciousness: sanitizeUserText(c.consciousness, 40),
      arrived_hospital: c.arrivedHospital ? sanitizeUserText(c.arrivedHospital, 120) : null,
      arrived_confirmed_by: c.arrivedConfirmedBy
        ? sanitizeUserText(c.arrivedConfirmedBy, 80)
        : null,
    },
    { onConflict: "tag_id" }
  );

  if (error) {
    return secureJson({ error: "Failed to persist case" }, { status: 500 });
  }

  return secureJson({ ok: true, tagId: c.tagId.toUpperCase() });
}
