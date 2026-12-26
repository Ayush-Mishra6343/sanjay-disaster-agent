# SANJAY — Master Build & Multi-Agent Orchestration Plan

**"Every rescue deserves a record."** — Cosmicraft 30-Hour AI Agent Hackathon

## Current Verified State (Morning Overnight Lock — Production Ready)
- **Typecheck**: `npm.cmd run typecheck` → **PASS (`0` errors)**
- **Production Build**: `npm.cmd run build` → **PASS (`0` errors, all 17 routes)**
- **Production Server**: Running at `http://localhost:3000` (`next start`, ready in `776ms`)
- **Agent & Security Test Suite**: `npm.cmd run test:agent` → **`25 passed, 0 failed`**
- **Visual QA (all 5 routes, desktop + `390×844` mobile)**: **`0` console errors, `0` hydration warnings, `0` failed network requests**
- **Free Keyless Map + Street Routing**: Live **MapLibre GL + CartoDB + OSRM driving corridors** (`/api/route-geometry` returned `osrm_driving, 46 pts` with automatic arc fallback offline)
- **Completed Backend & Security Files**:
  - `src/lib/agent/orchestrator.ts` (4-turn Gemini `gemini-3.8-flash` tool loop + deterministic fallback)
  - `src/lib/agent/tools.ts` (6 typed executable tools)
  - `src/lib/agent/schemas.ts` (`zod` strict validation)
  - `src/lib/security/{rate-limit,safety-guards,auth-guard}.ts`
  - `src/lib/supabase-client.ts`, `src/lib/sanjay-sync.ts`, `src/lib/agent/supabase-server.ts`
  - `.gitignore` + `docs/DEPLOY_CHECKLIST.md`
  - `src/app/api/route-geometry/route.ts` (free keyless OSRM driving route proxy)

---

## Strict File Ownership Matrix (Zero Merge Conflicts)

| Owner | Lane | Owned Files (DO NOT edit other owner's files) |
| :--- | :--- | :--- |
| **Astra** | Backend Sync, Auth Hardening, API Wiring & Deploy Prep | `src/lib/supabase-client.ts` (new), `src/lib/sanjay-sync.ts` (new), `src/lib/agent/supabase-server.ts`, `src/lib/security/auth-guard.ts` (new), `src/app/api/**`, `scripts/test-agent.mjs`, `.gitignore`, `docs/DEPLOY_CHECKLIST.md` (new) |
| **Antigravity** | UI/UX, Hydration Fixes, Live Trace UI, Multi-Case & Visual QA | `src/app/page.tsx`, `src/app/field/page.tsx`, `src/app/hospital/page.tsx`, `src/app/command/page.tsx`, `src/app/tag/page.tsx`, `src/app/health/page.tsx`, `src/components/**`, `src/app/globals.css`, `src/lib/sanjay-store.tsx` |
| **Human (You)** | API Keys, Supabase Setup, Physical QR Print, Final Pitch | `.env.local` (local only, NEVER commit), Supabase SQL Editor run, Vercel env vars, printing `SJ-042` & `SJ-019` QR tags, recording 3-min demo |

> **Integration Rule**: Before Astra edits `src/app/api/**` request/response shapes, keep existing JSON keys backwards-compatible so the UI keeps passing immediately. Only Antigravity edits `src/lib/sanjay-store.tsx`; Astra exports clean hooks/functions (`src/lib/sanjay-sync.ts`) that Antigravity plugs in cleanly.

---

## Execution Phases & Gates

| Phase | Owner | Deliverable | Verification Gate |
| :--- | :--- | :--- | :--- |
| **P1 (Done)** | Antigravity | Modular agent orchestrator, 6 tools, security guards, 17/17 tests | `npm.cmd run test:agent` (17/17 PASS) |
| **P2 (Parallel Now)** | **Astra** | `docs/tasks/ASTRA_BACKEND_AND_SYNC.md` (Supabase Realtime sync module, auth guard, extended negative/rate-limit tests, `.gitignore` + Vercel deploy guide) | `tsc --noEmit` + `npm.cmd run test:agent` (22+ PASS) |
| **P2 (Parallel Now)** | **Antigravity** | `docs/tasks/ANTIGRAVITY_FRONTEND_AND_ORCHESTRATION.md` (`/health` live orchestrator panel, `/command` tool-trace viewer, `/field` hydration fix, multi-case switching, `/tag` polish) | `tsc --noEmit` + browser visual check (0 console errors) |
| **P3 (Keys In)** | **You + Both** | Populate `.env.local` (`GEMINI_API_KEY`, `SARVAM_API_KEY`, Supabase Free Tier), run `supabase/schema.sql`, verify `/health` all green | Live Gemini Vision, live `saaras:v4` + `bulbul:v4-flash`, live phone↔laptop Realtime |
| **P4 (Final Lock)** | **Antigravity** | Stop dev server → `npm.cmd run build` → 3 dry runs of the 3-min pitch + optional `lemo-opuscar` intro/outro clip | `next build` exits `0` across all routes + live Vercel URL smoke test |

---

## Winning 3-Minute Demo Flow (Protect This Story)
1. **Capture (`/field`)**: Show `SJ-042` red-flag forehead laceration + zoom into Left Forearm tattoo (`Clear ID`) vs muddy shirt (`Muddy`). Confirm observation → progress bar hits `2/2 verified`.
2. **Ask #1 (Hindi VoiceBar)**: *"संजय, क्या ये अस्पताल पहुँच गए?"* → Answers honestly: NOT arrived yet.
3. **Autonomous Reroute (`/hospital`)**: Metro Gen declines (`ICU Full`). Flip **City Trauma** traffic to **`Heavy (+11m)` (`19m`)** → real **`POST /api/agent`** multi-step orchestrator recommends **Apex Med (`13m`, Clear)** and moves the map corridor line. Responder approves.
4. **Deterioration Update (Hindi)**: *"दो बार उल्टी हुई है, सिर पर चोट थी"* → escalates to `v2` requiring fresh ER ack.
5. **QR Safety Gate**: Scan decoy **`SJ-019`** → BLOCKED (`409 TAG_MISMATCH`). Acknowledge `v2`, then scan real **`SJ-042`** → locked with timestamp.
6. **Ask #2 (Hindi)**: *"संजय, क्या ये अस्पताल पहुँच गए?"* → *"हाँ। ... ने ... बजे क्यूआर टैग SJ-042 से पहुँचने की पुष्टि की।"*
