# SANJAY — Final 3-Minute Spoken Demo Script (Word-for-Word)

> **Target runtime:** **2:55** (~445 spoken words at a calm human pace, leaving room for natural pauses, sound effects, and live Hindi voice replies)  
> **Live app URL:** `https://sanjay-disaster-agent.vercel.app`  
> **3 Patients Featured:** **`SJ-044`** (unconscious man — full end-to-end journey), **`SJ-019`** (conscious, ankle injury — routed to Regency), **`SJ-043`** (minor forearm scrape — walking wounded, Mariampur)

---

## Visual Notes: 3 Realistic, Non-Graphic Patients (Include Unconscious)
1. **Patient 1 (`SJ-044`, Hero — Unconscious):** Adult Indian man lying still on his side on a dusty relief mat beside cracked concrete (unresponsive, eyes closed — *respectful documentary framing, no graphic gore*). Faded blue checked shirt dusty at the shoulder, black wristwatch, small forearm tattoo, light white gauze taped near his temple.
2. **Patient 2 (`SJ-019`, Delayed / Yellow):** Indian woman resting seated against a relief wall (conscious, alert), denim sleeve with subtle lotus wrist tattoo, brass bangle, red braided thread, dusty forearm scrape.
3. **Patient 3 (`SJ-043`, Minor / Green):** Young adult resting on steps with a white adhesive plaster on his brow, mustard hoodie, green canvas backpack strap.

---

## Exact Word-for-Word Spoken Script

### `0:00–0:15` · Scene 1 — Earthquake Hits Kanpur *(B-roll: dusk skyline tremor → cracked dusty street → siren)*
**[SOUND: low rumble, concrete crack, brief silence]**  
**VOICEOVER:**  
> "When an earthquake hits a city like Kanpur, chaos moves faster than ambulances. Buildings come down. Streets fill with dust. People are pulled out unconscious — with no ID, no phone, and no way to tell you their name. Their families have no idea where they are. And the nearest hospital is already full."

---

### `0:15–0:32` · Scene 2 — The Problem & Live 3D Kanpur Map *(Live screen: `/` Command Center)*
**[ACTION: Zoom across 3D Kanpur map showing all 5 real hospitals: `Madhuraj`, `LLR`, `Mariampur`, `Regency`, `Fortune` + `SJ-044`, `SJ-019`, `SJ-043`]**  
**VOICEOVER:**  
> "Meet SANJAY — a multilingual disaster-response agent built so every rescue leaves a verified record. Right here is central Kanpur — real streets, real buildings, five real hospitals. And even if a responder's phone can't render 3D maps, SANJAY automatically drops to a clean tactical list view so dispatch never stops. *(Pause.)* Let's follow one unconscious patient, start to finish."

---

### `0:32–0:58` · Scene 3 — Capture, Feature Detection & Restricted ID Vault *(B-roll: unconscious patient on mat → Live `/field`)*
**[ACTION: Tap `+ New Person` → upload photo → Gemini Vision scans → bounding boxes appear → keep `Restricted ID Vault` collapsed, then tap to open]**  
**VOICEOVER:**  
> "On scene, a responder pulls out their phone, taps New Person, and snaps one photo. Immediately, Gemini Vision scans the image on our live server. It separates what's medical from what's personal. Injuries get mapped right onto the body chart — tap any spot and it zooms in so paramedics see exact wound locations fast. Identifying clues — shirt color, wristwatch, hair, scars, tattoos — get locked inside the Restricted ID Vault, separate from the emergency room feed, so only authorized police or family liaisons can unlock them. And notice the tag location: real GPS when the phone gives a fix, manual pin if signal drops, and clearly labeled demo coordinates when we're rehearsing."

---

### `0:58–1:18` · Scene 4 — START Triage Explained (Red, Yellow, Green, Black) *(Live `/field`: click triage buttons)*
**[ACTION: Show `AI suggests RED` banner → explain the four buttons → human clicks `Red`]**  
**VOICEOVER:**  
> "Now comes triage — and SANJAY never guesses or overwrites it silently. Responders follow standard START triage, right here in four clear taps: **Red** for immediate life-threatening cases like our unconscious patient with head trauma; **Yellow** for delayed, serious but stable injuries like `SJ-019`'s ankle injury; **Green** for minor walking wounded like `SJ-043`; and **Black** for expectant cases. Our AI only suggests — a trained human always makes the final call."

---

### `1:18–1:42` · Scene 5 — Autonomous Routing & Recovery When a Hospital Declines *(Live `/` `Hospitals (5)` + `Madhuraj` declines → `Approve Reroute` → `LLR` emerald route)*
**[ACTION: Click `Simulate Decline` on `Madhuraj` (`0 beds · ICU full`) → agent recommends `LLR Hospital` → human clicks `Approve Reroute`]**  
**VOICEOVER:**  
> "Watch what happens when we alert the nearest hospital. Madhuraj is full — zero trauma beds, ICU at capacity — so it declines. Most apps stop there. SANJAY runs its agent orchestrator across all five Kanpur hospitals, factors in simulated bed availability and traffic delays, spreads `SJ-019` to Regency and `SJ-043` to Mariampur so one ER doesn't collapse, and recommends LLR Hospital Trauma Center six minutes away. It explains why — and waits for human approval before drawing the clear route."

---

### `1:42–2:06` · Scene 6 — Sarvam 23-Language Multilingual Voice + Safety Guard *(B-roll: ambulance rolling → Live `VoiceBar` + 11-language glass picker)*
**[ACTION: Open the frosted-glass language picker (`23 STT · 11 TTS`) → briefly highlight Tamil, Bengali, Marathi, Hindi → click **Speak** in Hindi (or tap a Tamil prompt!)]**  
**RESPONDER (LIVE VOICE — Hindi):**  
> "संजय, क्या ये अस्पताल पहुँच गए?"

**SANJAY (SARVAM `bulbul:v4-flash` — Hindi):**  
> "अभी नहीं। अस्पताल ने अनुरोध स्वीकार किया है। पहुँचने की क्यूआर पुष्टि अभी बाकी है।"

**VOICEOVER:**  
> "Disasters don't happen in English only. With Sarvam Saaras v4 supporting 23 Indian languages and Bulbul v4 Flash speaking 11 of them live, responders can speak Hindi, Tamil, Bengali, Marathi, Telugu, or Gujarati — SANJAY auto-detects the language and answers right back from verified records, never guessing arrival. Now watch our safety guard inside the ambulance."

**[ACTION: Say or type mixed-clause danger sign]**  
**RESPONDER:**  
> "No bleeding — patient is unconscious."  *(or Hindi: "दो बार उल्टी हुई है।")*

**VOICEOVER:**  
> "Even with a negation in the same sentence, SANJAY catches the danger sign instantly, upgrades the case to Alert v2, and locks arrival until the ER sends a fresh acknowledgement."

---

### `2:06–2:32` · Scene 7 — Hospital ER & Authoritative QR Verification *(Live `/hospital` + printed thermal tags `/tag`)*
**[ACTION: Show `/tag` receipt → scan wrong tag `SJ-999` (blocked!) → click `Acknowledge v2` → scan valid `SJ-042` / `SJ-044` tag (green verified!)]**  
**VOICEOVER:**  
> "At the hospital desk, every patient carries a printed thermal QR wristband. Try scanning the wrong tag, `SJ-999` — blocked immediately with a mismatch alert. Try verifying before the ER acknowledges Alert v2 — locked. And if our server can't confirm the scan, SANJAY refuses to fake arrival locally. Only when the real tag passes our backend check does arrival turn green, reserving exactly one trauma bed — never double-counting."

---

### `2:32–2:46` · Scene 8 — Family Reunification Without Public Face Photos *(Live `/family`, Hindi toggle)*
**[ACTION: Toggle `हिंदी में देखें` → search `lotus tattoo brass bangle red thread` → show `SJ-019` / `SJ-044` match with zero photos]**  
**VOICEOVER:**  
> "Meanwhile, families search in Hindi or English on our Help Desk — with zero public victim photos. Because mud ruins clothes, durable clues like tattoos, watches, and bangles rank above shirts and jackets. Every possible lead requires human verification — keeping survivors safe and dignified."

---

### `2:46–2:55` · Scene 9 — Ground-Lock Bookend & Close *(Live `/` same framing as Scene 6 → Black title card)*
**[ACTION: Tap `Speak` → ask the EXACT same question]**  
**RESPONDER (LIVE VOICE — Hindi):**  
> "संजय, क्या ये अस्पताल पहुँच गए?"

**SANJAY (SARVAM `bulbul:v4-flash` — Hindi):**  
> "हाँ। LLR Hospital ने क्यूआर स्कैन से पहुँचने की पुष्टि की।"

**VOICEOVER (calm, warm, hold on black card):**  
> "We still don't know their name. *(Brief pause.)* But we know their injuries, who received them, where they are, and the exact minute they arrived. SANJAY — every rescue deserves a record."

**[LOWER-THIRD DISCLOSURE ON END CARD:]**  
*B-roll stylized/illustrated · Gemini Vision, Sarvam Voice, OSRM routing, Supabase Realtime & QR verification recorded LIVE · Hospital bed & traffic feeds simulated.*
