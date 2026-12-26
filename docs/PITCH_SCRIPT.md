# SANJAY — 3-Minute Cosmicraft Winning Pitch Script

> **Tagline:** *"Every rescue deserves a record."*  
> **Prizes targeted:** ₹25,000 Grand Prize + ₹10,000 Best UI/UX Designer  
> **Live Demo City:** Central Kanpur (Real OSM 3D Buildings + 5 Real Hospitals)

---

## 0:00–0:20 — Hook (Emotional, Instant Context)
> "During a flood or building collapse in Kanpur, a responder rescues someone who is unconscious and has no ID. Their family doesn't know which hospital they're in. The closest hospital's ICU is full. And in the panic, every minute lost kills."

*(Show `/` — real 3D central Kanpur buildings, 5 real hospitals: `Madhuraj`, `LLR Hospital`, `Mariampur`, `Regency`, `Fortune` — all visible live.)*

## 0:20–0:55 — Beat 1: Zero-Click Auto-ID & Injury Capture (`/field`)
1. Click **`+ New Person`** → creates **`SJ-044`** live and pins it to the 3D Kanpur map!
2. Drop/snap the casualty photo on **`Photo`** tab → **Gemini Vision (`gemini-3-flash-preview`) scans automatically with live shimmer** (no extra click!).
3. Show:
   - **`1 · Auto Person ID (SJ-044)`** first: complexion, clothing pattern, hair — *never guessing a real name*.
   - **`2 · Detected Injuries`**: grouped non-duplicate visible findings + suggested `RED` triage — human medic can override anytime.
4. Click **`Alert LLR · 6m`** → hospital notified.

## 0:55–1:30 — Beat 2: Autonomous Reroute & Human-in-the-Loop (`/`)
1. Switch back to **`/`** — **`SJ-044` is already pinned on the 3D Kanpur map** alongside `SJ-042`, `SJ-019`, `SJ-043`.
2. Click **`Hospitals (5)`** → click **`Simulate Decline`** on **`Madhuraj`** (ICU full / 0 beds).
3. Agent orchestrator runs tool calling (`assess_red_flags` → `score_hospitals_traffic` → `plan_reroute`), disqualifies `Madhuraj`, recommends **`LLR Hospital (Hallett Trauma)`**, and waits for human **`Approve Reroute`**.
4. Mention traffic-aware load balancing: `SJ-019` went to `Regency` and `SJ-043` went to `Mariampur` so no single ER gets overwhelmed.

## 1:30–2:05 — Beat 3: Multilingual Sarvam Voice + Clause-Scoped Safety
1. Click **Speak** (Sarvam **`saaras:v4`** Hindi/English codemix + **`bulbul:v4-flash`** TTS).
2. Ask in Hindi: ***"संजय, क्या ये अस्पताल पहुँच गए?"*** → *"अभी नहीं। पहुँचने की क्यूआर पुष्टि बाकी है।"* (Evidence-anchored — never hallucinates arrival!).
3. Test the safety guard: say ***"no bleeding, patient is unconscious"*** → clause-scoped negation STILL escalates to **`Alert v2`** and demands **fresh ER acknowledgement**!

## 2:05–2:35 — Beat 4: Physical QR Gate (`/hospital` + printed `/tag`)
1. Switch to **`/hospital`** — try scanning the **wrong decoy tag `SJ-999`** → blocked with **`409 TAG_MISMATCH`** shake!
2. Show **`Acknowledge v2`** required before arrival can finalize.
3. Scan the real **`SJ-042`** tag → verified arrival timestamp locked!
4. Ask SANJAY again: ***"संजय, क्या ये अस्पताल पहुँच गए?"*** → *"हाँ, LLR Hospital ने पुष्टि की!"*

## 2:35–3:00 — Beat 5: Privacy-Safe Family Help Desk (`/family`) & Close
1. Open **`/family`** — search **`bird tattoo black watch`** (Hindi or English).
2. Show **0 public victim face photos**, durable marks (tattoo/watch) ranked ahead of muddy clothing, and **`INQ-101`** inquiry created for Help Desk / Police Liaison.
3. Close with:
> **"We still don't know their name. But we know who received them, which hospital they're in, when they arrived — and their family can finally find them."**

---

## Pre-Demo 30-Second Checklist
- Hard refresh `http://localhost:3000` (verify `3D buildings` + all 5 Kanpur hospitals + green **`Connected`** on `/health`).
- Have printed **`SJ-042`** and decoy **`SJ-999`** receipts from `/tag` ready.
- Test mic **Speak** once (click → say 3 words → click Stop).
- Remind judges: **bed/ICU/traffic counts are simulated; Gemini Vision, Sarvam Voice, OSRM routing, Supabase Realtime, and QR verification all run LIVE.**
