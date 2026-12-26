import { NextRequest } from "next/server";
import {
  enforceRateLimit,
  readJsonWithLimit,
  secureJson,
} from "@/lib/security/rate-limit";
import { AgentRequestSchema } from "@/lib/agent/schemas";
import { runSanjayAgent } from "@/lib/agent/orchestrator";
import { persistAgentTraceSafe } from "@/lib/agent/supabase-server";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, "api:agent", 30, 60_000);
  if (limited) return limited;

  const body = await readJsonWithLimit(req, 128_000);
  if (!body.ok) return body.response;

  const parsed = AgentRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return secureJson(
      {
        error: "Invalid agent request payload",
        code: "VALIDATION_ERROR",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  try {
    const result = await runSanjayAgent(parsed.data);

    // Await best-effort Supabase trace persistence so serverless runtimes don't abort the write
    await persistAgentTraceSafe({
      tagId: result.tagId,
      stepType: result.goal === "reroute_after_decline" ? "REROUTE" : "HOSPITAL_SCORE",
      summary: `${result.engine}: ${result.recommendedHospital?.shortName ?? "none"} (${result.trace.length} tool steps)`,
      evidenceRef: `[ORCHESTRATOR · ${result.totalLatencyMs}ms]`,
      reasoning: result.reasoning,
      requiresApproval: result.requiresResponderApproval,
    });

    return secureJson(result);
  } catch {
    return secureJson(
      { error: "Agent orchestration error", code: "ORCHESTRATOR_ERROR" },
      { status: 500 }
    );
  }
}
