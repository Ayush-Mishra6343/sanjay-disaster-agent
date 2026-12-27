# PPT Slide Copy — Security, Guardrails & Production Readiness

> **Recommended slot:** Merge into **Slide 8 (Architecture & Security)** or **Slide 9 (Benchmarks & Reliability)** to stay inside Cosmicraft's **10-slide hard cap**.

---

## Slide Headline
**Safety Guardrails & Defense-in-Depth**
*Deterministic safety around probabilistic AI — every route protected, honest about demo vs. production.*

---

## 3-Column Visual Layout

### Column 1 — AI & Clinical Safety (`KAVACH`)
- **Zero-LLM safety fast path** (`289 ms` p50): Hindi/English clause-scoped red-flag detection (`"no bleeding, patient is unconscious"` escalates; `"उल्टी नहीं हुई"` and questions do not).
- **Prompt-injection & secret scrubbing:** `sanitizeUserText()` strips `<system>`, `ignore previous instructions`, API-key probes, and control characters before & after LLM calls.
- **Non-diagnostic output guard:** `enforceNonDiagnosticLanguage()` blocks definitive diagnoses or identity claims; human medic always sets final triage.
- **Server-authoritative gates:** `MUDRA` QR arrival requires hospital acceptance + Alert `v2` acknowledgement + server `200` (wrong tag blocked with `409` in `682 ms`). Allowlisted routes only.

### Column 2 — API, Edge & Privacy Hardening
- **Validation & abuse caps on all 10 API routes:** Zod `safeParse`, per-IP rate limits (`20–60 req/min` → `429`), strict payload caps (`16–128 KB` JSON, `8M` base64 chars image, `10 MB` audio + MIME allowlist → `413/415`).
- **Live HTTP security headers** (Vercel Production): `HSTS (preload)`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on API JSON.
- **Privacy separation:** Restricted ID Vault separates tattoos/watches/clothing from the public ER feed (`0` victim face photos on `/family`).
- **Server-only secrets:** Vision & Voice API keys never enter browser bundles.

### Column 3 — Verified Today vs. Production Upgrade Path
- **Verified live:**
  - `44/44` live automated checks (`26` agent/security + `18` evaluator regressions)
  - `12/12` parallel `/api/agent` burst (`0` crashes)
  - Full `SJ-044` E2E flow (`0` runtime/network errors)
- **Honest production upgrades (post-hackathon):**
  - Flip `SANJAY_ENFORCE_AUTH=true` (fail-closed Supabase JWT RBAC code already built; currently `demo_rbac_unverified`)
  - Move in-memory rate limiter → **Upstash Redis / Vercel WAF**
  - Add strict MapLibre-safe **`Content-Security-Policy` (CSP)** + `POST` `Origin` check
  - Execute `supabase/schema.sql` for persistent append-only audit logs & rotate demo keys

---

## Tiny Bottom Callout Strip (Metric Pills)
`289 ms` **0-LLM Safety Guard**  ·  `682 ms` **Decoy QR `409` Block**  ·  `664 ms` **RBAC Vault Query**  ·  `44/44` **Live Security & Regression Tests**  ·  `12/12` **Burst Stability**

---

## Speaker Note (15–20 sec)
> "Most AI demos wire a prompt straight to an API. SANJAY wraps every model call inside deterministic guardrails. Every endpoint validates schemas, caps payload size, limits request rate, strips prompt injections, and enforces non-diagnostic language — with `HSTS`, `X-Frame-Options`, `nosniff`, and server-only API keys live on Vercel. Life-safety alerts bypass LLM latency entirely in `289 ms`, and the Restricted ID Vault already has fail-closed Supabase JWT verification wired for production, running in disclosed demo mode here."
