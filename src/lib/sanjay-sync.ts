/**
 * Cross-device Supabase Realtime sync helpers aligned strictly with supabase/schema.sql.
 * Gracefully no-ops in local-only mode when Supabase env vars are unset.
 */

import type {
  CaseStatus,
  ClinicalObservation,
  GpsSource,
  Hospital,
  RescueCase,
  TriageLevel,
} from "./sanjay-types";
import { getBrowserSupabase, isSupabaseConfigured } from "./supabase-client";

export interface SyncHandlers {
  onCaseChange?: (payload: Record<string, unknown>) => void;
  onHospitalChange?: (payload: Record<string, unknown>) => void;
  onObservationInsert?: (payload: Record<string, unknown>) => void;
  onTraceInsert?: (payload: Record<string, unknown>) => void;
}

export function subscribeToCaseSync(
  tagId: string,
  handlers: SyncHandlers
): () => void {
  const sb = getBrowserSupabase();
  if (!sb || !isSupabaseConfigured()) return () => {};

  const channel = sb
    .channel(`sanjay-case-${tagId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "rescue_cases", filter: `tag_id=eq.${tagId}` },
      (p) => handlers.onCaseChange?.((p.new ?? {}) as Record<string, unknown>)
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "hospitals" },
      (p) => handlers.onHospitalChange?.((p.new ?? {}) as Record<string, unknown>)
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "clinical_observations" },
      (p) => handlers.onObservationInsert?.((p.new ?? {}) as Record<string, unknown>)
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "agent_traces" },
      (p) => handlers.onTraceInsert?.((p.new ?? {}) as Record<string, unknown>)
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}

/**
 * Lightweight cross-device Supabase Realtime Broadcast channel.
 * Security invariant: strips clinicalObservations, idTraits, idAuditLog, photoThumb,
 * personProfile, traces, publicMatchTokens, coordinates/landmarks, activeTagId,
 * and familyInquiries from unauthenticated anon broadcast packets.
 * Uses monotonic `sentAt` to prevent stale overwrites.
 */
export interface BroadcastCaseSummary {
  tagId: string;
  triage: TriageLevel;
  status: CaseStatus;
  priorStatus?: CaseStatus | null;
  alertVersion: number;
  requiresFreshAck: boolean;
  assignedHospitalId: string | null;
  recommendedHospitalId: string | null;
  location: { source: GpsSource };
  lastUpdatedAt: string;
}

export type RedactedRescueCase = BroadcastCaseSummary;

export interface LiveStateEnvelope {
  senderId: string;
  sentAt: number;
  cases: BroadcastCaseSummary[];
  hospitals: Hospital[];
}

export function redactCasesForBroadcast(cases: RescueCase[]): BroadcastCaseSummary[] {
  return cases.map((c) => ({
    tagId: c.tagId,
    triage: c.triage,
    status: c.status,
    priorStatus: c.status === "DETERIORATION_UPDATE" ? c.priorStatus : undefined,
    alertVersion: c.alertVersion,
    requiresFreshAck: c.requiresFreshAck,
    assignedHospitalId: c.assignedHospitalId,
    recommendedHospitalId: c.recommendedHospitalId,
    location: { source: c.location.source },
    lastUpdatedAt: c.lastUpdatedAt,
  }));
}

export function createBroadcastSync(
  channelName: string,
  onRemoteState: (env: LiveStateEnvelope) => void
): {
  publish: (env: LiveStateEnvelope) => void;
  close: () => void;
  active: boolean;
} {
  const sb = getBrowserSupabase();
  if (!sb || !isSupabaseConfigured()) {
    return { publish: () => {}, close: () => {}, active: false };
  }

  let lastRemoteTs = 0;
  const channel = sb.channel(channelName, {
    config: { broadcast: { self: false } },
  });

  channel
    .on("broadcast", { event: "state_sync" }, (msg) => {
      const payload = msg?.payload as LiveStateEnvelope | undefined;
      if (
        payload &&
        typeof payload.sentAt === "number" &&
        payload.sentAt > lastRemoteTs &&
        Array.isArray(payload.cases) &&
        payload.cases.length > 0 &&
        Array.isArray(payload.hospitals)
      ) {
        lastRemoteTs = payload.sentAt;
        onRemoteState(payload);
      }
    })
    .subscribe();

  return {
    active: true,
    publish: (env: LiveStateEnvelope) => {
      void channel.send({
        type: "broadcast",
        event: "state_sync",
        payload: env,
      });
    },
    close: () => {
      void sb.removeChannel(channel);
    },
  };
}

export function subscribeToCloudPulse(
  channelName: string,
  onPulse: (senderId: string) => void
): {
  notify: (senderId: string) => void;
  close: () => void;
} {
  const sb = getBrowserSupabase();
  if (!sb || !isSupabaseConfigured()) {
    return { notify: () => {}, close: () => {} };
  }

  const channel = sb.channel(`${channelName}-pulse`, {
    config: { broadcast: { self: false } },
  });

  channel
    .on("broadcast", { event: "cloud_updated" }, (msg) => {
      const senderId = String((msg?.payload as { senderId?: string } | undefined)?.senderId ?? "");
      onPulse(senderId);
    })
    .subscribe();

  return {
    notify: (senderId: string) => {
      void channel.send({
        type: "broadcast",
        event: "cloud_updated",
        payload: { senderId, at: Date.now() },
      });
    },
    close: () => {
      void sb.removeChannel(channel);
    },
  };
}

export async function pushHospitalUpdate(
  h: Hospital
): Promise<{ ok: boolean; mode: "supabase" | "local_only" }> {
  const sb = getBrowserSupabase();
  if (!sb) return { ok: true, mode: "local_only" };
  try {
    const { error } = await sb
      .from("hospitals")
      .update({
        trauma_beds_available: h.traumaBeds,
        icu_full: h.icuFull,
        status: h.status,
        decline_reason: h.declineReason ?? null,
        eta_minutes: h.etaMinutes,
      })
      .eq("id", h.id);
    return { ok: !error, mode: "supabase" };
  } catch {
    return { ok: false, mode: "supabase" };
  }
}

export async function pushCaseStatus(
  tagId: string,
  patch: Partial<
    Pick<
      RescueCase,
      | "triage"
      | "status"
      | "alertVersion"
      | "requiresFreshAck"
      | "assignedHospitalId"
      | "recommendedHospitalId"
      | "consciousness"
      | "arrivedHospital"
      | "arrivedConfirmedBy"
    >
  >
): Promise<{ ok: boolean; mode: "supabase" | "local_only" }> {
  const sb = getBrowserSupabase();
  if (!sb) return { ok: true, mode: "local_only" };
  try {
    const row: Record<string, unknown> = {};
    if (patch.triage !== undefined) row.triage = patch.triage;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.alertVersion !== undefined) row.alert_version = patch.alertVersion;
    if (patch.requiresFreshAck !== undefined) row.requires_fresh_ack = patch.requiresFreshAck;
    if (patch.assignedHospitalId !== undefined) row.assigned_hospital_id = patch.assignedHospitalId;
    if (patch.recommendedHospitalId !== undefined)
      row.recommended_hospital_id = patch.recommendedHospitalId;
    if (patch.consciousness !== undefined) row.consciousness = patch.consciousness;
    if (patch.arrivedHospital !== undefined) row.arrived_hospital = patch.arrivedHospital;
    if (patch.arrivedConfirmedBy !== undefined) row.arrived_confirmed_by = patch.arrivedConfirmedBy;

    const { error } = await sb.from("rescue_cases").update(row).eq("tag_id", tagId);
    return { ok: !error, mode: "supabase" };
  } catch {
    return { ok: false, mode: "supabase" };
  }
}

export async function pushObservation(
  tagId: string,
  obs: ClinicalObservation
): Promise<{ ok: boolean; mode: "supabase" | "local_only" }> {
  const sb = getBrowserSupabase();
  if (!sb) return { ok: true, mode: "local_only" };
  try {
    const { data: caseRow } = await sb
      .from("rescue_cases")
      .select("id")
      .eq("tag_id", tagId)
      .maybeSingle();
    if (!caseRow?.id) return { ok: false, mode: "supabase" };

    const { error } = await sb.from("clinical_observations").insert({
      case_id: caseRow.id,
      body_zone: obs.bodyZone,
      label: obs.label,
      severity_flag: obs.severityFlag,
      notes: obs.notes,
      source: obs.source,
      verified: obs.verified,
      verified_by: obs.verifiedBy ?? null,
      alert_version: obs.alertVersion,
    });
    return { ok: !error, mode: "supabase" };
  } catch {
    return { ok: false, mode: "supabase" };
  }
}
