# SANJAY — Disaster Triage, Routing & Verified ER Handoff

> **AI-assisted, human-verified field triage, hospital rerouting, and QR arrival confirmation for mass-casualty response — built with offline-first resilience and bilingual Hindi/English voice.**

- **Live Deployment:** https://sanjay-disaster-agent.vercel.app
- **Demo Corridor:** Central Kanpur (5 real OpenStreetMap-verified hospitals)
- **Status:** Hackathon MVP hardened with PR #1 evaluator review fixes

---

## Why SANJAY?

In mass-casualty disasters, three failure modes cost lives:
1. **Unverified ambulance routing** sends critical patients to full or blocked ERs.
2. **Mid-transport deterioration** gets lost between field voice updates and the ER desk.
3. **Wrong-patient handoffs & privacy leaks** happen when triage tags, clinical notes, and missing-person traits are mixed together.

SANJAY keeps responders fast without letting AI override humans: every triage tag, reroute, escalation alert, and QR arrival check enforces explicit confirmation and provenance.

---

## What Is Actually Live vs. What Is Simulated

We separate real integrations from hackathon demo data honestly — both in code and in the UI (`Demo Live` pill tooltip):

### Actually Live (when API keys are configured in `.env.local`)
| Capability | Implementation | Fallback When Offline / Unconfigured |
| --- | --- | --- |
| **Multimodal Injury Detection & Bounding Boxes** | Gemini Vision (`gemini-3-flash-preview` via `/api/vision`) | Manual body-map logging |
| **Bilingual Voice STT & TTS (Hindi / English)** | Sarvam AI `saaras:v4` STT + `bulbul:v4-flash` TTS (`/api/voice/stt`, `/api/voice/tts`) | Browser Web Speech API |
| **Voice Q&A & Safety Guardrails** | `/api/voice/ask` with Gemini + deterministic clause-scoped red-flag guard | Deterministic local responder |
| **3D Map & Road Routing Geometry** | MapLibre GL 3D + OSRM driving proxy (`/api/route-geometry`) | Smooth fallback corridor arc |
| **Cross-Device Realtime Sync** | Supabase Realtime Broadcast (redacted payloads; Restricted Vault excluded) | LocalStorage cross-tab sync |
| **QR Arrival Gate** | Real webcam decoding with `jsQR` + manual token paste | Works completely offline |
| **Offline Shell & Tile Cache** | Service Worker (`/sw.js`) caching app routes + CartoDB tiles | Queues updates locally per tag |

### Simulated (Demo Data Only)
- **Hospital bed & ICU counts** (5 real OSM-verified Kanpur hospital locations with simulated bed/ICU availability)
- **Corridor traffic status & delays** (interactive toggle on `/hospital` to test live rerouting)
- **Police / ER liaison badge verification** (demo audit trail input; no live municipal IAM)
- **Seed scenario coordinates** (`SJ-042`, `SJ-019`, `SJ-043` in central Kanpur when browser GPS is denied)

---

## Architecture Overview

```text
Field Responder (/field)          Command Map (/)              Hospital ER (/hospital)
  ├─ Gemini Vision boxes            ├─ MapLibre 3D + OSRM        ├─ Nearby hospitals & traffic
  ├─ Sarvam Hindi/EN voice          ├─ 6-tool agent orchestrator ├─ Alert v2 fresh-ack banner
  ├─ Interactive body map           ├─ Decline / reroute flow    ├─ jsQR arrival gate (SJ-999 decoy)
  └─ Printable QR tags (/tag)       └─ Live connectivity pill    └─ Per-case Restricted Vault audit
                  \                        |                        /
                   +------ Supabase Realtime Broadcast (redacted) -+
                                           |
                   +------ Local Offline Queue + /sw.js Cache -----+
                                           |
                        Family Reunification (/family)
                   (Privacy-safe lookup — zero clinical leakage)
```

### API Surface
- `GET /api/health` — Live config & orchestrator tool diagnostics (no secret values exposed)
- `GET /api/route-geometry` — Validated OSRM driving route proxy (returns `HTTP 400` on missing/blank coords)
- `POST /api/agent` — 6-tool triage scoring & reroute orchestrator (`assess_red_flags`, `score_hospitals_traffic`, `plan_reroute`, `verify_qr_handoff`, `check_status_evidence`, `draft_reunification_query`)
- `POST /api/agent/verify-qr` — Server-side QR handoff verification helper
- `POST /api/agent/reunify` — Privacy-safe family reunification query helper
- `POST /api/vision` — Gemini Vision observation & bounding-box extraction
- `POST /api/voice/ask` — Safety-first bilingual voice assistant
- `POST /api/voice/stt` — Sarvam `saaras:v4` speech-to-text proxy
- `POST /api/voice/tts` — Sarvam `bulbul:v4-flash` text-to-speech proxy

---

## Route Map

| Route | Purpose |
| --- | --- |
| `/` | Spatial Command Map (3D MapLibre + hospital routing; `/command` redirects here) |
| `/field` | Field Capture (camera vision, Sarvam voice, body map, deterioration trigger) |
| `/hospital` | Hospital ER Desk (accept/decline, traffic simulation, v2 ack, QR gate, Restricted Vault) |
| `/family` | Privacy-safe Family Reunification lookup |
| `/tag` | High-contrast printable thermal QR wrist tags + `SJ-999` mismatch decoy |
| `/health` | System & API integration diagnostics |

---

## Safety Invariants

1. **No silent auto-triage:** Seed case `SJ-042` starts with `triage: null` until a human assigns or accepts a suggestion.
2. **Non-diagnostic AI wording:** Output sanitizer blocks definitive internal-diagnosis or identity-match claims.
3. **Clause-scoped bilingual negation guard:** Distinguishes `"no vomiting, patient is unconscious"` (escalates for unconsciousness without falsely reporting repeated vomiting) and `"is patient unconscious?"` (question, not deterioration).
4. **Mid-transport Alert v2 gate:** Deterioration sets `requiresFreshAck = true`; QR arrival verification stays disabled until the ER accepts the case and acknowledges the latest version.
5. **Wrong-patient QR block + non-colliding decoy:** Decoy tag `SJ-999` never collides with real seed patients (`SJ-042`, `SJ-019`, `SJ-043`). QR payload is minimal (`TAG_ID|TRIAGE`) with distinct badge colors (`RED`, `YELLOW`/`AMBER`, `GREEN`, `BLACK`, `UNASSIGNED`).
6. **Per-case Restricted Vault lock:** Tattoos, scars, watches, and clothing clues stay separated from the ER clinical feed and automatically re-lock whenever the active patient tag changes.
7. **Real connectivity honesty:** Top-bar status pill reads browser `navigator.onLine` (`isOnline`) and simulation state — showing amber `Offline` when either is offline, and `Demo Live` with disclosure tooltip when online.
8. **Hardened API boundaries:** `zod` validation, sliding-window IP rate limiting, prompt-injection stripping, and `X-Content-Type-Options: nosniff`.

---

## Setup & Commands

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (no keys committed)
cp .env.example .env.local
# Fill in GEMINI_API_KEY, SARVAM_API_KEY, and optional Supabase keys.
# Keep SANJAY_ENFORCE_AUTH=false for local demo unless using Supabase Auth JWTs.

# 3. Build and run production server
npm run build
npm run start

# 4. Run typecheck and automated suites (with server running on http://localhost:3000)
npm run typecheck
npm run test:agent
node scripts/test-evaluator-regressions.mjs
```

---

## Security & Privacy Notes

- Never commit `.env.local` or raw API keys.
- `SANJAY_ENFORCE_AUTH=false` is intended strictly for local/hackathon demos; enable it with Supabase Auth JWTs carrying `app_metadata.role` before any real deployment.
- Restricted ID Vault fields are excluded from Realtime Broadcast payloads.

---

## Credits

Hardened following findings from the **PR #1 evaluator review** (real connectivity status, `SJ-999` decoy separation, per-case vault lock, distinct `/tag` triage colors, strict `/api/route-geometry` validation, clause-scoped voice red-flag parsing, offline service worker tile cache preservation, and honest demo disclosure).
