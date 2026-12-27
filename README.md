<div align="center">

# SANJAY

**Every survivor deserves a way back home.**

Multilingual disaster triage, traffic-aware hospital routing, authoritative QR arrival verification, and privacy-safe family search built for mass-casualty response in dense Indian cities.

[![Live Production](https://img.shields.io/badge/Live_Demo-sanjay--disaster--agent.vercel.app-059669?style=for-the-badge)](https://sanjay-disaster-agent.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-App_Router-090D16?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0A2AE8?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Supabase RLS](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-10B981?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Tests](https://img.shields.io/badge/Live_Tests-44%2F44_Passing-059669?style=for-the-badge)](#verification-and-benchmarks)
[![Indic Speech](https://img.shields.io/badge/Sarvam_Speech-23_STT_%2F_11_TTS-38BDF8?style=for-the-badge)](#multilingual-voice-pipeline)

**Team Amperial (Solo Entry: Ayush Mishra)** | Cosmicraft AI Agent Hackathon 2026 | Central Kanpur Live Demo

[Live App](https://sanjay-disaster-agent.vercel.app) | [Architecture](#system-architecture) | [Benchmarks](#verification-and-benchmarks) | [Security](#security-and-guardrails) | [Scalability](#why-5-hospitals-and-how-it-scales) | [Quick Start](#local-setup)

<br />

<img src="docs/assets/hero_map_verified.png" alt="SANJAY 3D central Kanpur command map showing SJ-044 verified arrival and live Hindi reply at 12:36:16 IST" width="100%" />

<sub>Live production capture: 3D central Kanpur command map with real OpenStreetMap building footprints, glowing OSRM routing corridor, SJ-044 verified at LLR Hospital (12:36:16 IST), and grounded Hindi voice confirmation.</sub>

</div>

---

## Table of Contents

1. [The Problem](#the-problem)
2. [Six Coordinated Modules](#six-coordinated-modules)
3. [System Architecture](#system-architecture)
4. [State Machine, RLS, and Sync Invariants](#state-machine-rls-and-sync-invariants)
5. [End-to-End Rescue Sequence (SJ-044)](#end-to-end-rescue-sequence-sj-044)
6. [Feature Walkthrough (Live Production Captures)](#feature-walkthrough-live-production-captures)
7. [API Surface and Controls](#api-surface-and-controls)
8. [Verification and Benchmarks](#verification-and-benchmarks)
9. [Security and Guardrails](#security-and-guardrails)
10. [Why 5 Hospitals, and How It Scales](#why-5-hospitals-and-how-it-scales)
11. [Live vs. Simulated Disclosure](#live-vs-simulated-disclosure)
12. [Scope of Improvement](#scope-of-improvement)
13. [Local Setup](#local-setup)

---

## The Problem

During earthquakes or floods in dense Indian cities, four operational failures compound inside the first hour:

| Failure Mode | Operational Impact | How SANJAY Addresses It |
| :--- | :--- | :--- |
| **Unidentified casualties** | Unconscious survivors cannot state their name. Paper tags tear, soak, or get swapped in transit. | Creates one persistent case ID (`SJ-044`), attaches photo observations, and prints privacy-safe QR wristbands with zero personal data inside the URL. |
| **Overloaded nearest ER** | Dispatching every ambulance to the closest hospital fills one ICU while open trauma beds minutes away sit unused. | Ranks all hospitals dynamically using trauma bed counts, ICU status, and live OSRM road delays. Human dispatch approves every reroute. |
| **Noisy multilingual radio** | Field audio mixes Hindi, English, and regional languages. Naive LLM parsing turns questions or negations ("no vomiting") into fake symptoms. | Runs a deterministic 0-LLM clause-scoped negation guard (`289 ms` p50) before LLM fallback across 23 STT and 11 TTS Indian languages. |
| **Privacy loss during family search** | Posting casualty face photos violates dignity, and mud ruins clothing clues. | Separates identifying traits (tattoos, watches, bangles) into a server-only Restricted ID Vault, ranks durable marks above clothing, masks callback numbers, and publishes zero victim photos. |

---

## Six Coordinated Modules

| Module | Route / Layer | Responsibility |
| :--- | :--- | :--- |
| **DRISHTI** | `/field`, `/api/vision` | Detects visible injuries from a single photo, pins findings onto a zoomable front/back body chart, and drafts a triage suggestion without silently assigning priority. |
| **KAVACH** | `/api/voice/ask`, Postgres RLS | Separates clinical observations from identifying traits inside a Restricted ID Vault, strips prompt injections, enforces non-diagnostic language, and triggers `Alert v2` on verified red-flag clauses in `289 ms` p50. |
| **SAARTHI** | `/`, `/hospital`, `/api/agent`, `/api/route-geometry` | Scores all hospitals by trauma bed capacity, ICU availability, and OSRM road ETAs. Requires explicit human approval before drawing or committing a reroute. |
| **VAANI** | `VoiceBar`, `/api/voice/stt`, `/api/voice/tts` | Handles 23 Indian STT listen languages and 11 TTS speak languages through Sarvam AI (`saaras:v4` and `bulbul:v4-flash`). Arrival status answers strictly read the live verified case record. |
| **MUDRA** | `/tag`, `/hospital`, `/api/agent/verify-qr` | Prints thermal-style wristbands encoding privacy-safe URLs (`/hospital?qr=SJ-044|RED&...`). Decodes via `BarcodeDetector` and offline `jsQR`. Blocks wrong tags (`409 TAG_MISMATCH`) and requires hospital acceptance plus `Alert v2` acknowledgement before verifying arrival. |
| **SETU** | `/family`, `/api/agent/reunify` | Lets families search in Hindi or English using durable marks (tattoo, watch, bangle) ranked above clothing clues. Publishes zero victim photos, masks submitted callback phone numbers, and requires in-person Help Desk verification. |

---

## System Architecture

<img src="docs/assets/arch_4layer.png" alt="SANJAY 4-layer architecture infographic covering Client PWA, Edge and API Security, Agent and AI Proxies, and Data and Routing" width="100%" />

### Route Map

| Route | View Name | Purpose |
| :--- | :--- | :--- |
| `/` | **Live Map** | 3D MapLibre GL central Kanpur command map, 2D/list fallback, multi-tag tracking, `Activity` / `Hospitals` / `ID Match` drawer, and spotlight `VoiceBar`. (`/command` redirects here.) |
| `/field` | **Add Patient** | Rapid intake, `New Person` tag creation, live Vision analysis, interactive body chart with zoom, collapsed Restricted ID Vault, honest GPS/manual/demo location badge, and START triage selector. |
| `/hospital` | **Hospitals** | Hospital reception queue, decline/reroute/accept controls, `Alert v2` acknowledgement banner, webcam and image-upload QR scanner, and cross-device scanned wristband view. |
| `/family` | **Find Family** | Bilingual Hindi/English family search ranking durable marks above clothing, zero public face photos, inquiry submission form, and masked callback log. |
| `/tag` | **QR Wristbands** | High-contrast printable thermal receipts pairing the active patient tag with a real second patient tag from the live database (such as `SJ-042`) for mix-up checks. |
| `/health` | **System Health** | Internal diagnostics route checking API configuration and registered agent tools (removed from main responder navbar; zero secret values exposed). |

---

## State Machine, RLS, and Sync Invariants

<img src="docs/assets/state_machine_rls.png" alt="Authoritative patient state machine with STATUS_RANK and Supabase Postgres 5 operational plus 2 restricted vault RLS tables" width="100%" />

### Source-Level Reliability Guarantees

1. **Case-bound asynchronous vision:** In-flight `/api/vision` requests cancel or discard if `activeTagId` changes, preventing delayed image results from attaching to the wrong patient.
2. **Idempotent bed reservation:** `hospitalAccept()` checks `reservedHospitalIds` before decrementing `traumaBeds` (`2` to `1` once). Repeated clicks confirm acceptance without double-decrementing beds. Rerouting away releases the prior hospital hold.
3. **Authoritative QR arrival gate:** `ARRIVED_QR_VERIFIED` requires prior hospital acceptance, `Alert v2` acknowledgement (when active), matching `tagId`, and server `HTTP 200`. Network or server failures fail closed and never mark arrival locally.
4. **Monotonic cloud reconciliation:** `pullFromCloud()` in `src/lib/sanjay-store.tsx` compares `STATUS_RANK` and `alertVersion`, preserves `priorStatus` across `DETERIORATION_UPDATE`, and respects `hasPendingLocalPush` so stale Postgres snapshots never rewind an active handoff.
5. **Server-side arrival overwrite guard:** `POST /api/cases` checks existing rows before upserting and skips any payload attempting to downgrade an `ARRIVED_QR_VERIFIED` patient (verified live: `skippedArrived: 1`).
6. **Cross-device QR auto-promotion:** Opening `/hospital?qr=SJ-045|RED&...` on a fresh phone shows the privacy-safe wristband summary immediately and auto-promotes to the live record (`matchedQrRef`) once Supabase sync delivers the row.
7. **Zero fake decoy tags:** Mix-up checks pair the active patient against a real second patient tag from the live map (`SJ-042`, or `SJ-019` when viewing `SJ-042`).

---

## End-to-End Rescue Sequence (SJ-044)

```mermaid
sequenceDiagram
    actor R as Field Responder
    participant F as Add Patient (/field)
    participant A as Agent & Guards
    participant D as Supabase Postgres
    participant H as Hospital ER (/hospital)
    actor Fam as Family (/family)

    R->>F: Click New Person -> SJ-044 + attach photo
    F->>A: POST /api/vision (case-bound)
    A-->>F: Forehead laceration + AI suggests RED (ID clues vaulted)
    R->>F: Confirm RED (human decision) -> Alert Madhuraj
    F->>D: Debounced cloud push (250 ms)
    H->>A: Madhuraj declines (0 beds, ICU full)
    A-->>H: SAARTHI ranks 5 Kanpur hospitals via OSRM -> recommends LLR
    R->>H: Approve Reroute -> LLR clicks Accept Request (2 -> 1 bed reserved)
    R->>A: Hindi Q1: "Sanjay, kya ye aspatal pahunch gaye?"
    A-->>R: "Not yet. Hospital accepted; QR confirmation pending."
    R->>A: "No bleeding. The patient is unconscious."
    A-->>H: 0-LLM clause guard (289 ms) fires Alert v2 (locks QR scanner)
    H->>H: Acknowledge v2 -> upload/scan SJ-042 -> 409 TAG_MISMATCH blocked
    H->>A: Upload/scan SJ-044 -> POST /api/agent/verify-qr (HTTP 200)
    A-->>D: Lock ARRIVED_QR_VERIFIED + server timestamp (12:36:16 IST)
    R->>A: Repeat Hindi Q2
    A-->>R: "Yes. LLR Hospital confirmed arrival by QR at 12:36:16 IST."
    Fam->>D: Search durable clues (no public photos, masked callback)
```

### Clause-Scoped Safety Guard Flow (`289 ms` p50, Zero LLM Latency)

```mermaid
flowchart LR
    U[Voice / Text Input] --> S[sanitizeUserText<br/>strip injection & control chars]
    S --> Q{Arrival Status<br/>Fast Path?}
    Q -- Yes --> DB[Read Live Case Record<br/>0 ms local / grounded reply]
    Q -- No --> N{Clause-Scoped<br/>Negation Split}
    N -- "'ulti nahi hui' /<br/>question only" --> OK[Log safely, no escalation]
    N -- "'no bleeding,<br/>patient is unconscious'" --> V2[Fire Alert v2<br/>lock QR until Ack]
    N -- Open-ended --> LLM[Gemini Orchestrator<br/>+ non-diagnostic guard]
```

---

## Feature Walkthrough (Live Production Captures)

### 1. Field Intake, Zoomable Body Chart, and Restricted ID Vault (`/field`)

<img src="docs/assets/ui_field_body.jpg" alt="Add Patient page showing SJ-044 forehead laceration, zoomable body chart, AI suggests RED banner, and Restricted ID Vault" width="100%" />

DRISHTI maps visible injuries directly onto the interactive body chart. Clicking the forehead zooms in for responder inspection. `AI suggests RED` waits for explicit human confirmation, and identifying clues remain isolated inside the Restricted ID Vault.

### 2. Five Distinct Kanpur Hospitals and Traffic-Aware Routing (`/`)

<img src="docs/assets/ui_hospitals_5.png" alt="Live 3D Kanpur map with Activity, Hospitals (5), and ID Match tabs showing LLR accepted and Madhuraj declined" width="100%" />

After Madhuraj declines (`0 beds`, `ICU Full`), SAARTHI ranks all five central Kanpur hospitals (`LLR`, `Mariampur`, `Regency`, `Fortune`, `Madhuraj`) using capacity and OSRM road geometry (`201 ms` p50). Accepting at LLR reserves one trauma bed (`2` to `1`) idempotently and draws the glowing route corridor.

### 3. Multilingual Voice (`23 STT / 11 TTS`)

<img src="docs/assets/ui_vaani_picker.png" alt="Sarvam Multilingual language picker showing 23 STT and 11 TTS Indian languages on the Live Map VoiceBar" width="100%" />

### 4. Authoritative QR Arrival Proof (`409` Mismatch Block vs. Server-Verified Receipt)

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui_qr_mismatch.png" alt="Uploaded wrong QR wristband SJ-042 blocked with 409 TAG_MISMATCH" width="100%" />
      <p align="center"><b>Wrong tag blocked:</b> real uploaded QR PNG for <code>SJ-042</code> rejected with <code>409 TAG_MISMATCH</code>. Arrival is not recorded.</p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui_qr_verified.png" alt="Uploaded valid QR wristband SJ-044 verified with server timestamp 12:36:16 IST" width="100%" />
      <p align="center"><b>Valid tag verified:</b> real uploaded QR PNG for <code>SJ-044</code> confirmed with server receipt timestamp <code>12:36:16 IST</code>.</p>
    </td>
  </tr>
</table>

### 5. Privacy-Safe Family Reunification (`SETU` at `/family`)

<img src="docs/assets/ui_family_match.png" alt="Find Family page matching bird tattoo, black watch, and blue shirt to SJ-042 with clothing-only warning on SJ-043 and zero victim photos" width="100%" />

Durable marks (tattoo, watch, silver bangle) always rank above clothing clues (mud degrades shirts). Victim photos are never exposed publicly, every lead requires in-person verification, and logged callback phone numbers are masked (`98••••3210`).

---

## API Surface and Controls

| Endpoint | Method | Purpose | Guardrails |
| :--- | :---: | :--- | :--- |
| `/api/health` | `GET` | Live config diagnostics and 6 registered tool names (no secrets exposed). | `no-store` JSON |
| `/api/cases` | `GET` / `POST` | Server-only Supabase Postgres read/batch upsert for hospitals and rescue cases (never returns or mutates `id_traits` or `id_access_audit`). | Zod, Kanpur bounds check, `64 KB` cap, `40 to 60 req/min`, `ARRIVED_QR_VERIFIED` overwrite guard |
| `/api/route-geometry` | `GET` | Validated OSRM driving geometry proxy for central Kanpur. | Returns `400` on missing/blank coordinates |
| `/api/agent` | `POST` | 6-tool triage scoring and reroute orchestrator (`assess_red_flags`, `score_hospitals_traffic`, `plan_reroute`, `verify_qr_handoff`, `check_status_evidence`, `draft_reunification_query`). | Zod, `128 KB` cap (`413`), rate limit |
| `/api/agent/verify-qr` | `POST` | Authoritative QR arrival check returning `200` (verified) or `409` (`TAG_MISMATCH` / `NO_ASSIGNED_HOSPITAL` / ack required). | Server-side gate + timestamp |
| `/api/agent/reunify` | `POST` | Role-checked family reunification matcher prioritizing durable marks over clothing. | Role gate + `authMode` disclosure |
| `/api/vision` | `POST` | Gemini Vision injury detection, bounding boxes, and vaulted ID trait extraction. | `8 MB` cap, MIME allowlist (`415`), non-diagnostic guard |
| `/api/voice/ask` | `POST` | Safety-first multilingual Q&A with deterministic fast path and `15 s` timeout. | Injection scrub, clause negation guard |
| `/api/voice/stt` | `POST` | Sarvam AI `saaras:v4` speech-to-text proxy (23 Indian languages). | `10 MB` cap, audio MIME allowlist (`415`) |
| `/api/voice/tts` | `POST` | Sarvam AI `bulbul:v4-flash` text-to-speech proxy (11 Indian languages). | Speaker allowlist, `2,000` char cap |

---

## Verification and Benchmarks

Measured directly against live production (`https://sanjay-disaster-agent.vercel.app`). Full raw numbers are documented in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

<img src="docs/assets/bench_p50_latency.png" alt="Horizontal bar chart showing live production median latencies from 201 ms OSRM route to 1,443 ms Hindi STT" width="90%" />

### Test Suites and Stability

| Suite / Check | Result | Notes |
| :--- | :---: | :--- |
| `scripts/test-agent.mjs` | **26 / 26 PASS** | Routing, ICU-full skip, Hindi negation guard, clause negation, prompt injection, `409` decoy QR, `413` oversized payload, `400` malformed JSON, RBAC, OSRM geometry. |
| `scripts/test-evaluator-regressions.mjs` | **18 / 18 PASS** | Route validation, question vs. deterioration voice checks, offline SW caches, all 6 app routes (`HTTP 200`). |
| Parallel burst (`12x POST /api/agent`) | **12 / 12 HTTP 200** | `0` errors, `0` crashes (`4,546 ms` p50). |
| `SJ-044` live E2E Chrome walkthrough | **13 / 13 PASS** | Fresh creation through Madhuraj decline, LLR accept, Alert `v2`, wrong-tag block, QR verify, and Hindi voice before/after arrival. |
| Cross-device QR auto-promotion (`SJ-045`) | **PASS** | Fresh browser with empty `localStorage` auto-promoted URL wristband onto live map and dropdown via cloud sync. |
| Gemini Vision live simulation (7 subtle photos) | **7 / 7 HTTP 200** | `4.1 s` min, `8.6 s` p50, `18.8 s` max (first attempt, zero `429`s). |

### Page Load Latencies (5 runs each, `100% HTTP 200`)

| Route | `/` | `/field` | `/hospital` | `/family` | `/tag` | `/health` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **p50 (median)** | `434 ms` | `638 ms` | `782 ms` | `323 ms` | `189 ms` | `280 ms` |

*Measurement note:* Vercel Hobby routes serverless functions via `bom1` (Mumbai edge) to `iad1` (US East), adding roughly `0.7 to 1.2 s` per API hop. Direct Sarvam STT baseline without that hop measures `155 to 325 ms`.

---

## Security and Guardrails

- **HTTP headers on Vercel Production:** `Strict-Transport-Security` (preload), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on API JSON.
- **Database isolation:** Supabase Row Level Security is enabled on all 7 tables. `id_traits` and `id_access_audit` are strictly revoked from the `anon` role (verified `HTTP 401`, Postgres code `42501`). All cloud writes run server-side through `SUPABASE_SERVICE_ROLE_KEY`.
- **Input and output defenses:** Zod `safeParse` validation, per-IP rate limits (`20 to 45 req/min`), JSON/image/audio byte limits (`413`) and MIME allowlists (`415`), prompt-injection stripping (`sanitizeUserText()`), and non-diagnostic output enforcement (`enforceNonDiagnosticLanguage()`).
- **Secret hygiene:** Gemini, Sarvam, and Supabase service role keys stay server-only and are gitignored in `.env.local`. Full git history scanned clean before publishing this repository.
- **Production auth readiness:** Fail-closed Supabase JWT RBAC is wired in `auth-guard.ts` behind `SANJAY_ENFORCE_AUTH=true` (currently running in disclosed `demo_rbac_unverified` mode pending staff SSO).

---

## Why 5 Hospitals, and How It Scales

<img src="docs/assets/scale_progression.png" alt="Scalability infographic showing progression from 5 central Kanpur demo hospitals to 50+ city-wide facilities and 500+ multi-city state deployments" width="100%" />

Central Kanpur has dozens of hospitals and trauma clinics. The live demo intentionally seeds **5 major trauma nodes** (`Madhuraj`, `LLR`, `Mariampur`, `Regency`, `Fortune`) so bed counts, ICU status, decline flows, and OSRM road routes stay legible on one 3D screen during evaluation.

- **Adding 50 or 500 hospitals requires zero code changes:** Hospitals are rows in the Postgres `hospitals` table (`id`, `lat`, `lng`, `trauma_beds_available`, `icu_full`, `traffic_status`). `score_hospitals_traffic` ranks any `N` records dynamically.
- **Multi-city expansion:** Replace the Kanpur bounding box check with `city_id` partitioning and PostGIS radius queries, switch per-hospital OSRM calls to batched `/table` matrix requests, cluster MapLibre markers at low zoom, and add PgBouncer connection pooling with Upstash Redis rate limiting.

---

## Live vs. Simulated Disclosure

| Live Today | Simulated for Hackathon Demo |
| :--- | :--- |
| Gemini Vision injury detection and bounding boxes | Hospital trauma bed counts and ICU availability |
| Sarvam AI 23 STT / 11 TTS Indic voice pipeline | Road flood/congestion delays (toggleable on `/hospital`) |
| Live OSRM Kanpur street route geometry | Seed scenario coordinates (`DEMO_LOCATION`, labeled in UI) |
| Supabase Postgres cloud sync, RLS, and Realtime pulse | Municipal staff SSO / badge verification (demo audit log) |
| `BarcodeDetector` + offline `jsQR` verification and `409` blocking | Stylized opening earthquake and responder B-roll |

---

## Scope of Improvement

1. **Region pinning (`bom1`):** Move Vercel serverless functions from US East (`iad1`) to Mumbai (`bom1`) on Vercel Pro to cut roughly `0.7 to 1.2 s` per API hop.
2. **Enforced staff authentication:** Enable `SANJAY_ENFORCE_AUTH=true` with hospital SSO and role-scoped JWTs for Restricted ID Vault reads.
3. **Live external hospital and traffic feeds:** Replace simulated capacity and corridor delay inputs with ABDM / HL7 FHIR HMIS integrations and live traffic APIs.
4. **Edge hardening:** Move in-memory rate limits to Upstash Redis / WAF, add a MapLibre-compatible `Content-Security-Policy` header, and enforce `Origin` checks on `POST` routes.
5. **Field resilience:** Add vision schema-retry fallbacks, on-device edge triage inference for offline zones, and pilots with Bluetooth thermal wristband printers.

---

## Local Setup

```bash
git clone https://github.com/Ayush-Mishra6343/sanjay-disaster-agent.git
cd sanjay-disaster-agent
npm install
cp .env.example .env.local
```

Configure `.env.local` with your own keys (never commit `.env.local`):

```env
GEMINI_API_KEY=your_gemini_key
SARVAM_API_KEY=your_sarvam_key
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

Run the app and live test suites:

```bash
npm run dev
# In another shell:
$env:SANJAY_TEST_URL = "http://localhost:3000"   # PowerShell (or export on bash)
node scripts/test-agent.mjs
node scripts/test-evaluator-regressions.mjs
```

---

## Team and References

- **Team:** Amperial (Solo Entry) | **Developer:** Ayush Mishra
- **Standards and APIs:** START Mass-Casualty Triage Protocol, OpenStreetMap and OSRM, MapLibre GL JS, Health Icons (24px Outline), Sarvam AI, Google Gemini API, Supabase Postgres and RLS.
- **Additional Docs:** [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | [docs/PPT_SECURITY_SLIDE.md](docs/PPT_SECURITY_SLIDE.md) | [docs/DEMO_SCRIPT_FINAL.md](docs/DEMO_SCRIPT_FINAL.md)
