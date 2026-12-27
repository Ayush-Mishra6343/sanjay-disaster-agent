/**
 * Server-side cloud persistence endpoint for operational disaster-response records.
 * Security invariants:
 * - Requires a verified staff session before accessing the server-side Supabase client.
 * - Never returns or mutates Restricted ID Vault tables (`id_traits`, `id_access_audit`).
 * - Validates coordinates stay inside Kanpur bounds and caps payload size & rate.
 * - Accepts single-case upsert (backwards-compatible) OR `{ cases, hospitals }` batch upsert.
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

const CASE_ROLES = new Set(["responder", "er_staff", "command_admin"]);

async function requireCaseAccess(req: NextRequest) {
  const token = req.headers.get("authorization")?.match(/^Bearer[ \t]+(\S+)$/i)?.[1];
  if (!token) {
    return { response: secureJson({ error: "Staff sign-in required.", code: "UNAUTHORIZED" }, { status: 401 }) };
  }

  const client = getServerSupabase();
  if (!client) {
    return { response: secureJson({ error: "Case storage unavailable." }, { status: 503 }) };
  }

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    return { response: secureJson({ error: "Invalid or expired staff session.", code: "UNAUTHORIZED" }, { status: 401 }) };
  }
  const role = String(data.user.app_metadata?.role ?? "");
  if (!CASE_ROLES.has(role)) {
    return { response: secureJson({ error: "Case access requires a staff role.", code: "FORBIDDEN" }, { status: 403 }) };
  }

  return { client, role };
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

  const access = await requireCaseAccess(req);
  if (access.response) return access.response;
  const sb = access.client;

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

  const access = await requireCaseAccess(req);
  if (access.response) return access.response;
  const sb = access.client;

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

  if (hospitalList.length > 0 && access.role === "responder") {
    return secureJson(
      { error: "Hospital updates require ER or command staff.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  for (const c of caseList) {
    if (c.status === "ARRIVED_QR_VERIFIED") {
      return secureJson(
        { error: "Use the hospital QR handoff to confirm arrival.", code: "QR_VERIFICATION_REQUIRED" },
        { status: 409 },
      );
    }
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

  let updatedCases = 0;
  for (const c of caseList) {
    const tagId = c.tagId.toUpperCase();
    const changes = {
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
    };
    const updated = await sb.from("rescue_cases")
      .update(changes)
      .eq("tag_id", tagId)
      .lte("alert_version", c.alertVersion)
      .neq("status", "ARRIVED_QR_VERIFIED")
      .select("tag_id")
      .maybeSingle();

    if (updated.error) {
      return secureJson({ error: "Failed to persist case" }, { status: 500 });
    }
    if (!updated.data) {
      const inserted = await sb.from("rescue_cases").insert({ tag_id: tagId, ...changes });
      if (inserted.error?.code === "23505") {
        if (isBatch) continue;
        return secureJson(
          { error: "The case already exists or changed during the request. Refresh it before retrying.", code: "CASE_CONFLICT" },
          { status: 409 }
        );
      }
      if (inserted.error) {
        return secureJson({ error: "Failed to persist case" }, { status: 500 });
      }
    }
    updatedCases++;
  }

  if (!isBatch) return secureJson({ ok: true, tagId: caseList[0].tagId.toUpperCase() });

  return secureJson({
    ok: true,
    updatedCases,
    updatedHospitals: hospitalList.length,
  });
}
