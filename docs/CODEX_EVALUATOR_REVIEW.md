# SANJAY | Cosmicraft evaluator review — 26 Dec 2026

## Live Vercel retest — 26 Dec 2026

Tested [the public SANJAY deployment](https://sanjay-disaster-agent.vercel.app) in a fresh desktop Chrome session (1363 × 936 screenshot). GitHub master was `e1ba99f8244c3a0ef1b915266c17fcde7dd8833c`. That branch includes later evaluator fixes, a README and the public URL. The exact Vercel commit SHA was not independently verified. The rest of this document is the historical review of the earlier commit; use this section for current observations.

| Priority | Confirmed live finding | Change and release check |
|---|---|---|
| **Blocker** | Opening `/` initially renders the command shell, then replaces it with a client-side application error. Clicking Hospital ER from another page produces the same error at `/hospital`. Chrome's console reports `Could not create a WebGL context`. The app had returned HTTP 200, so an HTTP uptime check misses the failure. | Handle MapLibre construction failure inside [OpsMap](https://github.com/Ayush-Mishra6343/sanjay-disaster-agent/blob/e1ba99f8244c3a0ef1b915266c17fcde7dd8833c/src/components/ops-map.tsx#L361). Keep navigation and workflows available and show a map-unavailable panel with the active tag, location and hospital list. Both 2D and 3D modes currently use the same WebGL renderer. Verify `/` and `/hospital` with WebGL both disabled and enabled before showing judges. |
| High | On first load the command trace and field header show the seeded patient at a precise Kanpur location, `±6m` (Command also says `[Browser GPS · ±6m]`), without a location permission request. | Tag all seed locations and historical fixture events as demo data. Show accuracy only after an actual device fix. |
| High | Field opens with no photo attached, but the right pane already shows two injuries under “Detected Injuries” and an “Auto Person ID” summary. The preloaded injuries look like output of the current capture session. That summary shows the tattoo and watch above the closed Restricted ID Vault. | Add a visible “Sample case” label and separate preloaded observations from new scans. Use “Person description” and “Findings to review”. Keep restricted descriptors behind the access gate. |
| Medium | Family sample “bird tattoo black watch” returns a strong lead and a partial lead. The partial lead has no visible matching reason. Switching to Hindi localizes navigation within the page and the match labels but leaves the sample chips and clue labels in English. | Show the specific clue and evidentiary strength for each lead. Translate interface labels and provide Hindi example queries. |
| Medium | Health shows MapLibre “Connected” even in the browser where map pages crashed. It also shows literal Markdown characters and both languages in one long paragraph after running the orchestrator. | Separate configured services from measured success in this browser. Render a short result, hospital choice, reason and tool trace. Offer the other language separately. |
| Medium | The voice bar displayed the correct arrival answer while input stayed disabled in “Checking records…” at 9 seconds. It eventually entered “Speaking” with a Sarvam Voice badge. | Make the text answer and controls available immediately. Show speech as a separate loading/playback state. |

**Verified online:** Direct `/field` access rendered Photo and Body modes. A built-in synthetic forehead illustration produced one unverified finding and a RED suggestion for review; triage remained unassigned. The built-in Health runner displayed Gemini tool calls and took 7,103 ms in one run. The typed “Did SJ-042 arrive?” returned the captured status and the UI entered Sarvam playback. Family examples, the Hindi switch, and printable `SJ-999` decoy rendered. The current tag printout no longer shows precise coordinates. The alert action was disabled on the untriaged case.

**Scope:** No real patient photo, GPS location, family contact, dispatch or handoff was submitted. Hospital acceptance, QR camera and full ER walkthrough were blocked by the WebGL crash. Physical phone widths, microphone input, offline reload and independent two-device synchronization were outside this run. The newer store, auth and sync changes should be verified against their regression suite before closing their historical findings.

## Historical repository review — d9ab6a5

**Verdict:** The prototype compiles and its existing API suite passes. It is not yet ready to be represented as a live disaster dispatch, medical triage, or secure patient registry system. Fix the P0 workflow and truthful-state issues before further visual effects.

**Scope:** exact application source at `d9ab6a5838669a048fdab55a717475e26f3f63ee` (73 tracked files, Git tree verified). Master advanced to `2e04d1335fa9c01f9480df9a055e54b52d3411c6` during testing; the only additional file was `docs/VIDEO_TREATMENT.md`. All tests below used synthetic fixtures and no actual patient, hospital dispatch, or production credentials. Deployed URL not provided; cloud browser could not reach the local server. HTTP-rendered pages were checked locally; visual layout, camera/mic permission flows, live provider calls, DB persistence and two physical devices still need live testing.

## Verified passing

- Clean npm install, TypeScript typecheck, optimized production build (19 generated route entries).
- Existing `npm run test:agent`: **26 passed, 0 failed**.
- Production HTTP GET 200: `/`, `/field`, `/hospital`, `/family`, `/tag`, `/health`, `/sw.js`, `/manifest.json`. `/command` redirects to `/` (307).
- Existing wrong-tag and pending-fresh-ack QR tests, hospital scoring and explicit traffic-block exclusion, comma-scoped negation, schema protections and OSRM geometry test passed.
- Improvements from earlier revision: replay uses explicit patient tag; verified vision observations and manual triage are preserved; QR primary body zone is dynamic. Do not undo these.
- Local health truth: Gemini deterministic fallback, Sarvam browser speech fallback, Supabase local cross-tab sync. This is not evidence that real integrations work in the public deployment.

## P0 — fix before judge demo

| ID | Finding and reproduction | Suggested fix / acceptance test |
|---|---|---|
| P0-01 | **Premature QR arrival / duplicate receipt.** Reproduced in actual store actions with isolated React harness: pre-alert -> `ALERT_SENT` -> valid QR returns true and sets `ARRIVED_QR_VERIFIED` without ER acceptance. Same scan succeeds repeatedly; Send Alert then regresses verified arrival. See `src/lib/sanjay-store.tsx:1209-1279,1729-1818`, `src/components/qr-scanner.tsx:41-46`. | Only assigned ER in accepted/re-acknowledged state can confirm current alert version; an arrival is final/idempotent. If offline: pending receipt, never verified. |
| P0-02 | **Reroute invents acceptance and consumes beds repeatedly.** Store harness: approve reroute -> ACCEPTED, beds 3 to 2; two more accepts -> beds 0. Undo deterioration on unaccepted alert also promotes to ACCEPTED. See store 1438-1471,1533-1572,1635-1696; hospital page 295-304. | Approve = send a routing request, not hospital acceptance. Explicit, versioned recipient acceptance with a single reservation per tag. Reject unrelated, closed, full or blocked hospital. Preserve prior state on undo. |
| P0-03 | **Fabricated GPS and stale async targeting.** New patient without browser permission gets synthetic coordinates and `AUTO_GPS`, ±6 m. GPS Retry callback and photo/voice result use whatever tag is currently active. See store 703-754,851-880; field 121-141,399-410; media workspace 347-388. | Mark fixture coordinates DEMO, capture real GPS only on success, accuracy/time from device, clear unknown/error state, explicit manual pin. Capture tag on all async actions; cancel stale results; key media/voice UI per tag. |
| P0-04 | **Sensitive data crosses public demo channel.** Whole redacted case still contains clinical observations, precise location, person profile, trace data; derived publicMatchTokens expose distinctive marks. Family inquiries carry names/contact/query. Fixed channel receives entire snapshot. See `src/lib/sanjay-sync.ts:60-134`, store 635-669. | For demo isolate synthetic incident sessions; whitelist minimal status fields, no actual victim data or contact details on public channel. For production use authenticated private incident channels and role-scoped reads. Avoid storing imagery/traits in public or general-purpose local storage. |
| P0-05 | **Strict mode fails open; API trusts client-supplied identity and arrival.** Local HTTP with SANJAY_ENFORCE_AUTH=true, no Supabase config: unauthenticated synthetic reunify returns 200 / demo_rbac_unverified. /api/agent/verify-qr accepts invented tag + nonexistent assigned hospital, returns 200 QR_VERIFIED. See auth guard 26-29,64-73; verify-qr route 33-42; schemas 82-90; tools 206-282. | Strict mode without config returns 503/deny. Server must read authoritative case, acceptance and version, verify caller, write receipt atomically, then return. Demo role is visibly a simulation, not a security control. |
| P0-06 | **Offline outbox loses verified facts.** Store harness: add offline observation -> verify observation locally -> replay -> verified flag becomes false. Stale pre-alert overwrites acceptance/arrival. Queue clears without durable delivery success. See store 759-849. | Idempotent event IDs per tag, version rules, reconcile latest checked observation, don't downgrade state; retain queue until receipt. Never replay when actually disconnected. |
| P0-07 | **Cross-device state is not durable and may lose patients.** Supabase helper functions pushCaseStatus, pushObservation, pushHospitalUpdate and subscribeToCaseSync have no calling workflow. Last whole broadcast wins and changes remote active tag, so concurrent cases can vanish and tag numbers collide. See store 635-669,703-706; sanjay-sync. | Persist per-tag state/events, unique random IDs, reconcile by server version; selected patient is local UI state. Until implemented: label demo synchronization as ephemeral and use isolated synthetic sessions. |
| P0-08 | **Voice prompts can misrecord critical conditions or falsely claim dispatch.** Local HTTP: "is patient unconscious?" -> deterioration; "no vomiting patient is unconscious" -> ordinary answer; "patient is vomiting once" -> escalation/repeated-vomiting parser. "Has patient arrived at hospital?" answers bed availability. The frontend selects label from raw keywords even if negated: "No vomiting, patient is unconscious" can attach vomiting note. See voice-bar 330-364; ask route 118-229,242-265; safety-guards. | Distinguish question vs positive reported observation, parse punctuation-less speech, use exact active positive flags; ask for confirmation where ambiguous. Preserve responder provenance. Say suggested/queued until verified delivery, never autonomous diagnosis. |

## P1 — judge-visible issues and implementation gaps

| ID | Finding | Fix |
|---|---|---|
| P1-01 | Hospital list, beds and delays are seed values independent of location (store 53-136). GPS outside Kanpur still gets same ETA. Map initially draws invented corridor curve; does not surface OSRM source/duration (ops-map 572-583,638-654). | Explicit "Demo hospital capacity" and real route geometry source/estimated or unknown travel time. Separate actual discovery/availability from simulation. |
| P1-02 | Alert can be sent to an existing recommended hospital even if blocked/full; decline unrelated hospital clears active case assignment (store 1209-1279,1374-1422; field 366-385). | Eligibility and allowed-transition guard; bind decline to specific request, not all orders. |
| P1-03 | Topbar Live is based on simulated offline toggle, not real navigator.onLine (app-shell 227-249); status "On the way" means accepted only (page 108-115). | Real connectivity/queue/delivery labels, separate accepted vs transport observed. |
| P1-04 | ID vault unlock accepts nonempty badge and remains open across selected patient changes (hospital 58-84). Command search only active case (page 146-220). QR tag includes clinical triage/location and all non-red assigned triages get amber chip (tag 16-32,54,69-95). Wrong tag shortcut hardcodes SJ-019, which is a real seed case. | Per-case gate, explicitly demo RBAC, authorized all-case lead search, opaque tag token only, distinct triage styles, reserved SJ-999 decoy. Never expose photos/details to public family page; treat clues as leads only. |
| P1-05 | Missing query coordinates (GET /api/route-geometry) returns 200 fallback_arc at [0,0], reproduced locally; `z.coerce.number(null)` accepts missing as zero. | Return 400 on missing/blank/nonfinite values. No upstream request for bad coordinates. |
| P1-06 | False-positive success: invalid Gemini schema can yield configured:true + empty findings (vision 124-155). Gemini keys retry serially per-key, potentially exceeding 30/60s request ceilings (gemini-keys 47-76; vision and ask route). | Explicit analysis failure; never say no injuries detected on failure. Total deadline, bounded retries, clear manual capture fallback. |
| P1-07 | PWA only precaches page HTML, not all required chunks; activation deletes tile cache too; offline uncached request can resolve undefined (public/sw.js). | Versioned shell assets, preserve tile cache, proper offline response and dependency-aware precache; verify airplane mode. |
| P1-08 | Health reports providers connected based on presence of configuration, not verified provider responses; status check accepts arrival enum even with missing receipt and pending ack. | Show configured / last success / unavailable separately; reconcile evidence and timestamps. |
| P1-09 | No dedicated real police dispatch/integration confirmed. Family, command and hospital views are workflow simulation. | Pitch as proposed secure liaison workflow; implement and display actual acknowledgment only if truly connected and authorized. |
| P1-10 | No README.md at reviewed tip; no actual deployed URL in checked-in docs. Handoff and deploy checklist disagree on model names and wrong tag. | Add judge-first README (live link, 3-minute video, actual tested capabilities, architecture, startup, synthetic-only disclaimer). Print SJ-999 decoy. Do not publish real patient information or keys. |

## UI/UX improvements after P0

These are source/design review targets, not screenshots verified on the inaccessible deployed website.

- **Capture mobile:** Put a single clear primary action at bottom without covering content: Capture -> Review findings / confirm patient -> Send simulated request. Sticky selected tag and GPS source must stay visible. Full-person image with crop/zoom and verified observations; separate identity clues from care.
- **Command console:** prioritize one active urgent alert; no false "Live" badge or unnecessary competing glows. Show patient tag, triage review, assignment and acceptance as distinct states. Prevent left tag list and bottom voice control obscuring map marker labels. Preserve manual zoom/pan and give a 2D/list fallback.
- **ER:** strongest element is accepted/awaiting acceptance and latest alert receipt, then clear Accept / Decline / acknowledge actions. Keep QR disabled until all safety gates pass; scan result must be readable and stable.
- **Family:** search across authorized cases; show possible lead and next human liaison step, never expose exact whereabouts or confirm identity from tattoo/clothes alone.
- **Accessibility:** test 390×844, 360×800, 1280×800; inspect map labels, mobile dossier, voice overlay, touch targets, contrast, keyboard focus, no horizontally clipped controls. 543–642 kB first-load JS on map/field/ER routes; test slow network.

## Reproduction proof for teammate

1. Local production build: `npm ci`, `npm run typecheck`, `npm run build`, `npm start`, `npm run test:agent`. Result 26/26.
2. Synthetic store harness reproduced premature / repeated QR, resent alert regression, repeated reservation, offline verified flag regression, no-GPS fake fix, forced unavailable hospital send, undo-to-accepted bug.
3. Local production API probes with only SANJAY_ENFORCE_AUTH=true and no other configured keys produced:
   - QR with synthetic tag, nonexistent hospital -> HTTP 200 QR_VERIFIED.
   - Reunification with a self-declared role, synthetic traits -> HTTP 200 demo_rbac_unverified.
   - Missing route coords -> HTTP 200 fallback_arc [0,0].
   - Voice synthetic prompts listed in P0-08 -> misclassification/incorrect reply.
4. All six main pages rendered HTTP 200; command redirected; manifest and SW available. Browser render, mobile screenshots and actual devices are still unverified.

## Recommended split and release gate

- **Antigravity:** voice/vision classification, bounded provider fallback, correct health and deployment, explicit simulation language.
- **Codex:** store transitions (patient-scoped actions, acceptance, ack, QR and replay), UI/mobile adjustments and privacy-scoped event model; coordinate before changing shared files.
- **Evaluator walkthrough:** synthetic new patient, genuine permission-based GPS or clearly labeled manual/demo location; 2 visually distinct patients; delayed image result after switching tags (must not attach to wrong person); send pre-alert, deny wrong tag/early valid QR; decline hospital, approve alternate request, explicit receipt; reported new symptom, old ack blocked, fresh ack; one scan confirmed and duplicate rejected; family possible lead; reload another device without overwriting current patient; network disconnect + reconnect without losing checked findings.

**Shipping bar:** all P0 tests pass, all live provider modes independently verified on actual URL, offline fallback and phone/laptop flow recorded, docs honest about prototype limits. No autonomous clinical diagnosis, real emergency notifications, patient photos, contact details, or true identity claims in this hackathon demo.
