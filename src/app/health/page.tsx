"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Cpu,
  ShieldCheck,
  Wrench,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSanjay } from "@/lib/sanjay-store";

interface HealthPayload {
  checkedAt: string;
  orchestrator?: {
    engine: string;
    maxTurns: number;
    registeredTools: string[];
    security: Record<string, string | boolean>;
  };
  services: {
    gemini: { configured: boolean; model: string; mode: string };
    sarvam: { configured: boolean; sttModel: string; ttsModel: string; sttLanguages?: number; ttsLanguages?: number; mode: string };
    supabase: { configured: boolean; mode: string };
  };
}

interface AgentTestResult {
  engine: string;
  liveModel: boolean;
  totalLatencyMs: number;
  recommendedHospital?: { name: string; effectiveEta: number } | null;
  reasoning: string;
  trace: {
    stepIndex: number;
    tool: string;
    executor: string;
    summary: string;
    evidenceRef: string;
    latencyMs: number;
  }[];
}

export default function SystemHealthPage() {
  const { hospitals, activeCase, darkMode } = useSanjay();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [agentRes, setAgentRes] = useState<AgentTestResult | null>(null);
  const [testingAgent, setTestingAgent] = useState(false);

  const loadHealth = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health");
      setHealth(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const testAgent = async () => {
    setTestingAgent(true);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: "score_and_route",
          tagId: activeCase.tagId,
          triage: activeCase.triage,
          status: activeCase.status,
          consciousness: activeCase.consciousness,
          redFlags: activeCase.clinicalObservations
            .filter((o) => o.severityFlag === "RED_FLAG")
            .map((o) => o.label),
          hospitals: hospitals.map((h) => ({
            id: h.id,
            name: h.name,
            shortName: h.shortName,
            traumaBeds: h.traumaBeds,
            icuFull: h.icuFull,
            etaMinutes: h.etaMinutes,
            status: h.status,
            trafficStatus: h.trafficStatus ?? "CLEAR",
            trafficDelayMin: h.trafficDelayMin ?? 0,
            corridorName: h.corridorName,
          })),
        }),
      });
      setAgentRes((await res.json()) as AgentTestResult);
    } finally {
      setTestingAgent(false);
    }
  };

  return (
    <div className="relative flex-1 w-full overflow-x-hidden">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div
          className="aura-breathe absolute -top-24 left-1/4 h-[420px] w-[420px] rounded-full blur-[100px]"
          style={{
            backgroundColor: darkMode ? "rgba(37, 99, 235, 0.16)" : "rgba(59, 130, 246, 0.12)",
          }}
        />
        <div
          className="aura-breathe absolute bottom-0 right-1/4 h-[400px] w-[400px] rounded-full blur-[100px]"
          style={{
            backgroundColor: darkMode ? "rgba(16, 185, 129, 0.13)" : "rgba(16, 185, 129, 0.1)",
            animationDelay: "3s",
          }}
        />
      </div>

      <div className="w-full max-w-5xl mx-auto px-4 lg:px-6 pt-4 pb-24 sm:pb-14 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">System Health & Agent Orchestrator</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Drop API keys into <code className="font-mono-nums">.env.local</code> and refresh to
              activate live Gemini, Sarvam, and Supabase connections.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="rounded-full bg-[var(--bg-surface-elevated)]"
            onClick={() => void loadHealth()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {/* Connected External APIs */}
        {health && (
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="surface-panel rounded-2xl divide-y divide-[var(--border-hairline)] overflow-hidden"
          >
            {[
              {
                name: "Google Gemini (Vision + Multi-Turn Agent)",
                configured: health.services.gemini.configured,
                detail: `Model: ${health.services.gemini.model} · Mode: ${health.services.gemini.mode}`,
                env: "GEMINI_API_KEY",
              },
              {
                name: "Sarvam AI (Multilingual STT + TTS)",
                configured: health.services.sarvam.configured,
                detail: `${health.services.sarvam.sttModel} (${health.services.sarvam.sttLanguages ?? 23} STT · codemix) · ${health.services.sarvam.ttsModel} (${health.services.sarvam.ttsLanguages ?? 11} TTS Indian languages)`,
                env: "SARVAM_API_KEY",
              },
              {
                name: "Supabase (PostgreSQL + Realtime + RLS)",
                configured: health.services.supabase.configured,
                detail: `Mode: ${health.services.supabase.mode}`,
                env: "NEXT_PUBLIC_SUPABASE_URL + ANON_KEY",
              },
              {
                name: "MapLibre GL + OSRM Street Routing",
                configured: true,
                detail: "CartoDB basemaps + keyless OpenStreetMap driving corridors (arc fallback)",
                env: "",
              },
            ].map((s) => (
              <div key={s.name} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold">{s.name}</div>
                  <div className="font-mono-nums text-[11px] text-[var(--text-muted)]">
                    {s.detail}
                  </div>
                </div>
                <Badge variant={s.configured ? "green" : "amber"}>
                  {s.configured ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" />
                      Connected
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3 w-3" />
                      Needs {s.env}
                    </>
                  )}
                </Badge>
              </div>
            ))}
          </motion.section>
        )}

        {/* Registered Agent Tools & Security Guardrails */}
        {health?.orchestrator && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="surface-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wrench className="h-4 w-4 text-[var(--accent-ops)]" />
                  Registered Tools ({health.orchestrator.registeredTools.length})
                </div>
                <span className="font-mono-nums text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                  max {health.orchestrator.maxTurns} turns
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {health.orchestrator.registeredTools.map((tool) => (
                  <span
                    key={tool}
                    style={{ backgroundColor: "var(--bg-card-inner)" }}
                    className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 font-mono-nums text-[11px] text-[var(--text-primary)]"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            </section>

            <section className="surface-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-[var(--triage-green)]" />
                Active Security & Clinical Guards
              </div>
              <div className="grid grid-cols-1 gap-2">
                {Object.entries(health.orchestrator.security).map(([k, v]) => (
                  <div
                    key={k}
                    style={{ backgroundColor: "var(--bg-card-inner)" }}
                    className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 flex items-center justify-between gap-3 text-[11px]"
                  >
                    <span className="text-[var(--text-secondary)]">{k}</span>
                    <span className="font-mono-nums font-semibold text-[var(--triage-green)] shrink-0">
                      {typeof v === "boolean" ? (v ? "ON" : "OFF") : v}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* Live Multi-Step Agent Orchestrator Runner */}
        <section className="surface-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Live Multi-Step Agent Trace Runner</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Executes <code className="font-mono-nums">POST /api/agent</code> against current
                hospital telemetry, traffic delays, and red flags.
              </p>
            </div>
            <Button
              variant="ops"
              size="sm"
              className="rounded-full px-4"
              onClick={() => void testAgent()}
              disabled={testingAgent}
            >
              <Cpu className="h-3.5 w-3.5" />
              {testingAgent ? "Running…" : "Run Orchestrator"}
            </Button>
          </div>

          {agentRes && (
            <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={agentRes.liveModel ? "green" : "ops"}>{agentRes.engine}</Badge>
                <span className="inline-flex items-center gap-1 font-mono-nums text-[11px] text-[var(--text-muted)]">
                  <Clock className="h-3 w-3" />
                  {agentRes.totalLatencyMs}ms total
                </span>
                {agentRes.recommendedHospital && (
                  <span className="font-semibold text-[var(--text-primary)]">
                    → {agentRes.recommendedHospital.name} ({agentRes.recommendedHospital.effectiveEta}m)
                  </span>
                )}
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {agentRes.reasoning}
              </p>

              <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] overflow-hidden">
                {agentRes.trace.map((step) => (
                  <div
                    key={step.stepIndex}
                    style={{ backgroundColor: "var(--bg-card-inner)" }}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-5 w-5 rounded-full bg-[var(--accent-ops-soft)] text-[var(--accent-ops)] font-mono-nums text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                        {step.stepIndex}
                      </span>
                      <span className="font-mono-nums font-semibold text-[var(--text-primary)]">
                        {step.tool}
                      </span>
                      <span className="text-[var(--text-secondary)] truncate">{step.summary}</span>
                    </div>
                    <span className="font-mono-nums text-[10px] text-[var(--text-muted)] shrink-0">
                      {step.latencyMs}ms · {step.executor}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
