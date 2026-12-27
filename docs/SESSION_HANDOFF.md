# SANJAY — Session Handoff (VS Code Account Switch Context)

> **Updated:** 2026-12-27 IST  
> **Repo:** `https://github.com/Ayush-Mishra6343/sanjay-disaster-agent` (`master`)  
> **Local Workspace:** `C:\Users\LENOVO\.gemini\antigravity\scratch\hackathon`  
> **Live Production URL:** `https://sanjay-disaster-agent.vercel.app`  
> **Supabase Project:** `atbyhzdghtdfluxllpgn` (`eu-central-1`)  
> **Security Rule:** Never print, commit, or paste raw API keys/tokens (`.env.local` and `.vercel/` are gitignored).

---

## 1. Current Verified State
- **Recent commits on `master`:**
  - `46df07a` — Merged PR #2 (`codex/demo-workflow`: Madhuraj decline → LLR approve → separate LLR accept → Alert v2 → QR gate → EN/HI arrival grounding)
  - `aa019d3` — Fixed VoiceBar STT handoff regression (`{ fromStt: true }` bypasses `busyRef` during `phase === "transcribing"`)
  - `2da6306` / `dd0040f` — Voice page guidance (`Live Map`, `Add Patient`, `Hospitals`, `Find Family`, `QR Wristbands`, `System Status`) + auto-redirect to `/field` on `new_person`, non-mutating how-to questions, `OpsMap` `isolate z-0` stacking fix, `LLR`/`Madhuraj` pill offsets, preserved reasoning engine label
  - `ac5458f` — Updated `docs/DEMO_SCRIPT_FINAL.md` Scene 2 with multi-patient 3D Kanpur map pop-up cut
  - `15715de` — Added `docs/PPT_SECURITY_SLIDE.md` (paste-ready Cosmicraft slide copy)
  - `03ae39c` — Merged PR #3 (`codex/demo-retest`: prevent reopened handoffs, isolate `/field` & `/hospital` state by `${demoGeneration}:${activeCase.tagId}`, server receipt timestamp, block voice red flags on arrived cases)
  - `c2fc863` — Fixed dark-mode `<select>` white-on-white dropdown (`color-scheme: dark` + explicit `<option>` colors), replaced `60s Demo` → `Tour` and `Demo Live` → `Simulated`, removed `(Demo)` stutter on `/field`
  - `2426728` — Upgraded `QrScanner` (`BarcodeDetector` fast path + `jsQR` `attemptBoth` + center-65% crop + `1280×720` webcam fallback + `Upload QR Image` button) + `228px` `/tag` QRs with tag switcher
  - `25284ad` / `1297f01` — Smart privacy-safe URL QRs (`/hospital?qr=SJ-044%7CRED&h=...&s=...&v=...&lm=...`) + dedicated cross-device `Scanned Patient Wristband` card on `/hospital` so scanning `SJ-044` on a fresh phone never falls back to `SJ-042`
  - `9063c9f` — Removed internal `System Status` tab from primary responder navbar (`/health` route remains active)
  - `f37cb4c` / `8c2d96c` — Added `/api/cases` batch sync + Realtime `cloud_updated` refresh pulse + `DEMO_LOCATION` enum fix in `supabase/schema.sql`; **live Postgres sync active** (`SUPABASE_SERVICE_ROLE_KEY` stored as Hidden Secret in Vercel Prod + Preview, `GET /api/cases` returns `configured: true`)
  - `3e3ea26` — Cherry-picked safe wins from PR #4 (`src/lib/arrival-status.ts` 0 ms EN/HI arrival fast path, `AbortSignal.timeout(15_000)`, `ARRIVED_QR_VERIFIED` overwrite guard returning `skippedArrived: 1`, `aria-current="page"`, `min-h-11`, `grid-cols-5` mobile nav) while preserving visionOS frosted glass & live Supabase sync
- **Test status (live against `https://sanjay-disaster-agent.vercel.app`):**
  - `scripts/test-agent.mjs`: **26/26 PASS**
  - `scripts/test-evaluator-regressions.mjs`: **18/18 PASS**
  - Fresh 13-step `SJ-044` Chrome E2E demo (including virtual 16 kHz Hindi mic before/after arrival): **13/13 PASS** (`0` runtime/network errors)
  - Physical laptop microphone verified working by user.

---

## 2. Supabase Cloud Database Status (DONE: Schema Executed!)
- Executed all 211 lines of `supabase/schema.sql` cleanly in Supabase SQL Editor (`Success. No rows returned`) — fixed `gps_source` enum to include `DEMO_LOCATION` and honest seeded coordinates.
- Verified all 7 tables live via REST API:
  - `hospitals` (`200`, RLS enabled)
  - `rescue_cases` (`200`, RLS enabled)
  - `clinical_observations` (`200`, RLS enabled)
  - `agent_traces` (`200`, RLS enabled)
  - `family_inquiries` (`200`, RLS enabled)
  - `id_traits` (`401 42501` — strictly revoked from `anon`)
  - `id_access_audit` (`401 42501` — strictly revoked from `anon`)

### Next Step for 100% Live Cloud Persistence Across All Devices
1. Add **`SUPABASE_SERVICE_ROLE_KEY`** (from Supabase Dashboard → `Settings → API Keys` → secret/service_role key) to BOTH:
   - local `.env.local`
   - Vercel env vars (Production & Preview) via `npx.cmd vercel env add SUPABASE_SERVICE_ROLE_KEY production`
2. Once set, wire `sanjay-store.tsx` to hydrate from & sync mutations to `src/app/api/cases/route.ts` (and subscribe to Supabase Realtime `postgres_changes`), keeping `id_traits` and `id_access_audit` behind server RBAC.

---

## 3. Useful Docs & Commands
- Demo video script (2:55, SANJAY-family names, Option B closing): `docs/DEMO_SCRIPT_FINAL.md`
- Benchmarks: `docs/BENCHMARKS.md`
- PPT Security slide copy: `docs/PPT_SECURITY_SLIDE.md`
- Build & check: `npm.cmd run typecheck && npm.cmd run build`
- Live tests: `$env:SANJAY_TEST_URL = "https://sanjay-disaster-agent.vercel.app"; node scripts/test-agent.mjs; node scripts/test-evaluator-regressions.mjs`
- Deploy: `npx.cmd vercel --prod --yes`
