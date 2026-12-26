# SANJAY — Morning Setup & Production Deploy Checklist

## 1. Add Free/Hackathon API Keys Locally (`.env.local`)
Copy `.env.example` to `.env.local` inside `C:\Users\LENOVO\.gemini\antigravity\scratch\hackathon\` and fill in:

| Variable | Where to Get It | Notes |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Google AI Studio (`aistudio.google.com`) | Enables live Vision extraction & multi-turn `gemini-3.8-flash` tool calling |
| `GEMINI_MODEL` | Keep `gemini-3.8-flash` | Configurable without code edits |
| `SARVAM_API_KEY` | Sarvam AI Dashboard (`dashboard.sarvam.ai`) | ₹100 free credits; powers `saaras:v4` STT (`codemix`) & `bulbul:v4-flash` TTS |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Free Tier Project Settings → API | 500 MB DB, 200 concurrent Realtime connections |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase Project Settings → API | Safe for browser client (`anon` is revoked from `id_traits` & `id_access_audit`) |
| `SANJAY_ENFORCE_AUTH` | `false` for local demo, `true` when Supabase Auth JWTs are issued | Locks `/api/agent/reunify` behind signed JWT `app_metadata.role` |

> **Zero-Key APIs Already Working**: MapLibre GL + CartoDB basemaps + **OSRM Street Driving Routing** (`/api/route-geometry`) require **NO API key** and gracefully fall back to a curved corridor arc offline.

## 2. Initialize Supabase Database (Free Tier, ~2 minutes)
1. Create a new Supabase project (`ap-south-1` Mumbai recommended for lowest India latency).
2. Open **SQL Editor** → paste the entire contents of `supabase/schema.sql` → click **Run**.
3. Verify **Database → Replication**: `rescue_cases`, `clinical_observations`, `hospitals`, and `agent_traces` are enabled for Realtime.
4. Keep at least 1 test query before demo day (Supabase Free Tier pauses after 7 days of inactivity).

## 3. Verify Locally Before Pushing
```powershell
Set-Location "C:\Users\LENOVO\.gemini\antigravity\scratch\hackathon"
npm.cmd run typecheck
npm.cmd run build
npm.cmd run start
# In a second terminal:
npm.cmd run test:agent
```
Open `http://localhost:3000/health`:
- Gemini, Sarvam, Supabase, and MapLibre+OSRM should all show **Connected**.
- Click **Run Orchestrator** and confirm `liveModel: true` with `gemini:gemini-3.8-flash`.

## 4. Deploy to Vercel (Free Hobby Tier)
1. Confirm `.gitignore` excludes `.env.local`, `.agents/hooks.json`, and `.agents/mcp_config.json`.
2. Push repository to GitHub (private or public).
3. Import into Vercel → paste the exact same env vars from step 1 → Deploy.
4. Run `https://<your-vercel-url>/health` and do **1 live phone ↔ laptop QR handoff** test using printed tags from `/tag`.

## 5. Hackathon Pitch Safety Checklist
- Print **two physical tags** from `/tag`: **`SJ-042`** (primary) and **`SJ-019`** (decoy mismatch test).
- Do a dry run with **browser mic permission allowed** and **volume up**.
- Keep backup typed prompt ready in case hackathon Wi-Fi drops (`VoiceBar` quick prompts work offline!).
