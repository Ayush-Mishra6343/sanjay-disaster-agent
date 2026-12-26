"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Mic, Square, Volume2, VolumeX, ArrowUp, X, Loader2 } from "lucide-react";
import { useSanjay, effectiveEta } from "@/lib/sanjay-store";
import { cn } from "@/lib/utils";
import type { BodyZoneId } from "@/lib/sanjay-types";
import { toast } from "sonner";

function detectBodyZone(lower: string): BodyZoneId {
  if (lower.includes("right arm") || lower.includes("right forearm") || lower.includes("दाहिने हाथ"))
    return "right-forearm";
  if (lower.includes("left arm") || lower.includes("left forearm") || lower.includes("बाएँ हाथ"))
    return "left-forearm";
  if (lower.includes("forearm") || lower.includes("arm") || lower.includes("हाथ"))
    return "left-forearm";
  if (lower.includes("chest") || lower.includes("छाती")) return "chest";
  if (lower.includes("abdomen") || lower.includes("stomach") || lower.includes("पेट"))
    return "abdomen";
  if (lower.includes("back") || lower.includes("पीठ")) return "upper-back";
  if (lower.includes("right leg") || lower.includes("दाहिने पैर")) return "right-shin";
  if (lower.includes("left leg") || lower.includes("बाएँ पैर") || lower.includes("leg") || lower.includes("पैर"))
    return "left-shin";
  if (lower.includes("neck") || lower.includes("गर्दन")) return "neck";
  return "head";
}

function hasNegation(lower: string): boolean {
  return /\b(no|not|never|without|denied)\b/.test(lower) || lower.includes("नहीं");
}

export function VoiceBar({ floating = false }: { floating?: boolean }) {
  const {
    activeCase,
    cases,
    hospitals,
    createNewCase,
    triggerDeterioration,
    addObservation,
    addTrace,
  } = useSanjay();

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [levels, setLevels] = useState<number[]>([0.2, 0.25, 0.2, 0.25, 0.2]);
  const [transcript, setTranscript] = useState("");
  const [lastReply, setLastReply] = useState<{
    text: string;
    evidence: string;
    engine: string;
  } | null>(null);
  const [lang, setLang] = useState<"hi-IN" | "en-IN">("hi-IN");
  const [busy, setBusy] = useState(false);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const langRef = useRef(lang);
  langRef.current = lang;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      void audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
    setLevels([0.2, 0.25, 0.2, 0.25, 0.2]);
  }, []);

  /** Barge-in safety: immediately cut off TTS playback when user interrupts to speak. */
  const stopSpeaking = useCallback(() => {
    try {
      audioRef.current?.pause();
      audioRef.current = null;
    } catch {
      // ignore
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAudioMeter();
      stopSpeaking();
      try {
        if (mediaRef.current && mediaRef.current.state !== "inactive") {
          mediaRef.current.stop();
        }
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [stopAudioMeter, stopSpeaking]);

  const speakWithSarvam = useCallback(
    async (text: string, targetLang: "hi-IN" | "en-IN") => {
      stopSpeaking();
      try {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language_code: targetLang }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.audioBase64) {
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            audioRef.current = audio;
            audio.onended = () => setSpeaking(false);
            audio.onerror = () => setSpeaking(false);
            setSpeaking(true);
            await audio.play();
            return "Sarvam Voice";
          }
        }
      } catch {
        setSpeaking(false);
        // Browser autoplay blocked or network hiccup -> fall through to Web Speech
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = targetLang;
          u.onstart = () => setSpeaking(true);
          u.onend = () => setSpeaking(false);
          u.onerror = () => setSpeaking(false);
          window.speechSynthesis.speak(u);
          return "Browser Voice";
        } catch {
          setSpeaking(false);
        }
      }
      return "Text";
    },
    [stopSpeaking]
  );

  const handleUtterance = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busyRef.current) return;
      const activeLang = langRef.current;
      setBusy(true);
      setTranscript(trimmed);
      stopSpeaking();

      const lower = trimmed.toLowerCase();

      // Immediate local clause-scoped safety check (zero LLM latency on life-safety danger signs)
      const clauses = lower
        .split(/[,.;]+|\s+(?:and|but|however|lekin|aur)\s+|\s*(?:लेकिन|मगर|और)\s*/i)
        .map((c) => c.trim())
        .filter(Boolean);
      const isDeterioration = clauses.some((clause) => {
        const criticalNeg = ["not breathing", "no breathing", "सांस नहीं", "साँस नहीं", "no pulse", "नब्ज नहीं"].some(
          (k) => clause.includes(k)
        );
        if (criticalNeg) return true;
        const hitsDanger = ["उल्टी", "vomit", "behosh", "बेहोश", "unconscious", "seizure", "दौरा"].some(
          (k) => clause.includes(k)
        );
        return hitsDanger && !hasNegation(clause);
      });

      if (isDeterioration) {
        const nextV = activeCase.alertVersion + 1;
        triggerDeterioration(
          lower.includes("उल्टी") || lower.includes("vomit")
            ? "Repeated vomiting reported in transit"
            : lower.includes("breathing") || lower.includes("सांस")
            ? "Airway / breathing distress reported"
            : "Loss of consciousness reported",
          `Voice report: "${trimmed}". Fresh ER acknowledgement required.`,
          "VOICE_RESPONDER"
        );
        const replyText =
          activeLang === "hi-IN"
            ? `गंभीर अपडेट v${nextV} भेजा गया। अस्पताल से नई पुष्टि माँगी गई है।`
            : `Alert escalated to v${nextV}. Fresh ER acknowledgement requested.`;
        setLastReply({ text: replyText, evidence: `ALERT_V${nextV}`, engine: "Safety Guard" });
        const engine = await speakWithSarvam(replyText, activeLang);
        setLastReply({ text: replyText, evidence: `ALERT_V${nextV}`, engine });
        setBusy(false);
        return;
      }

      // Real conversational Gemini+Sarvam Voice Agent turn (/api/voice/ask)
      try {
        const assignedH = hospitals.find((h) => h.id === activeCase.assignedHospitalId);
        const recH = hospitals.find((h) => h.id === activeCase.recommendedHospitalId);
        const res = await fetch("/api/voice/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            utterance: trimmed,
            language: activeLang,
            activeCase: {
              tagId: activeCase.tagId,
              triage: activeCase.triage,
              status: activeCase.status,
              alertVersion: activeCase.alertVersion,
              requiresFreshAck: activeCase.requiresFreshAck,
              consciousness: activeCase.consciousness,
              landmark: activeCase.location.landmark,
              assignedHospital: assignedH?.shortName ?? null,
              recommendedHospital: recH?.shortName ?? null,
              arrivedHospital: activeCase.arrivedHospital ?? null,
              arrivedAt: activeCase.arrivedAt ?? null,
              personSummary: activeCase.personProfile?.summaryLine ?? null,
              observations: activeCase.clinicalObservations.slice(0, 4).map((o) => o.label),
            },
            allTags: cases.map((c) => ({
              tagId: c.tagId,
              triage: c.triage,
              status: c.status,
              landmark: c.location.landmark,
            })),
            hospitals: hospitals.map((h) => ({
              id: h.id,
              name: h.name,
              shortName: h.shortName,
              traumaBeds: h.traumaBeds,
              icuFull: h.icuFull,
              effectiveEta: effectiveEta(h),
              trafficStatus: h.trafficStatus ?? "CLEAR",
              status: h.status,
            })),
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            intent: string;
            replyHi: string;
            replyEn: string;
            evidence: string;
            engine: string;
            observation?: {
              bodyZone?: BodyZoneId;
              label?: string;
              severityFlag?: "RED_FLAG" | "CAUTION" | "INFO";
            } | null;
          };

          if (data.intent === "new_person") {
            createNewCase();
          } else if (data.intent === "log_observation" && data.observation?.label) {
            addObservation({
              bodyZone: data.observation.bodyZone || detectBodyZone(lower),
              label: data.observation.label.slice(0, 70),
              severityFlag: data.observation.severityFlag || "CAUTION",
              notes: `Voice report: "${trimmed.slice(0, 120)}"`,
              source: "VOICE_RESPONDER",
              verified: false,
            });
          }

          const replyText = activeLang === "hi-IN" ? data.replyHi : data.replyEn;
          setLastReply({ text: replyText, evidence: data.evidence, engine: data.engine });
          addTrace({
            stepType: "VOICE_PARSE",
            summary: `Voice (${data.intent}): "${trimmed.slice(0, 48)}"`,
            evidenceRef: `${data.evidence} · ${data.engine}`,
          });
          const engine = await speakWithSarvam(replyText, activeLang);
          setLastReply({ text: replyText, evidence: data.evidence, engine });
          setBusy(false);
          return;
        }
      } catch {
        // Fallback below if network unreachable
      }

      const fallbackReply =
        activeLang === "hi-IN"
          ? `टैग ${activeCase.tagId} सक्रिय है। नेटवर्क दोबारा जांचें।`
          : `Tag ${activeCase.tagId} is active. Voice agent unreachable right now.`;
      setLastReply({ text: fallbackReply, evidence: "OFFLINE", engine: "Local" });
      setBusy(false);
    },
    [
      activeCase,
      cases,
      hospitals,
      addObservation,
      addTrace,
      createNewCase,
      speakWithSarvam,
      stopSpeaking,
      triggerDeterioration,
    ]
  );

  const handleUtteranceRef = useRef(handleUtterance);
  handleUtteranceRef.current = handleUtterance;

  const startLiveAmplitudeMeter = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bars = [1, 3, 5, 7, 9].map((idx) => Math.max(0.18, Math.min(1, (data[idx] ?? 0) / 145)));
        setLevels(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // ignore meter error
    }
  };

  const toggleMic = async () => {
    // Barge-in: tapping Speak immediately stops ongoing TTS playback
    stopSpeaking();

    if (listening) {
      try {
        mediaRef.current?.stop();
      } catch {
        // ignore
      }
      stopAudioMeter();
      setListening(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      startLiveAmplitudeMeter(stream);

      const mimeType =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const ext = (mr.mimeType || mimeType).includes("mp4") ? "mp4" : "webm";

      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stopAudioMeter();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const baseMime = (mr.mimeType || "audio/webm").toLowerCase().split(";")[0].trim() || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: baseMime });
        if (blob.size < 256) {
          toast.info("Audio too short — speak clearly, then tap Stop.");
          return;
        }
        const form = new FormData();
        form.append("file", blob, `utterance.${ext}`);
        form.append("language_code", langRef.current);
        setTranscribing(true);
        try {
          const res = await fetch("/api/voice/stt", { method: "POST", body: form });
          const data = (await res.json().catch(() => ({}))) as {
            transcript?: string;
            configured?: boolean;
            note?: string;
            error?: string;
            status?: number;
          };
          if (!res.ok) {
            toast.error(
              data.error
                ? `${data.error}${data.status ? ` (HTTP ${data.status})` : ""}`
                : "Speech recognition failed — try again or type below."
            );
            return;
          }
          if (data.configured === false) {
            toast.info(data.note || "Add SARVAM_API_KEY for live speech.");
            return;
          }
          const clean = (data.transcript ?? "").trim();
          if (clean) {
            await handleUtteranceRef.current(clean);
          } else {
            toast.info("No speech heard — check mic input or speak closer.");
          }
        } catch {
          toast.error("Voice service unreachable — type or tap a quick prompt.");
        } finally {
          setTranscribing(false);
        }
      };

      // Timeslice 250ms guarantees chunks flush reliably on Chrome/Edge/Windows headsets
      mr.start(250);
      mediaRef.current = mr;
      setListening(true);
    } catch {
      stopAudioMeter();
      toast.error("Microphone permission denied — allow mic in browser or type below.");
    }
  };

  return (
    <div
      className={cn(
        "w-full flex flex-col items-center gap-2",
        floating ? "max-w-[calc(100vw-24px)] lg:max-w-[min(640px,calc(100vw-620px))] xl:max-w-2xl" : ""
      )}
    >
      {/* Floating Evidence-Anchored Voice Reply Card */}
      <AnimatePresence>
        {lastReply && (
          <motion.div
            aria-live="polite"
            initial={{ opacity: 0, transform: "translateY(10px) scale(0.97)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: "translateY(6px) scale(0.97)" }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="surface-panel w-full rounded-2xl px-4 py-3 flex items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-start gap-2 text-sm font-medium text-[var(--text-primary)] leading-snug">
                {speaking ? (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    aria-label="Stop speaking"
                    className="h-5 w-5 rounded-full bg-[var(--accent-ops-soft)] text-[var(--accent-ops)] inline-flex items-center justify-center shrink-0 mt-0.5 cursor-pointer"
                    title="Interrupt / stop voice"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <Volume2 className="h-4 w-4 text-[var(--accent-ops)] shrink-0 mt-0.5" />
                )}
                <span className="break-words">{lastReply.text}</span>
              </div>
              <div className="font-mono-nums text-[10px] text-[var(--text-muted)] pl-6">
                {lastReply.evidence} · {lastReply.engine}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setLastReply(null);
              }}
              aria-label="Dismiss reply"
              className="h-6 w-6 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Frosted Spotlight Voice Capsule with live audio amplitude bars */}
      <div
        className={cn(
          "w-full rounded-2xl p-1.5 flex items-center gap-1.5 transition-shadow duration-200",
          floating ? "glass-sheet" : "bg-[var(--bg-subtle)]",
          listening && "ring-2 ring-[#ef4444]/60 shadow-[0_0_28px_rgba(239,68,68,0.28)]",
          (transcribing || busy) && !listening && "ring-1 ring-[var(--accent-ops-fill)]/50"
        )}
      >
        <button
          type="button"
          onClick={toggleMic}
          aria-label={listening ? "Stop recording" : "Speak to SANJAY"}
          className={cn(
            "h-9 rounded-xl px-3 inline-flex items-center gap-1.5 text-xs font-semibold transition-[background-color,transform] duration-150 active:scale-[0.96] cursor-pointer shrink-0",
            listening
              ? "bg-[#dc2626] text-white"
              : "bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-88"
          )}
        >
          {listening ? (
            <>
              <span className="flex items-center gap-[2px] h-4" aria-hidden="true">
                {levels.map((lvl, i) => (
                  <motion.span
                    key={i}
                    animate={{ scaleY: lvl }}
                    transition={{ duration: 0.08 }}
                    className="w-[2.5px] h-full rounded-full bg-white origin-center"
                  />
                ))}
              </span>
              <Square className="h-3 w-3 ml-0.5" />
            </>
          ) : transcribing || busy ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">Thinking</span>
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Speak</span>
            </>
          )}
        </button>

        <input
          type="text"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !busy) void handleUtterance(transcript);
          }}
          aria-label="Ask SANJAY in Hindi or English"
          placeholder={
            listening
              ? "Listening… tap Stop to send"
              : transcribing
              ? "Understanding your voice…"
              : busy
              ? "SANJAY is checking live records…"
              : lang === "hi-IN"
              ? "पूछें: “कौन सा अस्पताल खाली है?”"
              : "Ask: “Which hospital is open?”"
          }
          className="h-10 flex-1 min-w-0 bg-transparent px-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <button
          type="button"
          onClick={() => setLang((l) => (l === "hi-IN" ? "en-IN" : "hi-IN"))}
          aria-label="Toggle Hindi or English"
          className="h-8 px-2.5 rounded-lg text-[11px] font-mono-nums font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
        >
          {lang === "hi-IN" ? "HI" : "EN"}
        </button>

        <button
          type="button"
          onClick={() => void handleUtterance(transcript)}
          disabled={busy || !transcript.trim()}
          aria-label="Send command"
          className="h-9 w-9 rounded-xl inline-flex items-center justify-center bg-[var(--text-primary)] text-[var(--bg-canvas)] disabled:opacity-30 active:scale-[0.95] transition-transform cursor-pointer shrink-0"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>

      {/* Quiet inline example prompts */}
      <div className="hidden sm:flex items-center justify-center gap-3.5 text-[11px] text-[var(--text-muted)]">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("कौन सा अस्पताल खाली है?")}
          className="hover:text-[var(--text-primary)] transition-colors disabled:opacity-45 cursor-pointer"
        >
          “कौन सा अस्पताल खाली है?”
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("संजय, क्या ये अस्पताल पहुँच गए?")}
          className="hover:text-[var(--text-primary)] transition-colors disabled:opacity-45 cursor-pointer"
        >
          “क्या ये पहुँच गए?”
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("दो बार उल्टी हुई है, सिर पर चोट थी")}
          className="text-[var(--triage-red)] hover:underline transition-colors disabled:opacity-45 cursor-pointer"
        >
          “दो बार उल्टी हुई है”
        </button>
      </div>
    </div>
  );
}
