import { NextRequest } from "next/server";
import { requireDemoPasscode } from "@/lib/security/demo-passcode";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import { verifyVaultAccess } from "@/lib/security/auth-guard";
import { ReunifyRequestSchema } from "@/lib/agent/schemas";
import { runDraftReunificationQuery } from "@/lib/agent/tools";
import { persistIdAuditSafe } from "@/lib/agent/supabase-server";

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:agent:reunify", 20, 60_000);
  if (limited) return limited;

  const denied = requireDemoPasscode(req);
  if (denied) return denied;

  const body = await readJsonWithLimit(req, 64_000);
  if (!body.ok) return body.response;

  const parsed = ReunifyRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return secureJson(
      {
        error: "Invalid reunification query or unauthorized role",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const auth = await verifyVaultAccess(req, parsed.data.actorRole);
  if (!auth.ok) {
    return secureJson(
      { error: auth.error, code: auth.code },
      { status: auth.status }
    );
  }

  const result = runDraftReunificationQuery({
    ...parsed.data,
    actorRole: auth.actorRole,
  });

  // Append-only Restricted ID Vault access audit
  await persistIdAuditSafe({
    tagId: parsed.data.tagId,
    actorRole: auth.actorRole,
    actorName: parsed.data.actorName,
    reason: parsed.data.reason,
  });

  return secureJson({ ...result, authMode: auth.authMode });
}
