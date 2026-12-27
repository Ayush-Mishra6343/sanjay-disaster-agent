<div align="center">

<!-- Animated self-contained vector hero banner (zero external CDN dependency) -->
<img src="docs/assets/hero_banner.svg" alt="SANJAY: Every survivor deserves a way back home. Animated Kanpur radar and OSRM reroute corridor." width="100%" />

<br />

[![Live Production](https://img.shields.io/badge/LIVE_DEMO-sanjay--disaster--agent.vercel.app-059669?style=for-the-badge)](https://sanjay-disaster-agent.vercel.app)
[![Tests](https://img.shields.io/badge/LIVE_TESTS-44%2F44_PASSING-059669?style=for-the-badge)](#verification-and-benchmarks)
[![API Routes](https://img.shields.io/badge/API_ROUTES-10_TYPED-0284C7?style=for-the-badge)](#api-surface-and-limits)
[![Indic Speech](https://img.shields.io/badge/SARVAM_SPEECH-23_STT_%2F_11_TTS-7C3AED?style=for-the-badge)](#multilingual-voice-pipeline)
[![Supabase RLS](https://img.shields.io/badge/SUPABASE-7_RLS_TABLES-10B981?style=for-the-badge&logo=supabase&logoColor=white)](#state-machine-and-database-rls)
[![Next.js](https://img.shields.io/badge/NEXT.JS-15_APP_ROUTER-090D16?style=for-the-badge&logo=next.js)](https://nextjs.org)

<br />

**[Live App](https://sanjay-disaster-agent.vercel.app)** &nbsp;|&nbsp;
**[Architecture](#system-architecture)** &nbsp;|&nbsp;
**[Voice Pipeline](#multilingual-voice-pipeline)** &nbsp;|&nbsp;
**[Live Captures](#feature-walkthrough)** &nbsp;|&nbsp;
**[Benchmarks](#verification-and-benchmarks)** &nbsp;|&nbsp;
**[Security](#security-and-guardrails)** &nbsp;|&nbsp;
**[Scalability](#why-5-hospitals-and-how-it-scales)** &nbsp;|&nbsp;
**[Setup](#local-setup)**

<br />

<img src="docs/assets/kpi_strip.svg" alt="SANJAY live metrics: 44/44 passing tests, 289 ms 0-LLM safety guard, 23/11 Indic speech, 201 ms OSRM street ETA, 409 decoy QR block" width="100%" />

</div>

<br />

> [!IMPORTANT]
> **Built solo in 30 hours by Ayush Mishra (Team Amperial)** for the **Cosmicraft AI Agent Hackathon 2026**.  
> Every metric, test result, and UI screenshot below comes from the live production deployment at **[sanjay-disaster-agent.vercel.app](https://sanjay-disaster-agent.vercel.app)** running against real central Kanpur OpenStreetMap geometry, Google Gemini, Sarvam AI, and Supabase Postgres with Row Level Security.

<div align="center">
  <img src="docs/assets/hero_map_verified.png" alt="SANJAY 3D central Kanpur command map showing SJ-044 verified arrival at LLR Hospital (12:36:16 IST) and grounded Hindi voice confirmation" width="100%" />
  <sub><b>Live production capture:</b> 3D central Kanpur command map with real OpenStreetMap building footprints, glowing OSRM corridor, <code>SJ-044</code> verified at LLR Hospital (<code>12:36:16 IST</code>), and grounded Hindi voice confirmation.</sub>
</div>

<br />

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Quick Navigation

| Section | What You Will Find |
| :--- | :--- |
| [The Problem](#the-problem) | The four disaster-response failure modes SANJAY fixes |
| [Six Coordinated Modules](#six-coordinated-modules) | `DRISHTI`, `KAVACH`, `SAARTHI`, `VAANI`, `MUDRA`, and `SETU` |
| [System Architecture](#system-architecture) | Animated 4-layer architecture map and all 7 app routes |
| [State Machine and Database RLS](#state-machine-and-database-rls) | Exact 8-state `STATUS_RANK` machine and 5+2 Postgres vault separation |
| [End-to-End Rescue Flow](#end-to-end-rescue-flow) | Verified `SJ-044` Mermaid sequence diagram |
| [Multilingual Voice Pipeline](#multilingual-voice-pipeline) | Sarvam `saaras:v4` / `bulbul:v4-flash` and 0-LLM clause-scoped negation guard |
| [Feature Walkthrough](#feature-walkthrough) | Live screenshots across intake, routing, voice, QR proof, and family search |
| [API Surface and Limits](#api-surface-and-limits) | All 10 endpoints with exact rate limits, byte caps, and timeouts |
| [Verification and Benchmarks](#verification-and-benchmarks) | `p50` latency chart, `44/44` live tests, `12/12` burst stability, page loads |
| [Security and Guardrails](#security-and-guardrails) | Headers, RLS isolation, prompt-injection scrubbing, secret hygiene |
| [Why 5 Hospitals, and How It Scales](#why-5-hospitals-and-how-it-scales) | `5 -> 50 -> 500+` facility progression and roadmap |
| [Live vs. Simulated Disclosure](#live-vs-simulated-disclosure) | Transparent boundary between live integrations and demo feeds |

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## The Problem

When an earthquake or flood hits a dense Indian city, four operational failures compound inside the first hour:

| Failure Mode | Real-World Impact | How SANJAY Fixes It |
| :--- | :--- | :--- |
| **Unidentified casualties** | Unconscious survivors cannot give a name. Paper triage tags tear, soak, or swap in transit. | Creates one persistent case ID (`SJ-044`), stores photo observations, and prints privacy-safe QR wristbands with zero personal data inside the URL. |
| **Overloaded nearest ER** | Dispatching every ambulance to the closest hospital fills one ICU while open trauma beds minutes away stay unused. | Ranks all hospitals by trauma bed count, ICU status, and live OSRM road delays. Human dispatch approves every reroute before routing commits. |
| **Noisy multilingual radio** | Field audio mixes Hindi, English, and regional languages. Naive LLM prompts turn questions or negations ("no vomiting") into fake alerts. | Runs a deterministic 0-LLM clause-scoped negation guard (`289 ms` p50) before LLM fallback across 23 STT and 11 TTS Indian languages. |
| **Privacy loss during family search** | Posting casualty face photos exposes vulnerable patients, and mud degrades clothing clues. | Isolates identifying traits (tattoos, watches, bangles) inside a server-only Restricted ID Vault, ranks durable marks above clothing, masks callback numbers, and publishes zero victim photos. |

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Six Coordinated Modules

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>DRISHTI</h3>
      <p><sub><code>/field</code> · <code>/api/vision</code></sub></p>
      <p>Extracts visible injuries from one photo using Gemini Vision (<code>gemini-3-flash-preview</code>), pins findings onto a zoomable front/back body chart, and drafts a triage suggestion without silently assigning priority.</p>
    </td>
    <td width="33%" valign="top">
      <h3>KAVACH</h3>
      <p><sub><code>/api/voice/ask</code> · Postgres RLS</sub></p>
      <p>Separates clinical notes from identifying traits inside the Restricted ID Vault, scrubs prompt injections, enforces non-diagnostic wording, and fires <code>Alert v2</code> on true danger clauses in <code>289 ms</code> p50.</p>
    </td>
    <td width="33%" valign="top">
      <h3>SAARTHI</h3>
      <p><sub><code>/</code> · <code>/hospital</code> · <code>/api/agent</code></sub></p>
      <p>Scores every hospital row in Postgres using bed capacity, ICU status, and OSRM road ETAs (<code>201 ms</code> p50). Waits for explicit human approval before committing a reroute.</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h3>VAANI</h3>
      <p><sub><code>VoiceBar</code> · <code>/api/voice/*</code></sub></p>
      <p>Listens in <strong>23</strong> Indian languages (<code>saaras:v4</code>) and speaks in <strong>11</strong> (<code>bulbul:v4-flash</code>). Arrival answers read strictly from the verified database record.</p>
    </td>
    <td width="33%" valign="top">
      <h3>MUDRA</h3>
      <p><sub><code>/tag</code> · <code>/api/agent/verify-qr</code></sub></p>
      <p>Prints thermal-style privacy-safe URL wristbands (zero PII inside QR). Decodes via <code>BarcodeDetector</code> and offline <code>jsQR</code>. Blocks wrong tags (<code>409 TAG_MISMATCH</code>) and requires acceptance plus <code>Alert v2</code> ack.</p>
    </td>
    <td width="33%" valign="top">
      <h3>SETU</h3>
      <p><sub><code>/family</code> · <code>/api/agent/reunify</code></sub></p>
      <p>Hindi/English search ranking durable marks (tattoo, watch, silver bangle) above clothing clues. Zero public victim photos, masked callback numbers, and mandatory in-person Help Desk verification.</p>
    </td>
  </tr>
</table>

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## System Architecture

<img src="docs/assets/arch_animated.svg" alt="Animated 4-layer architecture diagram showing Client PWA, 10 Typed API Routes with Edge Security, Agent and AI Proxies with 13-key Gemini pool, and Supabase Postgres 7 RLS tables plus OSRM" width="100%" />

### Registered Orchestrator Tools (Verified Live from `GET /api/health`)

| Tool Name | Purpose |
| :--- | :--- |
| `assess_red_flags` | Evaluates clause-scoped English and Hindi danger signs with negation awareness. |
| `score_hospitals_traffic` | Ranks hospitals dynamically by trauma beds, ICU status, and traffic-adjusted ETA. |
| `plan_reroute` | Builds a reasoned reroute recommendation requiring explicit human approval. |
| `verify_qr_handoff` | Enforces acceptance, `Alert v2` ack, and exact `tagId` match before arrival lock. |
| `check_status_evidence` | Grounds arrival replies in verified case state and timestamps. |
| `draft_reunification_query` | Expands bilingual family clues while ranking durable marks above clothing. |

### Application Routes

| Route | Label | Role |
| :--- | :--- | :--- |
| `/` | **Live Map** | 3D MapLibre GL central Kanpur command map, 2D/list fallback, `Activity` / `Hospitals` / `ID Match` drawer, and spotlight `VoiceBar`. |
| `/command` | *Redirect* | Redirects cleanly (`307/308`) to `/`. |
| `/field` | **Add Patient** | `New Person` tag creation, live Vision analysis, zoomable body chart, collapsed Restricted ID Vault, honest GPS/demo badge, and START triage selector. |
| `/hospital` | **Hospitals** | ER queue, decline/reroute/accept controls, `Alert v2` banner, webcam + image-upload QR scanner, and cross-device scanned wristband view. |
| `/family` | **Find Family** | Bilingual Hindi/English durable-mark search, zero public victim photos, callback inquiry form, and masked contact log. |
| `/tag` | **QR Wristbands** | Printable thermal receipts pairing the active patient with a real second patient tag from the live map (`SJ-042` or `SJ-019`). |
| `/health` | **System Health** | Internal live API, model, key-pool count, and tool diagnostics (zero secret values exposed; hidden from primary responder navbar). |

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## State Machine and Database RLS

<img src="docs/assets/state_machine_rls.svg" alt="Animated 8-state patient lifecycle (STATUS_RANK 0 to 6) and Supabase Postgres 5 operational plus 2 restricted vault RLS tables" width="100%" />

> [!NOTE]
> Showing all **8 live states** from `src/lib/sanjay-store.tsx` (`CAPTURED` Rank 0 through `ARRIVED_QR_VERIFIED` Rank 6) and exact Postgres table names (`hospitals`, `rescue_cases`, `clinical_observations`, `agent_traces`, `family_inquiries`, plus revoked vault tables `id_traits` and `id_access_audit`).

### Engineering Invariants Enforced in Code

1. **Case-bound asynchronous vision:** In-flight `/api/vision` responses cancel or discard if `activeTagId` changes, preventing delayed results from attaching to another patient.
2. **Idempotent bed reservation:** `hospitalAccept()` checks `reservedHospitalIds` before decrementing `traumaBeds` (`2` to `1` once). Repeat clicks never double-decrement beds; rerouting releases the prior hold.
3. **Authoritative QR arrival gate:** `ARRIVED_QR_VERIFIED` requires prior acceptance, `Alert v2` ack (when active), matching `tagId`, and server `HTTP 200`. Failures never flip local arrival state.
4. **Monotonic cloud sync:** `pullFromCloud()` in `src/lib/sanjay-store.tsx` enforces `STATUS_RANK` (`0` to `6`), preserves `priorStatus` across `DETERIORATION_UPDATE`, and defers overwrites while `hasPendingLocalPush` is active.
5. **Server-side arrival overwrite guard:** `POST /api/cases` rejects any batch write attempting to downgrade an existing `ARRIVED_QR_VERIFIED` row (verified live: `skippedArrived: 1`).
6. **Cross-device QR auto-promotion:** Scanning a wristband URL on a fresh phone renders the privacy-safe summary immediately and auto-promotes to the full live record (`matchedQrRef`) once cloud sync delivers it.
7. **Zero fake decoy tags:** Mix-up checks pair the active patient against a real second tag from the live map (`SJ-042`, or `SJ-019` when viewing `SJ-042`).

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## End-to-End Rescue Flow

```mermaid
sequenceDiagram
    actor R as Field Responder
    participant F as Add Patient (/field)
    participant A as Agent & Guards
    participant D as Supabase Postgres
    participant H as Hospital ER (/hospital)
    actor Fam as Family (/family)

    R->>F: Click New Person (creates SJ-044) and attach photo
    F->>A: POST /api/vision (case-bound)
    A-->>F: Forehead laceration + AI suggests RED (ID clues vaulted)
    R->>F: Confirm RED (human decision), then alert Madhuraj
    F->>D: Debounced cloud push (250 ms)
    H->>A: Madhuraj declines (0 beds, ICU full)
    A-->>H: SAARTHI ranks 5 Kanpur hospitals via OSRM, recommends LLR
    R->>H: Approve Reroute, then LLR clicks Accept Request (2 to 1 bed)
    R->>A: Hindi Q1: Sanjay, kya ye aspatal pahunch gaye?
    A-->>R: Not yet. Hospital accepted, QR confirmation pending.
    R->>A: No bleeding. The patient is unconscious.
    A-->>H: 0-LLM clause guard (289 ms) fires Alert v2 (locks QR scanner)
    H->>H: Acknowledge v2, scan SJ-042 (409 TAG_MISMATCH blocked)
    H->>A: Scan SJ-044 via POST /api/agent/verify-qr (HTTP 200)
    A-->>D: Lock ARRIVED_QR_VERIFIED + server timestamp (12:36:16 IST)
    R->>A: Repeat Hindi Q2
    A-->>R: Yes. LLR Hospital confirmed arrival by QR at 12:36:16 IST.
    Fam->>D: Search durable clues (no public photos, masked callback)
```

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Multilingual Voice Pipeline

`VAANI` proxies **Sarvam AI** on the server so API keys never enter browser bundles:
- **Speech-to-Text (`saaras:v4`):** **23** Indian languages via `POST /api/voice/stt` (`10 MB` cap, `7 s` timeout).
- **Text-to-Speech (`bulbul:v4-flash`):** **11** Indian languages via `POST /api/voice/tts` (speaker allowlist, `2,000` char cap).
- **Orchestrator (`gemini-3-flash-preview`):** **13-key failover pool**, `maxTurns: 4`, grounded in live case records.

### Deterministic Clause-Scoped Safety Guard (`289 ms` p50, Zero LLM Wait)

```mermaid
flowchart LR
    U["Voice / Text Input"] --> S["sanitizeUserText<br/>strip injection and control chars"]
    S --> Q{"Arrival Status<br/>Fast Path?"}
    Q -->|"Yes"| DB["Read Live Case Record<br/>grounded HI/EN reply"]
    Q -->|"No"| N{"Clause-Scoped<br/>Negation Split"}
    N -->|"ulti nahi hui or question"| OK["Log safely, no escalation"]
    N -->|"no bleeding, unconscious"| V2["Fire Alert v2<br/>lock QR until Ack"]
    N -->|"Open-ended"| LLM["Gemini Orchestrator<br/>+ non-diagnostic guard"]
```

<img src="docs/assets/ui_vaani_picker.png" alt="Sarvam Multilingual language picker showing 23 STT and 11 TTS Indian languages on the Live Map VoiceBar" width="100%" />

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Feature Walkthrough

### 1. Field Intake, Zoomable Body Chart, and Restricted ID Vault (`/field`)

<img src="docs/assets/ui_field_body.jpg" alt="Add Patient page showing SJ-044 forehead laceration, zoomable body chart, AI suggests RED banner, and Restricted ID Vault" width="100%" />

`DRISHTI` maps visible injuries onto the interactive body chart. Clicking the forehead zooms in cleanly. `AI suggests RED` always waits for explicit human confirmation, and identifying clues stay locked inside the Restricted ID Vault.

### 2. Five Distinct Kanpur Hospitals and Traffic-Aware Routing (`/`)

<img src="docs/assets/ui_hospitals_5.png" alt="Live 3D Kanpur map with Activity, Hospitals (5), and ID Match tabs showing LLR accepted and Madhuraj declined" width="100%" />

After Madhuraj declines (`0 beds`, `ICU Full`), `SAARTHI` ranks all five central Kanpur hospitals (`LLR`, `Mariampur`, `Regency`, `Fortune`, `Madhuraj`) using capacity and OSRM road geometry (`201 ms` p50). Accepting at LLR reserves one trauma bed (`2` to `1`) idempotently and renders the glowing route corridor.

### 3. Authoritative QR Arrival Proof (`409` Mismatch Block vs. Verified Receipt)

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/ui_qr_mismatch.png" alt="Uploaded wrong QR wristband SJ-042 blocked with 409 TAG_MISMATCH" width="100%" />
      <p align="center"><b>Wrong tag blocked:</b> uploaded QR PNG for <code>SJ-042</code> rejected with <code>409 TAG_MISMATCH</code>. Arrival is not recorded.</p>
    </td>
    <td width="50%">
      <img src="docs/assets/ui_qr_verified.png" alt="Uploaded valid QR wristband SJ-044 verified with server timestamp 12:36:16 IST" width="100%" />
      <p align="center"><b>Valid tag verified:</b> uploaded QR PNG for <code>SJ-044</code> confirmed with server receipt timestamp <code>12:36:16 IST</code>.</p>
    </td>
  </tr>
</table>

### 4. Privacy-Safe Family Reunification (`SETU` at `/family`)

<img src="docs/assets/ui_family_match.png" alt="Find Family page matching bird tattoo, black watch, and blue shirt to SJ-042 with clothing-only warning on SJ-043 and zero victim photos" width="100%" />

Durable marks (tattoo, watch, silver bangle) rank above clothing clues (mud ruins shirts). Victim photos are never exposed publicly, every lead requires in-person verification, and logged callback phone numbers are masked (`98••••3210`).

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## API Surface and Limits

<details open>
<summary><b>All 10 Typed Next.js App Router Endpoints (exact limits verified from source)</b></summary>

| Endpoint | Method | Rate Limit (per IP) | Payload / Media Cap | Timeout | Key Safeguard |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `/api/health` | `GET` | none (read-only) | none | default | `no-store` JSON; reports 6 tools & key-pool size only |
| `/api/cases` | `GET` / `POST` | `60/m` GET · `40/m` POST | `64 KB` JSON (`limit 100`) | default | Kanpur bounds, Zod, `ARRIVED_QR_VERIFIED` overwrite guard; vault excluded |
| `/api/route-geometry` | `GET` | `45/m` | query coords | `5 s` | Returns `400` on missing/blank coords; corridor arc fallback |
| `/api/agent` | `POST` | `30/m` | `128 KB` JSON (`413`) | default | 6-tool orchestrator, `maxTurns: 4`, Zod validation |
| `/api/agent/verify-qr` | `POST` | `40/m` | `32 KB` JSON | default | Returns `409` on mismatch, missing hospital, or missing ack |
| `/api/agent/reunify` | `POST` | `20/m` | `64 KB` JSON | default | Role check + `authMode` disclosure; durable marks first |
| `/api/vision` | `POST` | `20/m` | `8 MB` image (`415`) | default | MIME allowlist, non-diagnostic output guard |
| `/api/voice/ask` | `POST` | `35/m` | `32 KB` JSON | `15 s` | Injection scrub, 0-LLM clause negation guard |
| `/api/voice/stt` | `POST` | `25/m` | `10 MB` audio (`415`) | `7 s` | Sarvam `saaras:v4` proxy (23 languages) |
| `/api/voice/tts` | `POST` | `25/m` | `16 KB` JSON | `7 s` | Sarvam `bulbul:v4-flash` proxy (11 langs, speaker allowlist) |

</details>

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Verification and Benchmarks

Measured directly against live production (`https://sanjay-disaster-agent.vercel.app`). Raw numbers live in [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md).

<div align="center">
  <img src="docs/assets/bench_p50_latency.png" alt="Horizontal bar chart showing live production median latencies from 201 ms OSRM route to 1,443 ms Hindi STT" width="90%" />
</div>

### Automated & Live E2E Suites

| Suite / Check | Result | Verified Scope |
| :--- | :---: | :--- |
| `scripts/test-agent.mjs` | **26 / 26 PASS** | Routing, ICU-full skip, Hindi negation guard, clause negation, prompt injection, `409` decoy QR, `413` oversized payload, `400` malformed JSON, RBAC, OSRM geometry. |
| `scripts/test-evaluator-regressions.mjs` | **18 / 18 PASS** | Missing/blank coords (`400`), question vs. deterioration voice checks, offline SW caches, all 6 main routes (`HTTP 200`), `/command` redirect. |
| Parallel burst (`12x POST /api/agent`) | **12 / 12 HTTP 200** | `0` errors, `0` crashes (`4,546 ms` p50). |
| `SJ-044` live E2E Chrome walkthrough | **13 / 13 PASS** | Creation, Madhuraj decline, LLR accept, `Alert v2`, wrong-tag block, QR verify, Hindi voice before/after arrival. |
| Cross-device QR auto-promotion (`SJ-045`) | **PASS** | Fresh browser with empty `localStorage` auto-promoted URL wristband onto live map and dropdown via cloud sync. |
| Gemini Vision live simulation (7 subtle photos) | **7 / 7 HTTP 200** | `4.1 s` min, `8.6 s` p50, `18.8 s` max (first attempt, zero `429`s). |

<details>
<summary><b>Page Load Latencies (5 runs each, 100% HTTP 200)</b></summary>

| Route | `/` | `/field` | `/hospital` | `/family` | `/tag` | `/health` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **p50 (median)** | `434 ms` | `638 ms` | `782 ms` | `323 ms` | `189 ms` | `280 ms` |

*Routing note:* Vercel Hobby routes requests from `bom1` (Mumbai edge) to `iad1` (US East), adding roughly `0.7 to 1.2 s` per API hop. Direct Sarvam STT baseline without that hop measures `155 to 325 ms`.

</details>

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Security and Guardrails

- **App-level HTTP headers (`next.config.ts`):** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self)`. Vercel enforces `Strict-Transport-Security` at the edge, and `secureJson()` sets `Cache-Control: no-store` on API JSON.
- **Database isolation:** Supabase Row Level Security is enabled on all 7 tables. `id_traits` and `id_access_audit` are strictly revoked from `anon` (verified `HTTP 401`, Postgres code `42501`). All cloud writes execute server-side through `SUPABASE_SERVICE_ROLE_KEY`.
- **AI & input defenses:** Zod `safeParse` validation, sliding-window per-IP rate limits (`20 to 60 req/min`), strict JSON/image/audio byte caps (`413`) and MIME allowlists (`415`), prompt-injection stripping (`sanitizeUserText()`), and non-diagnostic output enforcement (`enforceNonDiagnosticLanguage()`).
- **Secret hygiene:** Gemini (`13`-key failover pool), Sarvam, and Supabase service role keys stay server-only and are gitignored in `.env.local`. Full git history scanned clean before making this repository public.
- **Production auth readiness:** Fail-closed Supabase JWT RBAC is wired in `src/lib/security/auth-guard.ts` behind `SANJAY_ENFORCE_AUTH=true` (running in disclosed `demo_rbac_unverified` mode pending municipal SSO).

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Why 5 Hospitals, and How It Scales

<img src="docs/assets/scale_progression.png" alt="Scalability infographic showing progression from 5 central Kanpur demo hospitals to 50+ city-wide facilities and 500+ multi-city state deployments" width="100%" />

Central Kanpur has dozens of hospitals and trauma clinics. The live demo seeds **5 major trauma nodes** (`Madhuraj`, `LLR`, `Mariampur`, `Regency`, `Fortune`) so bed counts, ICU status, decline flows, and OSRM road routes stay readable on one 3D screen during evaluation.

- **Adding 50 or 500 hospitals requires zero code changes:** Hospitals are rows in the Postgres `hospitals` table (`id`, `lat`, `lng`, `trauma_beds_available`, `icu_full`, `traffic_status`). `score_hospitals_traffic` ranks any `N` records dynamically.
- **City-to-state architecture:** Replace the Kanpur bounding box with `city_id` partitioning and PostGIS radius queries, switch per-hospital OSRM calls to batched `/table` ETA matrices, cluster MapLibre markers at low zoom, and pair PgBouncer pooling with Upstash Redis rate limits.

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Live vs. Simulated Disclosure

| Live Today | Simulated for Hackathon Demo |
| :--- | :--- |
| Gemini Vision injury detection and bounding boxes | Hospital trauma bed counts and ICU availability |
| Sarvam AI 23 STT / 11 TTS Indic voice pipeline | Road flood/congestion delays (toggleable on `/hospital`) |
| Live OSRM Kanpur street route geometry | Seed scenario coordinates (`DEMO_LOCATION`, labeled in UI) |
| Supabase Postgres cloud sync, RLS, and Realtime pulse | Municipal staff SSO / badge verification (demo audit log) |
| `BarcodeDetector` + offline `jsQR` verification and `409` blocking | Stylized opening earthquake and responder B-roll |

## Scope of Improvement

1. **Region pinning (`bom1`):** Move Vercel serverless functions from US East (`iad1`) to Mumbai (`bom1`) on Vercel Pro to cut roughly `0.7 to 1.2 s` per API hop.
2. **Enforced staff authentication:** Enable `SANJAY_ENFORCE_AUTH=true` with hospital SSO and role-scoped JWTs for Restricted ID Vault reads.
3. **Live external hospital and traffic feeds:** Replace simulated capacity and corridor delays with ABDM / HL7 FHIR HMIS integrations and live traffic APIs.
4. **Edge hardening:** Move in-memory rate limits to Upstash Redis / WAF, add a MapLibre-safe `Content-Security-Policy` header, and enforce `Origin` checks on `POST` routes.
5. **Field resilience:** Add vision schema-retry fallbacks, on-device triage inference for offline zones, and pilots with Bluetooth thermal wristband printers.

<img src="docs/assets/divider_pulse.svg" width="100%" alt="" />

## Local Setup

```bash
git clone https://github.com/Ayush-Mishra6343/sanjay-disaster-agent.git
cd sanjay-disaster-agent
npm install
cp .env.example .env.local
```

<details>
<summary><b>Environment variables (never commit <code>.env.local</code>)</b></summary>

```env
GEMINI_API_KEY=your_gemini_key
SARVAM_API_KEY=your_sarvam_key
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

</details>

```bash
npm run dev
# In another shell:
$env:SANJAY_TEST_URL = "http://localhost:3000"   # PowerShell (use export on bash/zsh)
node scripts/test-agent.mjs
node scripts/test-evaluator-regressions.mjs
```

---

<div align="center">

**Team Amperial (Solo Entry)** · **Ayush Mishra**

<sub>START Mass-Casualty Triage Protocol · OpenStreetMap &amp; OSRM · MapLibre GL JS · Health Icons · Sarvam AI · Google Gemini API · Supabase Postgres RLS</sub>

<br />

<sub>[Benchmarks](docs/BENCHMARKS.md) &nbsp;·&nbsp; [Security Slide Copy](docs/PPT_SECURITY_SLIDE.md) &nbsp;·&nbsp; [Demo Script](docs/DEMO_SCRIPT_FINAL.md)</sub>

</div>
