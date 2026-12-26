"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Mic, Square, Volume2, ArrowUp, X } from "lucide-react";
import { useSanjay } from "@/lib/sanjay-store";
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

function isRedFlagText(lower: string): boolean {
  return [
    "bleed",
    "blood",
    "खून",
    "breathing",
    "breath",
    "सांस",
    "chok",
    "seizure",
    "pulse",
    "fracture",
    "chest",
    "head",
    "सिर",
    "vomit",
    "उल्टी",
    "unconscious",
    "behosh",
    "बेहोश",
  ].some((k) => lower.includes(k));
}

export function VoiceBar({ floating = false }: { floating?: boolean }) {
  const {
    activeCase,
    answerStatusQuestion,
    triggerDeterioration,
    addObservation,
    addTrace,
  } = useSanjay();

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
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
  const chunksRef = useRef<Blob[]>([]);
  const langRef = useRef(lang);
  langRef.current = lang;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    return () => {
      try {
        if (mediaRef.current && mediaRef.current.state !== "inactive") {
          mediaRef.current.stop();
        }
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const speakWithSarvam = useCallback(async (text: string, targetLang: "hi-IN" | "en-IN") => {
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
          await audio.play();
          return "bulbul:v4-flash";
        }
      }
    } catch {
      // fall through
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = targetLang;
      window.speechSynthesis.speak(u);
      return "Web Speech";
    }
    return "Text";
  }, []);

  const handleUtterance = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busyRef.current) return;
      const activeLang = langRef.current;
      setBusy(true);
      setTranscript(trimmed);

      const lower = trimmed.toLowerCase();

      // Clause-scoped safety check: "no bleeding, patient is unconscious" MUST still escalate!
      const clauses = lower
        .split(/[,.;]+|\s+(?:and|but|however|lekin|aur)\s+|\s*(?:लेकिन|मगर|और)\s*/i)
        .map((c) => c.trim())
        .filter(Boolean);
      const isDeterioration = clauses.some((clause) => {
        const criticalNeg = ["not breathing", "no breathing", "सांस नहीं", "साँस नहीं", "no pulse", "नब्ज नहीं"].some(
          (k) => clause.includes(k)
        );
        if (criticalNeg) return true;
        const hitsDanger = [
          "उल्टी",
          "vomit",
          "behosh",
          "बेहोश",
          "unconscious",
          "seizure",
          "दौरा",
        ].some((k) => clause.includes(k));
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
        const engine = await speakWithSarvam(replyText, activeLang);
        setLastReply({ text: replyText, evidence: `ALERT_V${nextV}`, engine });
        setBusy(false);
        return;
      }

      if (
        lower.includes("पहुँच") ||
        lower.includes("pahunch") ||
        lower.includes("arrived") ||
        lower.includes("reached") ||
        lower.includes("status")
      ) {
        const ans = answerStatusQuestion(trimmed);
        const replyText = activeLang === "hi-IN" ? ans.answerHi : ans.answerEn;
        const engine = await speakWithSarvam(replyText, activeLang);
        setLastReply({ text: replyText, evidence: ans.evidence, engine });
        addTrace({
          stepType: "VOICE_PARSE",
          summary: `Voice query: "${trimmed.slice(0, 48)}"`,
          evidenceRef: `${ans.evidence} · ${engine}`,
        });
        setBusy(false);
        return;
      }

      const zone = detectBodyZone(lower);
      addObservation({
        bodyZone: zone,
        label: trimmed.slice(0, 60),
        severityFlag: isRedFlagText(lower) ? "RED_FLAG" : "CAUTION",
        notes: `Captured via voice (${activeLang}). Human verification required.`,
        source: "VOICE_RESPONDER",
        verified: false,
      });
      const replyText =
        activeLang === "hi-IN"
          ? `निरीक्षण (${zone}) केस रिकॉर्ड में जोड़ा गया।`
          : `Observation logged on ${zone}.`;
      const engine = await speakWithSarvam(replyText, activeLang);
      setLastReply({ text: replyText, evidence: `VOICE · ${zone}`, engine });
      setBusy(false);
    },
    [
      activeCase.alertVersion,
      addObservation,
      addTrace,
      answerStatusQuestion,
      speakWithSarvam,
      triggerDeterioration,
    ]
  );

  const handleUtteranceRef = useRef(handleUtterance);
  handleUtteranceRef.current = handleUtterance;

  const toggleMic = async () => {
    if (listening) {
      mediaRef.current?.stop();
      setListening(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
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
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        // Strip `;codecs=opus` before uploading so Sarvam saaras:v4 accepts Chrome/Edge audio cleanly.
        const baseMime = (mr.mimeType || "audio/webm").toLowerCase().split(";")[0].trim() || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: baseMime });
        if (blob.size < 256) {
          toast.info("Audio too short — speak a phrase, then tap Stop.");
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
            toast.info(data.note || "Add SARVAM_API_KEY in .env.local for live STT.");
            return;
          }
          const clean = (data.transcript ?? "").trim();
          if (clean) {
            await handleUtteranceRef.current(clean);
          } else {
            toast.info("No speech detected — speak closer to the mic and try again.");
          }
        } catch {
          toast.error("Voice service unreachable — type or use quick prompts.");
        } finally {
          setTranscribing(false);
        }
      };
      mr.start();
      mediaRef.current = mr;
      setListening(true);
    } catch {
      toast.error("Microphone blocked — type or use quick prompts");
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
            initial={{ opacity: 0, transform: "translateY(8px) scale(0.98)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: "translateY(6px) scale(0.98)" }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="surface-panel w-full rounded-2xl px-4 py-3 flex items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-start gap-2 text-sm font-medium text-[var(--text-primary)] leading-snug">
                <Volume2 className="h-4 w-4 text-[var(--accent-ops)] shrink-0 mt-0.5" />
                <span>{lastReply.text}</span>
              </div>
              <div className="font-mono-nums text-[10px] text-[var(--text-muted)] pl-6">
                {lastReply.evidence} · {lastReply.engine}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastReply(null)}
              aria-label="Dismiss reply"
              className="h-6 w-6 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Frosted Spotlight Voice Capsule */}
      <div
        className={cn(
          "w-full rounded-2xl p-1.5 flex items-center gap-1.5",
          floating ? "glass-sheet" : "bg-[var(--bg-subtle)]"
        )}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            aria-hidden="true"
            className="hidden sm:flex items-center gap-0.5 h-3 mr-0.5"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                style={{ animationDelay: `${i * 0.22}s` }}
                className={cn(
                  "w-0.5 rounded-full transition-colors",
                  listening || busy || transcribing
                    ? "voice-bar-wave h-full bg-[#dc2626]"
                    : "h-1.5 bg-[var(--accent-ops)] opacity-60"
                )}
              />
            ))}
          </span>
          <button
            type="button"
            onClick={toggleMic}
            aria-label={listening ? "Stop recording" : "Speak to SANJAY"}
            className={cn(
              "h-9 rounded-lg px-3 inline-flex items-center gap-1.5 text-xs font-semibold transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.96] cursor-pointer shrink-0",
              listening
                ? "bg-[#dc2626] text-white"
                : "bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-88"
            )}
          >
            {listening ? (
              <>
                <div className="flex items-center gap-0.5 h-3.5">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      style={{ animationDelay: `${i * 0.12}s` }}
                      className="voice-bar-wave w-0.5 h-full rounded-full bg-white"
                    />
                  ))}
                </div>
                <Square className="h-3 w-3" />
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Speak</span>
              </>
            )}
          </button>
        </div>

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
              ? "Transcribing voice…"
              : lang === "hi-IN"
              ? "पूछें: “क्या ये पहुँच गए?”"
              : "Ask: “Have they arrived?”"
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

      {/* Quiet inline example prompts — zero competing pill clutter */}
      <div className="hidden sm:flex items-center justify-center gap-4 text-[11px] text-[var(--text-muted)]">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("संजय, क्या ये अस्पताल पहुँच गए?")}
          className="hover:text-[var(--text-primary)] transition-colors disabled:opacity-45 cursor-pointer"
        >
          Ask: “क्या ये अस्पताल पहुँच गए?”
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("दो बार उल्टी हुई है, सिर पर चोट थी")}
          className="text-[var(--triage-red)] hover:underline transition-colors disabled:opacity-45 cursor-pointer"
        >
          Report: “दो बार उल्टी हुई है”
        </button>
      </div>
    </div>
  );
}
