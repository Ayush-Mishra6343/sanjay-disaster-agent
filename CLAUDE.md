# SANJAY — Agent & Engineering Guardrails

Disaster-response multilingual agent for Cosmicraft Hackathon.
**"Every rescue deserves a record."**

## Behavioral Guardrails (adapted from andrej-karpathy-skills)
1. **Think before coding** — State assumptions explicitly. Ask when ambiguous. Never guess clinical/medical logic silently.
2. **Simplicity first** — Minimum code that solves the problem. No speculative abstractions, no unused config knobs.
3. **Surgical changes** — Touch only what is needed. Every changed line must trace to the task. Clean up orphans you introduce.
4. **Goal-driven execution** — Define a verifiable check (`npm run build`, typecheck, rendered check) and loop until verified.

## Product & Clinical Safety Invariants (NEVER VIOLATE)
- **Provenance on every field**: `AI_VISION` | `VOICE_RESPONDER` | `MEDIC_CONFIRMED` | `QR_VERIFIED`. AI drafts are always `UNVERIFIED` until human confirmation.
- **No autonomous diagnosis**: Vision never declares internal injury severity or definitive identity matches.
- **Strict data-plane separation**: Clinical ER feed (`cases`, `clinical_observations`, `alerts`) is strictly separated from the Restricted ID Vault (`id_traits`: tattoos, scars, birthmarks, watch, clothing) which logs every read in `id_access_audit`.
- **START Triage accessibility**: Never encode status with color alone. Always combine color + shape/icon + uppercase text label with WCAG AAA contrast.
- **Zero AI-slop UI**: Flat matte surfaces, 1px hairline borders, no neon teal/lime, no gradients/glassmorphism, no nested card-inside-card stacks. Use `shadcn/ui` + `Radix` + `MapLibre GL` + `IBM Plex Mono (tabular-nums)`.

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS v4
- UI: Radix UI (`shadcn/ui` pattern), `lucide-react`, `sonner`, `cmdk`, `react-resizable-panels`, `motion`
- Maps: `maplibre-gl` (`mapcn` token pattern)
- Voice: Sarvam AI (`saaras:v4` with `mode="codemix"` + keyterm prompting, `bulbul:v4-flash`)
- DB: Supabase PostgreSQL + Realtime (with local fallback for offline/demo resilience)
- QR: `qrcode.react`
