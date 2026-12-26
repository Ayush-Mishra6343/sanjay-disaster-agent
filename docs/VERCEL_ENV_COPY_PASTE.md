# Vercel Production Deployment — Env Variable Sheet

Import **`Ayush-Mishra6343/sanjay-disaster-agent`** (`master`) into Vercel and set these variable **names** under **Project Settings → Environment Variables** (paste values privately from your local `.env.local` — NEVER commit secrets!):

| Variable Name | Required? | Purpose |
|---|---|---|
| `GEMINI_API_KEYS` | Yes | Comma-separated Gemini keys (circuit-breaker skips exhausted 429/403 keys automatically). **Tip:** generate a fresh key before live judging! |
| `GEMINI_MODEL` | Yes | `gemini-3-flash-preview` |
| `SARVAM_API_KEY` | Yes | Primary Sarvam key (`saaras:v4` STT + `bulbul:v4-flash` TTS) |
| `SARVAM_BACKUP_API_KEY` | Recommended | Automatic failover Sarvam key |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `https://atbyhzdghtdfluxllpgn.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Your public `sb_publishable_...` key |
| `SANJAY_ENFORCE_AUTH` | Optional | Set `true` only once Supabase Auth JWT roles are enabled |

## Pre-Pitch 2-Minute Checklist
1. Paste `supabase/schema.sql` into **Supabase SQL Editor → Run** (creates PostgreSQL tables + seeds all 5 real Kanpur hospitals & `SJ-042`, `SJ-019`, `SJ-043`).
2. Before any re-rehearsal, run `supabase/reset_demo.sql` for a clean 1-click reset.
3. Open deployed HTTPS URL on both **laptop** (`/`) and **phone** (`/field`) to confirm live mic, camera, and Realtime Broadcast sync!
4. Print **`SJ-042`** & decoy **`SJ-999`** receipts from `/tag`.
