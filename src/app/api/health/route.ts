import { secureJson } from "@/lib/security/rate-limit";
import { getGeminiKeyPool } from "@/lib/security/gemini-keys";

export async function GET() {
  const keyPoolCount = getGeminiKeyPool().length;
  const geminiKey = keyPoolCount > 0;
  const sarvamKey = Boolean(process.env.SARVAM_API_KEY);
  const supabaseUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseAnon = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const geminiModel = process.env.GEMINI_MODEL || "gemini-3-flash-preview";

  return secureJson({
    ok: true,
    checkedAt: new Date().toISOString(),
    orchestrator: {
      engine: geminiKey ? `gemini:${geminiModel}` : "deterministic_orchestrator",
      maxTurns: 4,
      registeredTools: [
        "assess_red_flags",
        "score_hospitals_traffic",
        "plan_reroute",
        "verify_qr_handoff",
        "check_status_evidence",
        "draft_reunification_query",
      ],
      security: {
        schemaValidation: "zod",
        rateLimiting: "sliding_window_per_ip",
        promptInjectionFilter: true,
        bilingualNegationGuard: true,
        idVaultRbacCheck: true,
        nonDiagnosticSanitizer: true,
      },
    },
    services: {
      gemini: {
        configured: geminiKey,
        model: geminiModel,
        keyPoolSize: keyPoolCount,
        mode: geminiKey ? "live_api" : "deterministic_fallback",
      },
      sarvam: {
        configured: sarvamKey,
        sttModel: "saaras:v4",
        ttsModel: "bulbul:v4-flash",
        sttLanguages: 23,
        ttsLanguages: 11,
        mode: sarvamKey ? "live_api" : "web_speech_fallback",
      },
      supabase: {
        configured: supabaseUrl && supabaseAnon,
        mode: supabaseUrl && supabaseAnon ? "realtime_db" : "local_cross_tab_sync",
      },
    },
  });
}
