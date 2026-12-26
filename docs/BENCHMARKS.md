# SANJAY — Live Production Benchmark Report

> **Target URL:** `https://sanjay-disaster-agent.vercel.app` (`d3f7116`)  
> **Observed Vercel Routing:** `bom1::iad1` (Mumbai edge → US East serverless function; moving functions to Mumbai `bom1` on Vercel Pro would cut ~600–1,000 ms per hop)  
> **Raw JSON:** `recordings/benchmark_results.json`

---

## 1. Page Loads (5 runs each, `100% HTTP 200`)

| Route | Min | p50 (Median) | p95 | Max |
| :--- | ---: | ---: | ---: | ---: |
| `/` (Command Center) | `245 ms` | **`434 ms`** | `2,272 ms` | `2,272 ms` |
| `/field` (Rapid Intake) | `162 ms` | **`638 ms`** | `1,502 ms` | `1,502 ms` |
| `/hospital` (Hospital ER) | `138 ms` | **`782 ms`** | `1,141 ms` | `1,141 ms` |
| `/family` (Family Help Desk) | `92 ms` | **`323 ms`** | `517 ms` | `517 ms` |
| `/tag` (Thermal QR Tags) | `123 ms` | **`189 ms`** | `848 ms` | `848 ms` |
| `/health` (System Health) | `90 ms` | **`280 ms`** | `603 ms` | `603 ms` |

---

## 2. Core Orchestrator, Routing, QR & Privacy APIs (`100% expected status`)

| Endpoint | Runs | Min | p50 | p95 | Max | Status |
| :--- | :---: | ---: | ---: | ---: | ---: | :--- |
| `GET /api/health` | 6 | `282 ms` | **`314 ms`** | `934 ms` | `934 ms` | `200` (6/6) |
| `GET /api/route-geometry` (live OSRM Kanpur) | 5 | `134 ms` | **`201 ms`** | `837 ms` | `837 ms` | `200` (5/5) |
| `POST /api/agent/reunify` (RBAC + durable-mark match) | 5 | `653 ms` | **`664 ms`** | `876 ms` | `876 ms` | `200` (5/5) |
| `POST /api/agent/verify-qr` (decoy mismatch block) | 4 | `666 ms` | **`682 ms`** | `712 ms` | `712 ms` | `409` (4/4) |
| `POST /api/agent/verify-qr` (valid confirmation) | 6 | `644 ms` | **`738 ms`** | `1,254 ms` | `1,254 ms` | `200` (6/6) |
| `POST /api/agent` (6-tool hospital reroute) | 6 | `4,070 ms` | **`5,123 ms`** | `8,168 ms` | `8,168 ms` | `200` (6/6) |

---

## 3. Sarvam Multilingual Voice Pipeline (23 STT · 11 TTS)

| Stage / Language | Runs | Min | p50 | p95 | Max | Status |
| :--- | :---: | ---: | ---: | ---: | ---: | :--- |
| **`ASK` `safety_guard` (0-LLM fast path)** | 5 | `254 ms` | **`289 ms`** | `986 ms` | `986 ms` | `200` (5/5) |
| **`STT` `saaras:v4` (16 kHz mono WAV, HI)** | 5 | `1,221 ms` | **`1,443 ms`** | `3,260 ms` | `3,260 ms` | `200` (5/5) |
| `ASK` Gemini (`hi-IN`) | 2 | `1,351 ms` | **`1,351 ms`** | `3,931 ms` | `3,931 ms` | `200` (2/2) |
| `ASK` Gemini (`mr-IN` — Marathi) | 2 | `1,547 ms` | **`1,547 ms`** | `4,280 ms` | `4,280 ms` | `200` (2/2) |
| `ASK` Gemini (`ta-IN` — Tamil) | 2 | `1,646 ms` | **`1,646 ms`** | `1,942 ms` | `1,942 ms` | `200` (2/2) |
| `ASK` Gemini (`en-IN`) | 2 | `3,201 ms` | **`3,201 ms`** | `3,479 ms` | `3,479 ms` | `200` (2/2) |
| `ASK` Gemini (`bn-IN` — Bengali, 1 cold spike) | 2 | `4,109 ms` | **`4,109 ms`** | `22,454 ms` | `22,454 ms` | `200` (2/2) |
| `TTS` `bulbul:v4-flash` (`mr-IN` — Marathi) | 2 | `1,925 ms` | **`1,925 ms`** | `2,442 ms` | `2,442 ms` | `200` (2/2) |
| `TTS` `bulbul:v4-flash` (`en-IN`) | 2 | `2,185 ms` | **`2,185 ms`** | `4,055 ms` | `4,055 ms` | `200` (2/2) |
| `TTS` `bulbul:v4-flash` (`ta-IN` — Tamil) | 2 | `2,381 ms` | **`2,381 ms`** | `2,432 ms` | `2,432 ms` | `200` (2/2) |
| `TTS` `bulbul:v4-flash` (`bn-IN` — Bengali) | 2 | `2,442 ms` | **`2,442 ms`** | `2,657 ms` | `2,657 ms` | `200` (2/2) |
| `TTS` `bulbul:v4-flash` (`hi-IN`) | 2 | `3,748 ms` | **`3,748 ms`** | `5,229 ms` | `5,229 ms` | `200` (2/2) |

*Note on direct Sarvam API baseline (no Vercel `iad1` detour): `saaras:v4` measures **155–325 ms** direct; switching Vercel serverless region from `iad1` to `bom1` removes most of the extra ~1.1 s round-trip.*

---

## 4. Live Gemini Vision (`gemini-3.1-flash-lite` Fallback, 7 Real Subtle Photos)

Measured in the v2 end-to-end browser simulation (`recordings/simulation_report_v2_10_patients.json`): **`7/7 HTTP 200` on attempt #1** (`0` 429s).

- **Min:** `4,066 ms` (`SJ-047`, eyeglasses + brow mole + bandaged leg)
- **p50 (Median):** **`8,610 ms`** (`SJ-049`, hoodie + brow plaster + backpack)
- **Max:** `18,751 ms` (`SJ-045`, olive checked shirt + temple gauze + silver watch)

*(Note: the standalone benchmark script's Vision payload used a wrong field name and returned `400` in 1.6–2.0 s; numbers above are the verified live browser `HTTP 200` timings from `simulation_report_v2_10_patients.json`.)*

---

## 5. Concurrent Burst Stability (`12×` Parallel `POST /api/agent`)

- **Success rate:** **`12 / 12 HTTP 200` (0 errors, 0 crashes)**
- **Total wall time:** `19,683 ms`
- **p50:** **`4,546 ms`** | **p95 / Max:** `19,682 ms`

---

## Key Engineering Takeaways for Judges
1. **Life-safety voice runs 5×–14× faster than LLM:** deterministic `safety_guard` triggers `Alert v2` in **`289 ms` p50** (zero LLM wait).
2. **Authoritative QR & RBAC stay sub-second:** `verify-qr` confirms in **`738 ms`**, rejects decoys (`409`) in **`682 ms`**, and `reunify` runs in **`664 ms`**.
3. **Real bottleneck identified honestly:** Vercel Hobby routes serverless functions to `iad1` (US East) rather than `bom1` (Mumbai), adding ~0.7–1.2 s per request; pinning to `bom1` is the single highest-ROI optimization for production.
