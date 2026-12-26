/**
 * Restricted ID Vault Authorization Guard.
 * - Production strict mode (SANJAY_ENFORCE_AUTH=true):
 *   fails closed with 503 AUTH_UNAVAILABLE if Supabase verifier is unconfigured;
 *   otherwise verifies signed Supabase JWT Bearer token and checks app_metadata.role.
 * - Local demo mode (SANJAY_ENFORCE_AUTH != "true"):
 *   allows validated RBAC enum roles while explicitly disclosing `demo_rbac_unverified`.
 */

import { NextRequest } from "next/server";
import { getServerSupabase } from "../agent/supabase-server";

const ALLOWED_VAULT_ROLES = new Set([
  "police_liaison",
  "er_id_liaison",
  "command_admin",
]);

export type VaultAuthResult =
  | { ok: true; authMode: "supabase_jwt_verified" | "demo_rbac_unverified"; actorRole: string }
  | {
      ok: false;
      status: 401 | 403 | 503;
      error: string;
      code: "UNAUTHORIZED" | "FORBIDDEN" | "AUTH_UNAVAILABLE";
    };

export async function verifyVaultAccess(
  req: NextRequest,
  requestedRole: string
): Promise<VaultAuthResult> {
  const enforce = process.env.SANJAY_ENFORCE_AUTH === "true";

  if (enforce) {
    const sb = getServerSupabase();
    if (!sb) {
      return {
        ok: false,
        status: 503,
        code: "AUTH_UNAVAILABLE",
        error: "Strict auth enabled but Supabase JWT verifier is not configured.",
      };
    }

    const header = req.headers.get("authorization") || "";
    const match = header.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      return {
        ok: false,
        status: 401,
        error: "Missing Bearer token for Restricted ID Vault access.",
        code: "UNAUTHORIZED",
      };
    }

    const { data, error } = await sb.auth.getUser(match[1]);
    if (error || !data?.user) {
      return {
        ok: false,
        status: 401,
        error: "Invalid or expired session token.",
        code: "UNAUTHORIZED",
      };
    }

    const role = String(data.user.app_metadata?.role ?? "");
    if (!ALLOWED_VAULT_ROLES.has(role)) {
      return {
        ok: false,
        status: 403,
        error: "Insufficient role for Restricted ID Vault access.",
        code: "FORBIDDEN",
      };
    }

    return { ok: true, authMode: "supabase_jwt_verified", actorRole: role };
  }

  if (!ALLOWED_VAULT_ROLES.has(requestedRole)) {
    return {
      ok: false,
      status: 403,
      error: "Unauthorized role for Restricted ID Vault.",
      code: "FORBIDDEN",
    };
  }

  return { ok: true, authMode: "demo_rbac_unverified", actorRole: requestedRole };
}
