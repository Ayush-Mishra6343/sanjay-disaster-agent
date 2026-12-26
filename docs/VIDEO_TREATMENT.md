# SANJAY — Cinematic 3-Minute Cosmicraft Film Treatment & Production Plan

> **Directed with `lemo-opuscar/DIRECTOR.md` + `styles/satellite-briefing` + real live SANJAY (`http://localhost:3000`)**  
> **Title:** *SANJAY — Every rescue deserves a record.*  
> **Target length:** **2:55** (175 s, 1920×1080 @ 24 fps, −14 LUFS loudness, bilingual burned-in subtitles + `.srt`)  
> **Setting:** Central Kanpur Earthquake Mass-Casualty Event (Moti Jheel / Swaroop Nagar / Rawatpur / Govind Nagar — real OSM 3D buildings + 5 real hospitals)

---

## 1. Story Architecture (3-Act Arc)

- **Logline:** When a major earthquake collapses buildings across central Kanpur and floods every hospital gate, a single responder's phone turns an unidentified, unconscious victim into a verified, routed, findable record — before the golden hour runs out.
- **Native Move (`lemo-opuscar` signature transition):** **The Ground-Lock Bookend.** The film opens with one question asked over chaos — *"संजय, क्या ये अस्पताल पहुँच गए?"* — answered **"Not yet."** Two minutes later, after a real QR wrist-tag physically changes hands, the exact same question is asked in the exact same calm frame — and the answer flips to **"Yes. Confirmed at LLR Hospital."**
- **Setup (0:00–0:35):** Earthquake hits central Kanpur. Dust, sirens, collapsed masonry, dozens injured simultaneously. No names, no IDs, nearest ICU full.
- **Turn (0:35–2:15):** Real live SANJAY demo — Phone snap → Gemini Vision bounding boxes & auto-ID → `SJ-044` pinned live on 3D Kanpur map → `Madhuraj` declines → autonomous reroute to `LLR Hospital` → ambulance en route → mixed-clause voice red flag (`"no bleeding, patient is unconscious"`) escalates to `Alert v2` → decoy `SJ-999` rejected (`409` shake) → real `SJ-042` verified.
- **Ending (2:15–2:55):** Family searches `/family` (zero public photos) → durable tattoo match found → echoed voice line → close card.

### Benchmark Grammar (Learn vs Do Not Copy)
- **Learn from `satellite-briefing`:** Real aerial ground plate graded cool slate-grey (`#070B0E → #A1A7A9`), thin white measurement hairlines anchored to real coordinates, single warm accent (`#F59E0B` / `#EF4444`) per claim, colour returning only where SANJAY resolves the chaos.
- **Learn from `living-screencast`:** Crisp zoom-ins to the exact UI control being clicked (never static full-screen talking), clean dark backdrop framing around phone + laptop split shots.
- **Do NOT use:** Generic corporate piano/strings, spinning 3D logos before the hook, sci-fi neon hologram clutter, fake terminal matrix scrolling, or public victim face photos.

---

## 2. Exact Shot List & Second-by-Second Beat Sheet (175 s)

| Shot # | Time | Duration | Visual Source | Framing / Camera Move | On-Screen Action & Live UI | Voiceover / Live Audio |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **01** | `0:00–0:04` | 4 s | **AI Plate / B-Roll #1** (`Earthquake Tremor`) | Extreme wide aerial → sudden camera shake + quick push-in | Central Kanpur dusk skyline; sudden low-angle seismic dust plume rising between concrete buildings. Subtitle: `KANPUR · 18:42 IST` | **Low seismic rumble → sharp concrete crack → 0.8 s REAL SILENCE #1** |
| **02** | `0:04–0:14` | 10 s | **AI Plate #2** (`Collapsed Street Chaos`) | Handheld tracking wide | Cracked road, dust haze, distant emergency beacons pulsing in the fog, responders waving flashlights amid rubble. Thin white `satellite-briefing` callout: `UNIDENTIFIED: 100+` | VO (English, calm urgency): *"When an earthquake brings buildings down across a whole city, chaos hits before ambulances do."* |
| **03** | `0:14–0:24` | 10 s | **Live Screen (`/` 3D Kanpur)** | Continuous satellite-style zoom down (`pitch 40°`) into Moti Jheel | Real 3D extruded Kanpur buildings appear; all **5 real hospitals** (`Madhuraj`, `LLR`, `Mariampur`, `Regency`, `Fortune`) + tags (`SJ-042`, `SJ-019`, `SJ-043`) lock in with hairlines. | VO: *"Dozens are unconscious. No names. No ID cards. And the closest hospital is already full."* |
| **04** | `0:24–0:32` | 8 s | **AI Plate #3** (`Ambulance Racing`) + **Picture-in-Picture** | Low tracking shot from asphalt | Flashing Indian ambulance accelerating past cracked curb at dusk with amber/red strobe light cutting through dust. **J-cut:** ambulance siren fades in 1.5 s early. | VO: *"In a mass-casualty disaster, you don't need another dashboard. You need a field agent."* |
| **05** | `0:32–0:44` | 12 s | **Real Phone Camera Capture** *(hands holding phone → screen record)* | Over-the-shoulder close-up → match-cut to crisp phone UI `/field` | Responder pulls out phone, taps **`+ New Person`** → **`SJ-044`** spawns! Snaps/uploads casualty photo *(staged volunteer or blurred/synthetic safe demo photo — never gore!)*. | Foley: crisp shutter click + soft chime. VO: *"One tap. One photo. Straight to our live server."* |
| **06** | `0:44–1:02` | 18 s | **Live Screen (`/field` — real `/api/vision`)** | Smooth push-in on Photo → slide right to `1 · Auto Person ID` | **Real Gemini Vision (`gemini-3-flash-preview`)** scan shimmer sweeps photo → **3 real clickable bounding boxes** pop onto photo (`head`, `right-forearm`, `chest`)! `1 · Auto Person ID` shows complexion + blue checkered shirt (*never guessing a name*). **`AI suggests RED — Accept?`** banner appears → human medic clicks **Accept** + checks `ProvenanceBadge`. | VO: *"SANJAY tags visible clues first — never guessing a name. Groups injuries with bounding boxes. And never overrides the medic."* |
| **07** | `1:02–1:12` | 10 s | **Live Split (Phone `/field` ↔ Laptop `/`)** | Split-screen slide-in | Responder taps **`Alert LLR · 6m`** on phone → **`SJ-044`** immediately pulses on the laptop **3D Kanpur map** via live Supabase Realtime! | Foley: subtle dispatch ping. VO: *"Every new person lands live on the Kanpur 3D map in real time."* |
| **08** | `1:12–1:28` | 16 s | **Live Screen (`/` `Hospitals (5)` tab)** | Push-in on `Hospitals (5)` → pull back to glowing emerald route | **`Madhuraj` (`0 beds · ICU full`)** declines. Real `/api/agent` runs tool chain (`assess_red_flags` → `score_hospitals_traffic` → `plan_reroute`). Agent proposes **`LLR Hospital (6m)`**, highlights **`Approve Reroute`**. Human clicks **Approve** → glowing emerald OSRM corridor illuminates **`Narendra Mohan Flyover`**! | VO: *"Nearest hospital declines? SANJAY checks all five hospitals across Kanpur, accounts for flood and rubble delays, and waits for human approval."* |
| **09** | `1:28–1:38` | 10 s | **AI Plate #4** (`Stretcher / Ambulance Loading`) | Medium tracking side-angle | Paramedics guiding an injured person on a stretcher toward an open ambulance rear door under warm sodium streetlights and cool strobe reflections. *(L-cut: ambulance door slam carries into next shot!)* | Foley: radio crackle + stretcher lock + ambulance door thud. VO: *"Inside the ambulance, things change fast."* |
| **10** | `1:38–1:54` | 16 s | **Live Voice Demo (`VoiceBar` + Sarvam Live!)** | Tight macro push-in on bottom Spotlight `VoiceBar` waveform | **REAL live voice turn #1 (Hindi):** Click **Speak** → ask ***"संजय, क्या ये अस्पताल पहुँच गए?"*** → Sarvam `saaras:v4` transcribes live → `bulbul:v4-flash` speaks back: ***"अभी नहीं। पहुँचने की क्यूआर पुष्टि बाकी है।"*** *(Shows clickable evidence chip `[STATUS · ACCEPTED]`!)* | **Live mic + real Sarvam Voice output** (music ducks to −22 dB!). |
| **11** | `1:54–2:08` | 14 s | **Live Safety Escalation** | Tight shot on `VoiceBar` → snap-cut to `/hospital` top red banner | **Clause-scoped negation test:** Say ***"no bleeding, patient is unconscious"*** → `safety_guard` catches `"unconscious"` immediately (zero LLM lag!), fires **`Alert v2`** red `role="alert"` banner on `/hospital`, **8s `Undo / Misheard`** button visible, haptic pulse! | VO: *"Say 'no bleeding, patient is unconscious' — and our safety guard still catches the danger and demands fresh ER acknowledgement."* |
| **12** | `2:08–2:28` | 20 s | **AI Plate #5** (`Hospital ER Arrival`) → **Real Webcam QR Hand-off (`/hospital`)** | Quick cut ER bay doors → split webcam + printed wrist tags | Responder physically hands **wrong decoy tag `SJ-999`** in front of laptop webcam → **`409 TAG_MISMATCH`** red shake! Acknowledge **`v2`**, then scan real **`SJ-042`** thermal receipt → **green `QR_VERIFIED` timestamp locks!** | **0.6 s REAL SILENCE #2** right before green beep → crisp verify chime! VO: *"Wrong wristband? Blocked. Only the real tag closes the loop."* |
| **13** | `2:28–2:36` | 8 s | **Live Voice Bookend (`/`)** | Identical framing to Shot #10! | Ask the **exact same question again**: ***"संजय, क्या ये अस्पताल पहुँच गए?"*** → *"हाँ। LLR Hospital ने पुष्टि की।"* Evidence chip switches to **`[QR_VERIFIED]`**. | **Live real Sarvam Voice** — music lifts softly into warm resolution. |
| **14** | `2:36–2:48` | 12 s | **Live Screen (`/family`)** | Calm gentle push-in | Family member opens **`/family`**, switches to **`हिंदी में देखें`**, searches **`bird tattoo black watch`** → **`SJ-042 · Strong durable-mark lead`** appears with **zero public face photos**, coarse Kanpur status, and **`INQ-101`** phone masked (`98••••0001`). | VO: *"And for families searching in Hindi or English — zero public photos, durable clues first, and every lookup audited."* |
| **15** | `2:48–2:55` | 7 s | **Title Card (Black `#090D16` + hairlines)** | Static breath hold (4 s+ rule) | `SANJAY` · *"We still don't know their name. But we know who received them, where they are, and when they arrived."* · `Cosmicraft 2026 · Built with Gemini + Sarvam + MapLibre + Supabase` | Clean warm low chord fade-out to silence. |

---

## 3. Sound Design Table (3 Layers, −14 LUFS)

| Section | Ambience Bed | Key Foley (Synced to Frame) | Music State |
| :--- | :--- | :--- | :--- |
| **0:00–0:24** (Quake & Chaos) | Low filtered sub-rumble + distant wind/dust | Cracked concrete, muffled sirens, **0.8 s REAL SILENCE #1** | Minimal taut pulse (no melody yet), 92 BPM |
| **0:24–1:28** (Phone → Vision → Reroute) | Soft city night bed (−28 dB) | **J-cut siren**, shutter click, subtle scan sweep, dispatch ping, approval click | Clean rhythmic electronic bed (subtle kick + muted bass), ducked under VO |
| **1:28–2:08** (Ambulance & Voice) | Cabin hum + soft radio squelch | **L-cut door thud**, live mic beep, Sarvam voice, red alert double-tone | Drops to sparse low pad (music ducked −22 dB under Hindi/English voice!) |
| **2:08–2:36** (QR Verification) | Quiet ER corridor hum | Decoy buzz/thud (`409` shake), **0.6 s REAL SILENCE #2**, crisp green verify chime | Opens into warm resolved major chord on **`QR_VERIFIED`** |
| **2:36–2:55** (Family & Close) | Warm silence | Gentle keyboard tap, soft inquiry confirmation | Calm held chord fading cleanly to black |

---

## 4. Exact Subtitle & Title Spec (`lemo-opuscar` rules)
- **Font:** `IBM Plex Sans` + `IBM Plex Sans Devanagari` + `JetBrains Mono` (exact match to SANJAY app!).
- **Placement:** Bottom-left transcript strip (2 px crisp white vertical rule + translucent dark plate fading right), **never** covering the `VoiceBar`, `Active Tags`, or bounding boxes.
- **Timing rule:** Every subtitle holds `>= max(1.8 s, spoken_duration + 0.6 s)`. Export both burned-in `.mp4` and separate `sanjay_pitch.srt`.
- **Loudness target:** Normalize final mix with `ffmpeg -af loudnorm=I=-14:TP=-1.5:LRA=11`.

---

## 5. Visual Assets to Generate / Capture (Zero External Stock Watermarks!)

### A. 5 Cinematic AI B-Roll Plates (generate via `image-generator` / Nano Banana — 16:9, photorealistic, NO gore, NO text!)
1. **`plate_01_quake_kanpur.png`** — *"Dusk aerial photograph of dense North Indian concrete city skyline resembling Kanpur during an earthquake tremor, dust plumes rising calmly between mid-rise buildings, moody slate-blue twilight grading, subtle emergency beacons glowing in streets far below, photorealistic documentary cinematography, 16:9, no text, no logos, no gore"*
2. **`plate_02_rubble_street.png`** — *"Photorealistic documentary wide shot of a cracked urban Indian street at dusk after an earthquake, concrete debris on sidewalks, dust haze illuminated by warm streetlights and distant red-blue ambulance strobe lights, rescue workers in reflective vests guiding people calmly, no gore, no blood, no text, 16:9"*
3. **`plate_03_ambulance_race.png`** — *"Low-angle cinematic tracking shot of a modern Indian emergency ambulance speeding along a wide concrete city road at dusk with bright flashing blue and amber emergency lights reflecting off wet cracked asphalt and light dust haze, photorealistic documentary style, no readable text or license plates, 16:9"*
4. **`plate_04_stretcher_loading.png`** — *"Medium side-angle photorealistic documentary shot of two Indian paramedics in hi-vis jackets guiding a covered patient on a wheeled stretcher into the open illuminated rear doors of an ambulance at dusk, calm urgent teamwork, no visible injury gore, no text, 16:9"*
5. **`plate_05_er_arrival.png`** — *"Photorealistic documentary shot inside a bright clean modern Indian hospital emergency bay entrance at night, automatic glass doors opening as an ambulance arrives outside with glowing beacons, nurses waiting ready by a trauma bay, calm high-contrast film look, no text, 16:9"*

### B. 5 Real Live Screen Captures (record at 1920×1080, 30 fps — OBS / Windows `Win+Alt+R`)
1. `rec_01_map_3d.mp4` — `/` fresh load (`All Tags (3D)` → `Track SJ-019` → `Madhuraj` decline → approve reroute to `LLR Hospital`).
2. `rec_02_phone_field.mp4` — Real phone or desktop narrow viewport hitting `/field` → `+ New Person` → upload **real staged photo** (volunteer wearing blue checkered shirt, clean stage makeup/safe photo!) → live Vision bounding boxes → `Accept RED` → `Alert LLR`.
3. `rec_03_voice_live.mp4` — Real mic turn #1 (`"संजय, क्या ये अस्पताल पहुँच गए?"` → *"Not yet"*) + mixed-clause safety (`"no bleeding, patient is unconscious"` → `Alert v2`).
4. `rec_04_qr_webcam.mp4` — Laptop webcam scanning **printed `SJ-999` decoy** (`409` shake) → ack `v2` → **printed `SJ-042`** (green verified!) + voice turn #2 (`"हाँ, LLR Hospital ने पुष्टि की!"`).
5. `rec_05_family.mp4` — `/family` Hindi toggle → search `bird tattoo black watch` → `Strong durable-mark lead` → submit `INQ-101`.

### C. Final `ffmpeg` Assembly & −14 LUFS Loudness Normalization
```powershell
# Concatenate edited segments, burn in SRT subtitles, and master to -14 LUFS for Cosmicraft submission:
ffmpeg -i raw_edit.mp4 -vf "subtitles=sanjay_pitch.srt:force_style='FontName=IBM Plex Sans,FontSize=20,MarginV=36,PrimaryColour=&HFFFFFF&,BackColour=&H99090D16&,BorderStyle=3'" -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:v libx264 -preset slow -crf 18 -c:a aac -b:a 192k -movflags +faststart SANJAY_Cosmicraft_Final.mp4
```

### Optional Narration Generation (Using Our Live Sarvam `bulbul:v4-flash`!)
Every voiceover line in Section 2 can be generated cleanly via our own running `/api/voice/tts` endpoint (`speaker: "simran_en_customer"` for crisp English VO, `"kavya_hi_conversational"` for warm Hindi VO) so **even the pitch video's voice sounds authentically like SANJAY itself**!

---

## 6. Transparency Checklist (Before Submitting)
- Include one brief lower-third line on the closing card: *"B-roll scenes stylized/illustrated · AI Vision, Sarvam Voice, OSRM routing, Supabase Realtime & QR verification recorded LIVE · Bed/traffic feeds simulated."*
- Keep the final `.mp4` under **3:00** (Cosmicraft hard cap — aim for **2:55**!).
- Keep volume clear when playing on judge laptop speakers (**−14 LUFS** hits crisp without clipping).
