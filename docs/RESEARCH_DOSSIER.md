# SANJAY — Overnight Research Dossier & Strategic Recommendations

Compiled via live web research on **2026-12-26**. *(Note: Perplexity API/MCP was not connected in this session; all figures below are cited directly from web sources.)*

---

## 1. Real Indian Disaster Evidence (Use in Opening Pitch & Jury Q&A)

### A. 2023 Odisha Balasore Triple-Train Accident (June 2, 2023)
- **Scale**: **288–296 deaths** and **1,200+ injured** (Wikipedia / Business Standard / PLOS).
- **Hospital Bottleneck**: **162 bodies** transported to AIIMS Bhubaneswar alone; required **five deep-freezer containers** from Paradip Port Trust.
- **Identification Crisis**: Only **81 bodies** were visually identified in the initial days. Over **100 families** filed conflicting claims requiring DNA profiling.
- **Long-Tail Failure**: **28–29 bodies remained unclaimed** even months later and were cremated under NHRC/BMC SOP with video recording in October 2023.
- **Source lesson for SANJAY**: Visual clothing clues fail fast under impact, mud, and delay. Unique ID numbering + durable identifiers (tattoos, scars, watches, jewelry) + chain-of-custody records from minute one are non-negotiable.

### B. 2024 Wayanad Landslides, Kerala (July 30, 2024)
- **Operational Breakdown**: Destruction of the Mundakkai–Chooralmala bridge cut off standard transport; temporary field triage clinics, mobile mortuaries, and multi-district specialist deployments were required (KSDMA / ReliefWeb / The Hindu).
- **Tagging Protocol**: Every recovered victim or remain received a **strict unique identification number** mapped to its exact downstream/field recovery point, enabling later DNA reunification (Onmanorama / The Hindu).
- **Source lesson for SANJAY**: Automatic GPS + offline fallback + unique printable QR tags (`SJ-042`, `SJ-019`) mirror real NDMA/KSDMA mass-casualty protocol.

### C. CDC HEADS UP & Prehospital Traumatic Brain Injury (TBI) Protocol
- **Recognized Red Flags** mandating highest-level trauma center bypass:
  1. **Any duration of Loss of Consciousness (LOC)** (brief or prolonged)
  2. **Repeated or persistent vomiting** (classic raised intracranial pressure sign!)
  3. Worsening/severe headache, unequal/asymmetric pupils, focal weakness, slurred speech, seizures, or declining GCS.
- **Prehospital Routing Rule**: Bypass lower-tier facilities or hospitals with full ICUs/no neurosurgical CT capacity — route directly to an open trauma-capable centre.
- **Why this crushes Q&A**: SANJAY explicitly refuses to diagnose internal injury from a photograph; instead it detects **documented danger signs** (`LOC`, `repeated vomiting`) and triggers a **mandatory fresh ER acknowledgement** mid-transport.

---

## 2. Verified API Stack (2026 Current Versions)

| API | Current Stable Model | Key Integration Details |
|---|---|---|
| **Google Gemini** | `gemini-3.8-flash` (override via `GEMINI_MODEL` in `.env.local`) | Endpoint: `POST /v1beta/models/gemini-3.8-flash:generateContent` with `x-goog-api-key` header. Native function calling (`tools.functionDeclarations`) + multimodal vision JSON. |
| **Sarvam STT** | `saaras:v4` | `mode: "codemix"` (handles Hinglish), `keyterms` as JSON-encoded string array (max 50 terms, max 64 chars each). Supports 23 languages. |
| **Sarvam TTS** | `bulbul:v4-flash` | Explicit `speaker` persona ID (`kavya_hi_conversational`, `simran_en_customer`), `enable_preprocessing: true`, 11 languages, ₹2.00 / 1,000 chars (₹100 free credit). |
| **Live QR Scanner** | `jsqr` (webcam `<canvas>`) | Reads actual printed `/tag` QR codes off laptop or phone camera with zero external cloud calls. |

---

## 3. Bold Strategic Recommendations (Even Beyond Your Original Plan)

1. **Multi-Case Queue, Not a Single Patient**: Showing `SJ-042`, `SJ-019`, and `SJ-043` simultaneously proves SANJAY is a **mass-casualty command tool**, not a single-screen mock.
2. **Real Webcam QR Scanning (`jsqr`)**: Judges stop trusting apps when "Scan QR" is just a button. Holding a real printed tag up to the camera and watching `SJ-019` get **hard-blocked** then `SJ-042` get **timestamp-locked** is unforgettable.
3. **Live `/health` Diagnostics Page**: At the start of the hackathon demo or mentor check, show green live status for **Gemini (`gemini-3.8-flash`)**, **Sarvam (`saaras:v4` / `bulbul:v4-flash`)**, and **Supabase Realtime** so judges immediately verify nothing is fake.
4. **Sharp Monochrome Swiss / Linear UI**: Emergency tools are not consumer fitness apps or neon cyberpunk dashboards. Neutral `#FAFAFA` / `#FFFFFF` / `#09090B`, strict `1px` hairlines, restrained `6px` corners, solid `#18181B` primary CTAs, and **Signal Red (`#B91C1C`) reserved strictly for genuine emergencies** reads instantly as serious, international-competition software.
5. **10-Second `lemo-opuscar` Opener/Closer**: Keep the live app 100% calm and real; put motion graphics flair into a tight **10-second title opener** and **8-second closing stat card** (`28–29 unclaimed in Balasore → "Every rescue deserves a record."`) rendered via [lemo-opuscar](file:///C:/Users/LENOVO/.gemini/antigravity/scratch/lemo-opuscar) + `C:\ffmpeg\bin\ffmpeg.exe`.
6. **VS Code Multi-Account Workflow**: Open [sanjay-hackathon.code-workspace](file:///C:/Users/LENOVO/.gemini/antigravity/scratch/hackathon/sanjay-hackathon.code-workspace) in VS Code. Because `.agents/`, `CLAUDE.md`, `GEMINI.md`, `.vscode/tasks.json`, and `docs/RESEARCH_DOSSIER.md` live inside the repo itself, **switching between any Antigravity account in VS Code immediately inherits full project context with zero lost progress.**
