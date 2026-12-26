/**
 * Optional server-side Supabase persistence helper.
 * Fails open gracefully (`{ persisted: false }`) when env keys are unset,
 * so local/offline demo runs never crash.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedClient: SupabaseClient | null = null;

export function getServerSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!cachedClient) {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedClient;
}

export async function persistAgentTraceSafe(entry: {
  tagId: string;
  stepType: string;
  summary: string;
  evidenceRef: string;
  reasoning?: string;
  requiresApproval?: boolean;
}): Promise<{ persisted: boolean }> {
  try {
    const sb = getServerSupabase();
    if (!sb) return { persisted: false };
    const { data: row } = await sb
      .from("rescue_cases")
      .select("id")
      .eq("tag_id", entry.tagId)
      .maybeSingle();
    if (!row?.id) return { persisted: false };

    const { error } = await sb.from("agent_traces").insert({
      case_id: row.id,
      step_type: entry.stepType,
      summary: entry.summary.slice(0, 300),
      evidence_ref: entry.evidenceRef.slice(0, 200),
      reasoning: entry.reasoning?.slice(0, 1000) ?? null,
      requires_approval: Boolean(entry.requiresApproval),
    });
    return { persisted: !error };
  } catch {
    return { persisted: false };
  }
}

export async function persistIdAuditSafe(entry: {
  tagId: string;
  actorRole: string;
  actorName: string;
  reason: string;
}): Promise<{ persisted: boolean }> {
  try {
    const sb = getServerSupabase();
    if (!sb) return { persisted: false };
    const { data: row } = await sb
      .from("rescue_cases")
      .select("id")
      .eq("tag_id", entry.tagId)
      .maybeSingle();
    if (!row?.id) return { persisted: false };

    const { error } = await sb.from("id_access_audit").insert({
      case_id: row.id,
      actor_role: entry.actorRole,
      actor_name: entry.actorName.slice(0, 100),
      reason: entry.reason.slice(0, 200),
    });
    return { persisted: !error };
  } catch {
    return { persisted: false };
  }
}
