/**
 * Server-side cloud persistence endpoint for operational disaster-response records.
 * Security invariants:
 * - Requires SUPABASE_SERVICE_ROLE_KEY on the server (never exposes DB writes to anon key).
 * - Never returns or mutates Restricted ID Vault tables (`id_traits`, `id_access_audit`).
 * - Validates coordinates stay inside Kanpur bounds and caps payload size & rate.
 * - Accepts single-case upsert (backwards-compatible) OR `{ cases, hospitals }` batch upsert.
 */

import { NextRequest } from "next/server";
import { requireDemoPasscode } from "@/lib/security/demo-passcode";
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

const HospitalUpsertSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(120),
  shortName: z.string().trim().min(1).max(40),
  lat: z.number().finite(),
  lng: z.number().finite(),
  traumaBeds: z.number().int().min(0).max(500),
  icuFull: z.boolean(),
  status: z.enum(["AVAILABLE", "PENDING", "DECLINED", "ACCEPTED", "REROUTED"]),
  declineReason: z.string().trim().max(160).nullable().optional(),
  etaMinutes: z.number().int().min(0).max(300),
  trafficStatus: z.enum(["CLEAR", "MODERATE", "HEAVY", "BLOCKED"]).default("CLEAR"),
  trafficDelayMin: z.number().int().min(0).max(180).default(0),
  corridorName: z.string().trim().max(80).nullable().optional(),
});

const BatchUpsertSchema = z.object({
  cases: z.array(CaseUpsertSchema).max(50).optional(),
  hospitals: z.array(HospitalUpsertSchema).max(20).optional(),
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

  const denied = requireDemoPasscode(req);
  if (denied) return denied;

  if (!hasServiceRoleKey()) {
    return secureJson(
      {
        configured: false,
        error: "Cloud writes require SUPABASE_SERVICE_ROLE_KEY on the server.",
      },
      { status: 503 }
    );
  }

  const body = await readJsonWithLimit(req, 64_000);
  if (!body.ok) return body.response;

  const isBatch =
    body.data &&
    typeof body.data === "object" &&
    ("cases" in (body.data as Record<string, unknown>) ||
      "hospitals" in (body.data as Record<string, unknown>));

  let caseList: z.infer<typeof CaseUpsertSchema>[] = [];
  let hospitalList: z.infer<typeof HospitalUpsertSchema>[] = [];

  if (isBatch) {
    const parsedBatch = BatchUpsertSchema.safeParse(body.data);
    if (!parsedBatch.success) {
      return secureJson(
        {
          error: "Invalid cloud sync payload",
          code: "VALIDATION_ERROR",
          issues: parsedBatch.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }
    caseList = parsedBatch.data.cases ?? [];
    hospitalList = parsedBatch.data.hospitals ?? [];
  } else {
    const parsedSingle = CaseUpsertSchema.safeParse(body.data);
    if (!parsedSingle.success) {
      return secureJson(
        {
          error: "Invalid case payload",
          code: "VALIDATION_ERROR",
          issues: parsedSingle.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }
    caseList = [parsedSingle.data];
  }

  for (const c of caseList) {
    if (!isValidKanpurCoord(c.lat, c.lng)) {
      return secureJson(
        { error: `Coordinates outside Kanpur bounds for ${c.tagId}`, code: "INVALID_COORDS" },
        { status: 400 }
      );
    }
  }
  for (const h of hospitalList) {
    if (!isValidKanpurCoord(h.lat, h.lng)) {
      return secureJson(
        { error: `Coordinates outside Kanpur bounds for ${h.id}`, code: "INVALID_COORDS" },
        { status: 400 }
      );
    }
  }

  const sb = getServerSupabase();
  if (!sb) {
    return secureJson({ error: "Supabase unavailable" }, { status: 503 });
  }

  if (hospitalList.length > 0) {
    const { error: hErr } = await sb.from("hospitals").upsert(
      hospitalList.map((h) => ({
        id: h.id,
        name: sanitizeUserText(h.name, 120),
        short_name: sanitizeUserText(h.shortName, 40),
        lat: h.lat,
        lng: h.lng,
        trauma_beds_available: h.traumaBeds,
        icu_full: h.icuFull,
        status: h.status,
        decline_reason: h.declineReason ? sanitizeUserText(h.declineReason, 160) : null,
        eta_minutes: h.etaMinutes,
        traffic_status: h.trafficStatus,
        traffic_delay_min: h.trafficDelayMin,
        corridor_name: h.corridorName ? sanitizeUserText(h.corridorName, 80) : null,
      })),
      { onConflict: "id" }
    );
    if (hErr) {
      return secureJson({ error: "Failed to persist hospitals" }, { status: 500 });
    }
  }

  let skippedArrived = 0;
  if (caseList.length > 0) {
    // Protect completed QR-verified arrivals from being overwritten or regressed by stale batch syncs
    const tagIds = caseList.map((c) => c.tagId.toUpperCase());
    const { data: existingRows } = await sb
      .from("rescue_cases")
      .select("tag_id,status")
      .in("tag_id", tagIds);
    const verifiedSet = new Set(
      (existingRows ?? [])
        .filter((row) => row.status === "ARRIVED_QR_VERIFIED")
        .map((row) => String(row.tag_id).toUpperCase())
    );
    const safeCases = caseList.filter((c) => {
      if (verifiedSet.has(c.tagId.toUpperCase()) && c.status !== "ARRIVED_QR_VERIFIED") {
        skippedArrived += 1;
        return false;
      }
      return true;
    });

    if (safeCases.length > 0) {
      const { error: cErr } = await sb.from("rescue_cases").upsert(
        safeCases.map((c) => ({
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
        })),
        { onConflict: "tag_id" }
      );
      if (cErr) {
        return secureJson({ error: "Failed to persist cases" }, { status: 500 });
      }
    }
  }

  return secureJson({
    ok: true,
    updatedCases: caseList.length - skippedArrived,
    skippedArrived,
    updatedHospitals: hospitalList.length,
  });
}
