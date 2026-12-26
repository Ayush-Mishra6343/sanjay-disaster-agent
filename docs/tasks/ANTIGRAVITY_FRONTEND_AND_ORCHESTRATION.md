# Antigravity Task Brief — Frontend Polish, Live Trace UI & Final Orchestration

## Owned Files
- `src/app/page.tsx`, `src/app/field/page.tsx`, `src/app/hospital/page.tsx`, `src/app/command/page.tsx`, `src/app/tag/page.tsx`, `src/app/health/page.tsx`
- `src/components/**`
- `src/app/globals.css`
- `src/lib/sanjay-store.tsx`

## Tasks (Executed Concurrently with Astra)
1. **Upgrade `/health` UI (`src/app/health/page.tsx`)** to visually display live `orchestrator.registeredTools` (all 6 tools), `orchestrator.maxTurns`, and `orchestrator.security` flags returned from `GET /api/health` in clean frosted-glass cards.
2. **Fix the 1 React hydration warning on `/field`** (`"A tree hydrated but some attributes of the server rendered HTML didn't match the client properties..."`) so dev console stays clean on EVERY route.
3. **Wire Astra's `src/lib/sanjay-sync.ts`** into `src/lib/sanjay-store.tsx` once Astra completes P2 (phone ↔ laptop live Realtime sync with automatic offline fallback).
4. **Wire `/hospital` QR scan & `/command` reunification search** to call `POST /api/agent/verify-qr` and `POST /api/agent/reunify` (keeping instant synchronous safety guard fallback when offline!).
5. **Polish multi-case switching** (`SJ-042`, `SJ-019`, `SJ-043`) + fix mobile `/` zoom control vs dossier overlap + polish `/tag` printable QR sheets.
6. **Run final integration gate**: stop dev daemon → `npm.cmd run build` → start prod server → `npm.cmd run test:agent` → browser visual check on all routes (desktop + `390×844` mobile) → optional `lemo-opuscar` 10s intro/outro clip.
