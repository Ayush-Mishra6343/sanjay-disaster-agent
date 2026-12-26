# SANJAY — ChatGPT / Codex Coordination Handoff

**GitHub Repo:** `https://github.com/Ayush-Mishra6343/sanjay-disaster-agent`  
**Branch:** `master` (latest pushed commit: `b0a377b` + this handoff doc)  
**Hackathon:** Cosmicraft 30-Hour AI Agent Hackathon (₹25k Winner + ₹10k Best UI/UX)

## What Is Already Done & Live Locally (`http://localhost:3000`)

- **All 4 core integrations are wired & verified live:**
  - **Gemini Vision + Agent Orchestrator** (`gemini-3-flash-preview`, 13-key failover pool in `.env.local`, `maxDuration = 60`)
  - **Sarvam AI Multilingual Voice** (`saaras:v4` STT with codec-strip fix for Chrome/Edge `audio/webm;codecs=opus` + `bulbul:v4-flash` TTS + backup key failover)
  - **MapLibre GL 3D + CartoDB Dark Matter + OSRM Street Routing** (dynamic `protomaps`/`buildings` + `openmaptiles`/`building` extrusion, central Kanpur OSM coordinates, 5 real hospitals)
  - **Supabase (`atbyhzdghtdfluxllpgn`)** — URL + publishable key configured in `.env.local`; redacted Realtime Broadcast sync active on shared channel `sanjay-ops-live` (strips `idTraits`, `idAuditLog`, and `photoThumb` so Postgres RLS is never bypassed)
- **Pages:**
  - `/` — 3D Kanpur Command OS (`Active Tags`, `+ Add` live tag creation, `All Tags (3D) | Track <id> | 2D Flat`, 5 real Kanpur hospitals, live dossier switching, VoiceBar)
  - `/field` — Zero-click Photo → Auto Person ID → Grouped Injuries → `+ New Person` → Alert Hospital + restored `@mjcdev/react-body-highlighter` 2.15× zoom BodyMap
  - `/hospital` — Incoming trauma feed, patient switcher, traffic corridor simulation, QR Arrival safety gate (`409` shake on wrong tag `SJ-999` / unacked `v2` block)
  - `/family` — Dedicated bilingual Hindi/English Family Help Desk (zero public face photos, ranks durable marks over muddy clothing, submits `INQ-101` inquiry)
  - `/tag` — High-contrast thermal offline wrist tags (`SJ-042` + decoy `SJ-999`)
  - `/command` — Redirects cleanly to `/`
  - `/health` — Live service health, 6 registered tools, 6 security guards
- **Automated Test Suite:** `npm.cmd run test:agent` → **26 passed, 0 failed** (includes clause-scoped negation `'no bleeding, patient is unconscious'`).

## Safe File Split (So Antigravity & GPT/Codex Never Overwrite Each Other)

### Best Tasks for GPT / Codex (Create a branch `codex/<topic>` and open a PR!)
1. **Mobile `390×844` `/` & `/hospital` polish** (`src/app/page.tsx`, `src/components/ops-map.tsx`):
   - Make `SJ-042 · Dossier` mobile drawer toggle visibly crisp on `390×844`.
   - Ensure `Fortune · 14m · 5b`, `Regency Hosp · 11m · 4b`, and `SJ-043` never hide behind the left `Active Tags` card or bottom `VoiceBar` at `1280×800` `All Tags (3D)`.
   - Add a subtle toast bottom-offset or top-right position so toasts don't cover the `All Tags (3D) / Track / 2D Flat` toggle.
2. **Real PostgreSQL Read/Write Verification + Migrations** (`supabase/schema.sql`, `src/lib/sanjay-sync.ts`):
   - Confirm `supabase/schema.sql` runs cleanly in Supabase SQL Editor and add a clean seed/reset SQL helper.
   - Keep `id_traits` and `id_access_audit` strictly locked against `anon`.
3. **3-Minute Cosmicraft Pitch Deck & Judge Demo Script** (`docs/PITCH_SCRIPT.md`):
   - Emotional opening hook, exact timed demo beats (`SJ-042` + `+ New Person` `SJ-044` → `Madhuraj` declines → reroute to `LLR Hospital` → voice `'no bleeding, patient is unconscious'` → scan decoy `SJ-999` → scan real `SJ-042` → `/family` search).
4. **Unused Dependency Cleanup** (`package.json`):
   - Safely remove unused `@tanstack/react-table`, `@radix-ui/react-separator`, `@radix-ui/react-switch` after confirming zero imports.

### Antigravity Owns (Don't edit without syncing)
- `.env.local` (NEVER commit secrets!)
- `src/app/api/voice/**`, `src/app/api/vision/route.ts`, `src/lib/security/gemini-keys.ts`
- Running local dev/prod server, live browser visual QA screenshots, and Vercel env var rollout.

## Critical Guardrails (Do Not Break)
- **NEVER commit `.env.local` or print raw API keys.**
- **NEVER drop `idTraits`/`idAuditLog` redaction** from unauthenticated Supabase Broadcast (`src/lib/sanjay-sync.ts`).
- **NEVER coerce `triage === null` silently to `RED`.**
- **NEVER declare definitive identity or autonomous internal-injury diagnoses.**
- **Always run before pushing:** `npm run typecheck && npm run build` (and `npm run test:agent` against running server).
