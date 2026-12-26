import { NextRequest } from "next/server";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import { VerifyQrRequestSchema } from "@/lib/agent/schemas";
import { runVerifyQrHandoff } from "@/lib/agent/tools";
import { persistAgentTraceSafe } from "@/lib/agent/supabase-server";

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:agent:verify-qr", 40, 60_000);
  if (limited) return limited;

  const body = await readJsonWithLimit(req, 32_000);
  if (!body.ok) return body.response;

  const parsed = VerifyQrRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return secureJson(
      {
        error: "Invalid QR verification request",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const result = runVerifyQrHandoff(parsed.data);

  await persistAgentTraceSafe({
    tagId: parsed.data.expectedTagId,
    stepType: "QR_CHECK",
    summary: result.message,
    evidenceRef: result.evidenceRef,
  });

  return secureJson(result, { status: result.ok ? 200 : 409 });
}
