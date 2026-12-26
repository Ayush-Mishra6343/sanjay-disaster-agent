# Astra Task Brief — Backend Sync, Security Hardening & Deploy Prep

You are working on **SANJAY** (Next.js 15 App Router + TypeScript + Tailwind CSS v4 + `zod` + `@supabase/supabase-js`).
Read `CLAUDE.md` and `docs/tasks/MASTER_PLAN.md` FIRST.

## Strict File Ownership
**You MAY create/edit ONLY these files:**
- `src/lib/supabase-client.ts` *(new)*
- `src/lib/sanjay-sync.ts` *(new)*
- `src/lib/agent/supabase-server.ts`
- `src/lib/security/auth-guard.ts` *(new)*
- `src/app/api/**` *(preserve existing JSON response keys for backwards compatibility!)*
- `scripts/test-agent.mjs`
- `.gitignore`
- `docs/DEPLOY_CHECKLIST.md` *(new)*

**Do NOT edit** `src/app/field/page.tsx`, `src/app/hospital/page.tsx`, `src/app/page.tsx`, `src/components/**`, `src/app/globals.css`, or `src/lib/sanjay-store.tsx` — Antigravity owns those concurrently to prevent conflicts.

---

## Tasks (Execute in Order)

### 1. Browser Supabase Client + Realtime Sync Module
- Create **`src/lib/supabase-client.ts`**:
  - Lazy singleton browser client using `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - Export `isSupabaseConfigured(): boolean` and `getBrowserSupabase(): SupabaseClient | null`.
  - Never throw if env vars are missing.
- Create **`src/lib/sanjay-sync.ts`**:
  - Export clean helper functions Antigravity will hook into `sanjay-store.tsx`:
    - `subscribeToCaseSync(tagId, handlers)` — subscribes to Supabase Realtime changes on `rescue_cases`, `clinical_observations`, `hospitals`, and `agent_traces` (cleanly returns a no-op `unsubscribe()` if Supabase is unconfigured).
    - `pushHospitalUpdate(hospital)` / `pushCaseStatus(tagId, patch)` / `pushObservation(tagId, obs)` — best-effort writes returning `{ ok: boolean; mode: "supabase" | "local_only" }`.
  - Align column names strictly with `supabase/schema.sql` (`tag_id`, `trauma_beds_available`, `icu_full`, `eta_minutes`, `alert_version`, `requires_fresh_ack`, `assigned_hospital_id`, `recommended_hospital_id`).

### 2. Server-Side Auth Guard for Restricted ID Vault (`/api/agent/reunify`)
- Create **`src/lib/security/auth-guard.ts`**:
  - Export `verifyVaultAccess(req, requestedRole)`:
    - When **Supabase env vars ARE configured AND `SANJAY_ENFORCE_AUTH=true`**: require `Authorization: Bearer <jwt>`, verify user via `supabase.auth.getUser(token)`, and check `user.app_metadata.role` is in `['police_liaison', 'er_id_liaison', 'command_admin']`. Return `401`/`403` otherwise.
    - When **unconfigured (local demo mode)**: allow only the validated RBAC role enum from `ReunifyRequestSchema` and return `authMode: "demo_rbac_unverified"` so the UI clearly discloses demo mode.
- Wire `verifyVaultAccess` into `src/app/api/agent/reunify/route.ts` and include `authMode` in the response JSON.

### 3. Harden API Error Handling & Expand `scripts/test-agent.mjs`
- Inspect `src/app/api/agent/route.ts`, `src/app/api/vision/route.ts`, `src/app/api/voice/stt/route.ts`, `src/app/api/voice/tts/route.ts`:
  - Ensure no raw upstream error stacks, API keys, or internal URLs leak to clients.
  - Ensure `BLOCKED` traffic corridors in `src/lib/agent/tools.ts` are handled properly (do NOT change `tools.ts` unless fixing a real bug — report bugs to `MASTER_PLAN.md` if needed).
- Extend **`scripts/test-agent.mjs`** with **5 new tests**:
  1. `BLOCKED` traffic corridor disqualifies City Trauma & reroutes to Apex Med.
  2. All hospitals declined/blocked returns `recommendedHospital: null` cleanly (no crash!) with `"District Control"` escalation reasoning.
  3. Oversized payload (`> 128 KB`) to `POST /api/agent` returns `413 PAYLOAD_TOO_LARGE`.
  4. Malformed JSON body returns `400 INVALID_JSON`.
  5. Empty QR payload returns `400` or `409` cleanly without crashing.
  6. `verify-qr` blocks `NO_ASSIGNED_HOSPITAL`.

### 4. Security Hygiene & Deploy Checklist
- Update **`.gitignore`** so we NEVER commit:
  - `.env`, `.env.local`, `.env.*.local`
  - `node_modules/`, `.next/`, `tsconfig.tsbuildinfo`
  - Machine-specific `.agents/hooks.json` and `.agents/mcp_config.json` (note why in `docs/DEPLOY_CHECKLIST.md`).
- Create **`docs/DEPLOY_CHECKLIST.md`**:
  - Step-by-step Supabase Free Tier setup (create project, run `supabase/schema.sql`, enable Realtime replication check).
  - Step-by-step Vercel deploy (`GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.8-flash`, `SARVAM_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SANJAY_ENFORCE_AUTH`).
  - Pre-pitch smoke-test checklist.

---

## Acceptance Criteria (Must Pass Before Handoff)
Run in Windows PowerShell 5.1 (no `&&`):
```powershell
Set-Location "C:\Users\LENOVO\.gemini\antigravity\scratch\hackathon"
npm.cmd run typecheck
npm.cmd run test:agent
```
Both must exit **`0`** with **0 TypeScript errors** and **22+ passing tests (0 failed)**. Report back: files changed, test output summary, and the exact function signatures of `src/lib/sanjay-sync.ts` for Antigravity to wire into `sanjay-store.tsx`.
