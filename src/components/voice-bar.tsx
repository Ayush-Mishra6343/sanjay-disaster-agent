"use client";

import { arrivalStatusReply, isQuickArrivalQuestion } from "@/lib/arrival-status";
import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import {
  Mic,
  Square,
  Volume2,
  VolumeX,
  ArrowUp,
  X,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Globe,
  Check,
} from "lucide-react";
import { useSanjay, effectiveEta } from "@/lib/sanjay-store";
import { extractActiveRedFlags } from "@/lib/security/safety-guards";
import {
  SARVAM_LANGUAGES,
  SARVAM_TTS_CODES,
  getSarvamLanguage,
  type SarvamLangCode,
} from "@/lib/sarvam-languages";
import { cn } from "@/lib/utils";
import type { BodyZoneId } from "@/lib/sanjay-types";
import { toast } from "sonner";

type VoicePhase = "idle" | "listening" | "transcribing" | "checking" | "speaking";

interface VoiceReply {
  text: string;
  evidence: string;
  engine: string;
  isAlert?: boolean;
  statusLabel?: "Proposed action" | "Logged locally" | "Confirmed";
  actionRoute?: string | null;
  actionLabel?: string | null;
  ttsEngine?: string | null;
}

const ROUTE_CTA_LABELS: Record<string, string> = {
  "/": "Open Live Map",
  "/field": "Open Add Patient",
  "/hospital": "Open Hospitals",
  "/family": "Open Find Family",
  "/tag": "Open QR Wristbands",
  "/health": "Open System Status",
};

interface VoiceTurn {
  id: string;
  userText: string;
  replyText: string;
  evidence: string;
  engine: string;
  timestamp: string;
}

const ALLOWED_NAV_ROUTES = new Set(["/", "/field", "/hospital", "/family", "/tag", "/health"]);

const VAD_SPEECH_RMS = 0.015;
const VAD_SILENCE_RMS = 0.01;
const VAD_SILENCE_MS = 1600;
const DEAD_MIC_PEAK_RMS = 0.004;
const STT_CLIENT_TIMEOUT_MS = 10_000;
const UNDO_WINDOW_SECONDS = 8;

/** Encode captured Float32 PCM chunks into a compact 16 kHz mono Int16 WAV Blob (Sarvam's fastest, codec-free format). */
function encodeWav16kMono(chunks: Float32Array[], inputSampleRate: number): Blob {
  const totalSamples = chunks.reduce((sum, a) => sum + a.length, 0);
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  const targetRate = 16000;
  const outLength = Math.max(1, Math.floor((merged.length * targetRate) / Math.max(1, inputSampleRate)));
  const buffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(buffer);
  const writeAscii = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + outLength * 2, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, outLength * 2, true);

  const ratio = inputSampleRate / targetRate;
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let acc = 0;
    for (let j = start; j < end; j++) acc += merged[j] || 0;
    const sample = Math.max(-1, Math.min(1, acc / (end - start)));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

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
  if (lower.includes("neck") || lower.includes("गर्दन") || lower.includes("throat") || lower.includes("गला"))
    return "neck";
  return "head";
}

function detectDeteriorationBodyZone(lower: string, flags: string[]): BodyZoneId {
  if (
    lower.includes("neck") ||
    lower.includes("गर्दन") ||
    lower.includes("throat") ||
    lower.includes("गला") ||
    lower.includes("chok")
  ) {
    return "neck";
  }
  const isAirwayOrBreathing =
    lower.includes("breathing") ||
    lower.includes("सांस") ||
    lower.includes("साँस") ||
    lower.includes("airway") ||
    lower.includes("chest") ||
    lower.includes("छाती") ||
    lower.includes("pulse") ||
    lower.includes("नब्ज") ||
    flags.some((f) => f.toLowerCase().includes("airway") || f.toLowerCase().includes("breathing"));
  if (isAirwayOrBreathing) return "chest";
  return detectBodyZone(lower);
}

function resolveEvidenceRoute(evidence: string): string | null {
  const up = evidence.toUpperCase();
  if (up.includes("ALERT_V") || up.includes("QR") || up.includes("HOSPITAL") || up.includes("/HOSPITAL")) return "/hospital";
  if (up.includes("REUNIFY") || up.includes("FAMILY") || up.includes("/FAMILY")) return "/family";
  if (up.includes("HEALTH") || up.includes("/HEALTH")) return "/health";
  if (up.includes("/TAG")) return "/tag";
  if (up.includes("VOICE") || up.includes("NEW_TAG") || up.includes("/FIELD")) return "/field";
  return null;
}

function formatNowShort(): string {
  return new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function vibrate(pattern: number[]) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported vibration APIs
  }
}

export function VoiceBar({ floating = false }: { floating?: boolean }) {
  const router = useRouter();
  const sanjay = useSanjay();
  const {
    activeCase,
    cases,
    hospitals,
    createNewCase,
    triggerDeterioration,
    addObservation,
    addTrace,
  } = sanjay;
  const undoLastDeterioration = (
    sanjay as typeof sanjay & { undoLastDeterioration?: () => void }
  ).undoLastDeterioration;

  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>([0.2, 0.25, 0.2, 0.25, 0.2]);
  const [transcript, setTranscript] = useState("");
  const [lastReply, setLastReply] = useState<VoiceReply | null>(null);
  const [history, setHistory] = useState<VoiceTurn[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0);
  const [lang, setLang] = useState<SarvamLangCode>("en-IN");
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const activeLangSpec = getSarvamLanguage(lang);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [langMenuOpen]);

  const listening = phase === "listening";
  const transcribing = phase === "transcribing";
  const checking = phase === "checking";
  const speaking = phase === "speaking";
  const busy = transcribing || checking;

  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const wavCtxRef = useRef<AudioContext | null>(null);
  const wavProcRef = useRef<ScriptProcessorNode | null>(null);
  const wavSrcRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const peakRmsRef = useRef(0);
  const micLabelRef = useRef("");
  const interimRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const sttAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const stopFiredRef = useRef(false);
  const langRef = useRef(lang);

  const selectLanguage = useCallback((code: SarvamLangCode) => {
    langRef.current = code;
    setLang(code);
    try {
      window.localStorage.setItem("sanjay-voice-language", code);
    } catch {
      // Keep the selection for this control when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("sanjay-voice-language");
      if (stored && SARVAM_TTS_CODES.has(stored)) {
        const code = getSarvamLanguage(stored).code;
        langRef.current = code;
        setLang(code);
      }
    } catch {
      // Use the default language when storage is unavailable.
    }
  }, []);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  // VAD refs
  const speechDetectedRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);
  const vadTriggeredRef = useRef(false);

  // Elapsed timer for active non-idle phase
  useEffect(() => {
    if (phase === "idle") {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [phase]);

  // 8-second countdown for Undo / Misheard button
  useEffect(() => {
    if (undoSecondsLeft <= 0) return;
    const id = window.setTimeout(() => {
      setUndoSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [undoSecondsLeft]);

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
    speechDetectedRef.current = false;
    silenceStartRef.current = null;
    setLevels([0.2, 0.25, 0.2, 0.25, 0.2]);
  }, []);

  /** Barge-in safety: immediately cut off TTS playback & in-flight TTS fetch when user interrupts. */
  const stopSpeaking = useCallback(() => {
    try {
      ttsAbortRef.current?.abort();
      ttsAbortRef.current = null;
    } catch {
      // ignore
    }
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
    setPhase((p) => (p === "speaking" ? "idle" : p));
  }, []);

  useEffect(() => {
    return () => {
      stopAudioMeter();
      stopSpeaking();
      try {
        interimRecRef.current?.stop();
        interimRecRef.current = null;
      } catch {
        // ignore
      }
      try {
        wavProcRef.current?.disconnect();
        wavSrcRef.current?.disconnect();
        void wavCtxRef.current?.close();
        wavCtxRef.current = null;
      } catch {
        // ignore
      }
      try {
        sttAbortRef.current?.abort();
        sttAbortRef.current = null;
      } catch {
        // ignore
      }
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

  const pushHistory = useCallback(
    (userText: string, replyText: string, evidence: string, engine: string) => {
      setHistory((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            userText,
            replyText,
            evidence,
            engine,
            timestamp: formatNowShort(),
          },
          ...prev,
        ].slice(0, 3)
      );
    },
    []
  );

  const speakWithSarvam = useCallback(
    async (text: string, targetLang: SarvamLangCode) => {
      stopSpeaking();
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 7_000);
      try {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language_code: targetLang }),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return "Text";
        if (res.ok) {
          const data = await res.json();
          if (controller.signal.aborted) return "Text";
          if (data.audioBase64) {
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            audioRef.current = audio;
            audio.onended = () => setPhase((p) => (p === "speaking" ? "idle" : p));
            audio.onerror = () => setPhase((p) => (p === "speaking" ? "idle" : p));
            setPhase("speaking");
            await audio.play();
            return "Sarvam Voice";
          }
        }
      } catch {
        setPhase((p) => (p === "speaking" ? "idle" : p));
        if (controller.signal.aborted) return "Text";
        // Browser autoplay blocked or network hiccup -> fall through to Web Speech
      } finally {
        window.clearTimeout(timeoutId);
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = targetLang;
          u.onstart = () => setPhase("speaking");
          u.onend = () => setPhase((p) => (p === "speaking" ? "idle" : p));
          u.onerror = () => setPhase((p) => (p === "speaking" ? "idle" : p));
          window.speechSynthesis.speak(u);
          return "Browser Voice";
        } catch {
          setPhase((p) => (p === "speaking" ? "idle" : p));
        }
      }
      return "Text";
    },
    [stopSpeaking]
  );

  const handleUndoDeterioration = useCallback(() => {
    stopSpeaking();
    vibrate([25]);
    setUndoSecondsLeft(0);
    if (typeof undoLastDeterioration === "function") {
      undoLastDeterioration();
    }
    const msg =
      langRef.current === "hi-IN"
        ? "अलर्ट वापस लिया गया — गलत आवाज़ पहचान रद्द।"
        : "Escalation reverted — misheard voice alert cleared.";
    setLastReply({
      text: msg,
      evidence: "VOICE · UNDONE",
      engine: "Safety Guard",
      isAlert: false,
      statusLabel: "Confirmed",
    });
    toast.success("Voice escalation reverted.");
  }, [stopSpeaking, undoLastDeterioration]);

  const handleUtterance = useCallback(
    async (text: string, options?: { fromStt?: boolean }) => {
      const trimmed = text.trim();
      if (!trimmed || (!options?.fromStt && busyRef.current)) return;
      const capturedTagId = activeCase.tagId;
      const activeLang =
        langRef.current === "en-IN" && /(?:क्या|अस्पताल|पहुँच|पहुंच|उल्टी)/u.test(trimmed)
          ? "hi-IN"
          : langRef.current;
      setPhase("checking");
      setTranscript(trimmed);
      stopSpeaking();

      const lower = trimmed.toLowerCase();

      // Unified clause-scoped safety check (zero LLM latency on life-safety danger signs)
      const redCheck = extractActiveRedFlags([trimmed]);

      if (redCheck.requiresFreshErAck) {
        if (activeCase.status === "ARRIVED_QR_VERIFIED") {
          const replyText =
            activeLang === "hi-IN"
              ? "पहुँचने की पुष्टि हो चुकी है। नई जानकारी ईआर टीम को दें।"
              : "Arrival is verified. Report the new finding to the ER team.";
          const evidence = "STATUS · ARRIVED_QR_VERIFIED";
          setLastReply({ text: replyText, evidence, engine: "Safety Guard", isAlert: false });
          pushHistory(trimmed, replyText, evidence, "Safety Guard");
          setPhase("idle");
          void speakWithSarvam(replyText, activeLang);
          return;
        }
        const nextV = activeCase.alertVersion + 1;
        const zone = detectDeteriorationBodyZone(lower, redCheck.flags);
        const label = redCheck.flags[0] || "Critical danger sign reported";

        // Pass detected bodyZone as optional 4th argument to triggerDeterioration
        (
          triggerDeterioration as (
            l: string,
            n: string,
            s?: typeof activeCase.clinicalObservations[number]["source"],
            bz?: BodyZoneId
          ) => void
        )(
          label,
          `Voice report for ${capturedTagId}: "${trimmed}". Proposed action: fresh ER acknowledgement required.`,
          "VOICE_RESPONDER",
          zone
        );

        vibrate([60, 40, 60]);
        setUndoSecondsLeft(UNDO_WINDOW_SECONDS);

        const replyText =
          activeLang === "hi-IN"
            ? `स्थानीय रूप से दर्ज (${capturedTagId}): ${label}। प्रस्तावित कार्रवाई — अलर्ट v${nextV} के लिए ER पुष्टि जरूरी।`
            : `Logged locally (${capturedTagId}): ${label}. Proposed action — Alert v${nextV} requires fresh ER confirmation.`;
        const ev = `ALERT_V${nextV}`;
        setLastReply({
          text: replyText,
          evidence: ev,
          engine: "Safety Guard",
          isAlert: true,
          statusLabel: "Logged locally",
        });
        pushHistory(trimmed, replyText, ev, "Safety Guard");
        // Unlock input controls immediately once text reply is shown; load TTS in background
        setPhase("idle");
        void speakWithSarvam(replyText, activeLang).then((ttsEngine) => {
          setLastReply((prev) =>
            prev && prev.text === replyText && prev.evidence === ev
              ? { ...prev, ttsEngine }
              : prev
          );
        });
        return;
      }

      if ((activeLang === "en-IN" || activeLang === "hi-IN") && isQuickArrivalQuestion(trimmed)) {
        const assigned = hospitals.find((hospital) => hospital.id === activeCase.assignedHospitalId);
        const status = arrivalStatusReply(
          { ...activeCase, assignedHospital: assigned?.shortName },
          trimmed
        );
        const replyText = activeLang === "hi-IN" ? status.replyHi : status.replyEn;
        const verified = status.evidence.includes("ARRIVED_QR_VERIFIED");
        const actionRoute = resolveEvidenceRoute(status.evidence);
        const engine = "Case record";

        setLastReply({
          text: replyText,
          evidence: status.evidence,
          engine,
          isAlert: false,
          statusLabel: verified ? "Confirmed" : undefined,
          actionRoute,
          actionLabel: actionRoute ? ROUTE_CTA_LABELS[actionRoute] ?? null : null,
        });
        pushHistory(trimmed, replyText, status.evidence, engine);
        addTrace({
          stepType: "VOICE_PARSE",
          summary: `Voice (status_check): "${trimmed.slice(0, 48)}"`,
          evidenceRef: `${status.evidence} · ${engine}`,
        });
        setPhase("idle");
        void speakWithSarvam(replyText, activeLang).then((ttsEngine) => {
          setLastReply((previous) =>
            previous && previous.text === replyText && previous.evidence === status.evidence
              ? { ...previous, ttsEngine }
              : previous
          );
        });
        return;
      }

      // Real conversational Gemini+Sarvam Voice Agent turn (/api/voice/ask)
      try {
        const assignedH = hospitals.find((h) => h.id === activeCase.assignedHospitalId);
        const recH = hospitals.find((h) => h.id === activeCase.recommendedHospitalId);
        const res = await fetch("/api/voice/ask", {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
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
            replyLocal?: string;
            evidence: string;
            engine: string;
            observation?: {
              bodyZone?: BodyZoneId;
              label?: string;
              severityFlag?: "RED_FLAG" | "CAUTION" | "INFO";
            } | null;
            action?: {
              type: "open_route" | "new_person" | "focus_hospital" | null;
              target?: string;
            } | null;
          };

          let statusLabel: VoiceReply["statusLabel"] | undefined;
          let evidenceOut = data.evidence;
          let replyText =
            activeLang === "en-IN"
              ? data.replyEn
              : activeLang === "hi-IN"
              ? data.replyHi
              : data.replyLocal || data.replyHi || data.replyEn;
          let actionRoute: string | null =
            data.action?.type === "open_route" &&
            data.action.target &&
            ALLOWED_NAV_ROUTES.has(data.action.target)
              ? data.action.target
              : null;

          if (data.intent === "new_person" || data.action?.type === "new_person") {
            const newTagId = createNewCase();
            statusLabel = "Confirmed";
            evidenceOut = `[NEW_TAG · ${newTagId}]`;
            actionRoute = "/field";
            replyText =
              activeLang === "hi-IN"
                ? `टैग ${newTagId} बन गया। 'Add Patient' खुल रहा है — फोटो जोड़ें, प्रायोरिटी चुनें और अस्पताल को अलर्ट भेजें।`
                : `Created ${newTagId}. Opening Add Patient — upload or snap a photo, set triage priority, and alert a hospital.`;
            toast.success(
              activeLang === "hi-IN"
                ? `${newTagId} बन गया — Add Patient खुल रहा है`
                : `${newTagId} created — opening Add Patient`
            );
            router.push("/field");
          } else if (data.intent === "log_observation" && data.observation?.label) {
            (
              addObservation as (
                obs: Parameters<typeof addObservation>[0],
                targetTagId?: string
              ) => void
            )(
              {
                bodyZone: data.observation.bodyZone || detectBodyZone(lower),
                label: data.observation.label.slice(0, 80),
                severityFlag: data.observation.severityFlag || "CAUTION",
                notes: `Voice report: "${trimmed.slice(0, 120)}"`,
                source: "VOICE_RESPONDER",
                verified: false,
              },
              capturedTagId
            );
            statusLabel = "Logged locally";
          } else if (data.evidence.toUpperCase().includes("QR_VERIFIED")) {
            statusLabel = "Confirmed";
          } else if (data.intent === "deterioration" || data.action?.type === "focus_hospital") {
            statusLabel = "Proposed action";
          }

          if (
            data.action?.type === "open_route" &&
            data.action.target &&
            ALLOWED_NAV_ROUTES.has(data.action.target)
          ) {
            router.push(data.action.target);
          }

          const isAlert =
            data.intent === "deterioration" ||
            evidenceOut.toUpperCase().includes("ALERT_V") ||
            evidenceOut.toUpperCase().includes("RED_FLAG");
          const resolvedRoute = actionRoute ?? resolveEvidenceRoute(evidenceOut);
          setLastReply({
            text: replyText,
            evidence: evidenceOut,
            engine: data.engine,
            isAlert,
            statusLabel,
            actionRoute: resolvedRoute,
            actionLabel: resolvedRoute ? ROUTE_CTA_LABELS[resolvedRoute] ?? null : null,
          });
          pushHistory(trimmed, replyText, evidenceOut, data.engine);
          addTrace({
            stepType: "VOICE_PARSE",
            summary: `Voice (${data.intent}): "${trimmed.slice(0, 48)}"`,
            evidenceRef: `${evidenceOut} · ${data.engine}`,
          });
          // Unlock input controls immediately once answer is shown; fetch & play TTS asynchronously
          setPhase("idle");
          void speakWithSarvam(replyText, activeLang).then((ttsEngine) => {
            setLastReply((prev) =>
              prev && prev.text === replyText && prev.evidence === evidenceOut
                ? { ...prev, ttsEngine }
                : prev
            );
          });
          return;
        }
      } catch {
        // Fallback below if network unreachable
      }

      const fallbackReply =
        activeLang === "hi-IN"
          ? `टैग ${activeCase.tagId} सक्रिय है। नेटवर्क दोबारा जांचें।`
          : `Tag ${activeCase.tagId} is active. Voice agent unreachable right now.`;
      setLastReply({ text: fallbackReply, evidence: "OFFLINE", engine: "Local", isAlert: false });
      pushHistory(trimmed, fallbackReply, "OFFLINE", "Local");
      setPhase("idle");
    },
    [
      activeCase,
      cases,
      hospitals,
      addObservation,
      addTrace,
      createNewCase,
      pushHistory,
      router,
      speakWithSarvam,
      stopSpeaking,
      triggerDeterioration,
    ]
  );

  const handleUtteranceRef = useRef(handleUtterance);
  handleUtteranceRef.current = handleUtterance;

  const startLiveAmplitudeMeter = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);

      speechDetectedRef.current = false;
      silenceStartRef.current = null;
      vadTriggeredRef.current = false;

      const tick = () => {
        analyser.getByteFrequencyData(freqData);
        const bars = [2, 6, 10, 14, 18].map((idx) =>
          Math.max(0.18, Math.min(1, (freqData[idx] ?? 0) / 145))
        );
        setLevels(bars);

        // RMS silence auto-stop (VAD): after speech exceeds threshold, 1.6s silence auto-stops
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const now = performance.now();

        if (rms >= VAD_SPEECH_RMS) {
          speechDetectedRef.current = true;
          silenceStartRef.current = null;
        } else if (speechDetectedRef.current && rms < VAD_SILENCE_RMS) {
          if (silenceStartRef.current === null) {
            silenceStartRef.current = now;
          } else if (now - silenceStartRef.current >= VAD_SILENCE_MS && !vadTriggeredRef.current) {
            vadTriggeredRef.current = true;
            try {
              if (mediaRef.current && mediaRef.current.state === "recording") {
                vibrate([25]);
                mediaRef.current.stop();
              }
            } catch {
              // ignore
            }
            stopAudioMeter();
            return;
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // ignore meter error
    }
  };

  // Hard safety watchdog: never let "Transcribing..." spin forever if MediaRecorder stalls
  useEffect(() => {
    if (phase !== "transcribing") return;
    const id = window.setTimeout(() => {
      if (sttAbortRef.current) {
        sttAbortRef.current.abort();
        sttAbortRef.current = null;
      }
      setPhase("idle");
      toast.error("Transcription timed out — please tap Speak again or type below.");
    }, STT_CLIENT_TIMEOUT_MS + 1500);
    return () => window.clearTimeout(id);
  }, [phase]);

  const sendAudioForStt = async (blob: Blob, ext: "wav" | "webm" | "mp4") => {
    const form = new FormData();
    form.append("file", blob, `utterance.${ext}`);
    // Let Sarvam saaras:v4 auto-detect spoken Hindi/English/Hinglish while keeping reply toggle independent
    form.append("language_code", "unknown");
    setPhase("transcribing");

    const controller = new AbortController();
    sttAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), STT_CLIENT_TIMEOUT_MS);

    try {
      const res = await fetch("/api/voice/stt", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        transcript?: string;
        languageCode?: string;
        configured?: boolean;
        note?: string;
        error?: string;
        status?: number;
      };
      if (!res.ok) {
        setPhase("idle");
        toast.error(
          data.error
            ? `${data.error}${data.status ? ` (HTTP ${data.status})` : ""}`
            : "Speech recognition failed — try again or type below."
        );
        return;
      }
      if (data.configured === false) {
        setPhase("idle");
        toast.info(data.note || "Add SARVAM_API_KEY for live speech.");
        return;
      }
      // Auto-mirror responder's spoken Indian language across all 11 Sarvam TTS languages!
      const detected = data.languageCode;
      if (detected && SARVAM_TTS_CODES.has(detected) && detected !== langRef.current) {
        const nextLang = detected as SarvamLangCode;
        const spec = getSarvamLanguage(nextLang);
        selectLanguage(nextLang);
        toast.info(`Detected ${spec.native} (${spec.english}) — replying in ${spec.english}.`);
      }
      const clean = (data.transcript ?? "").trim();
      if (clean) {
        window.clearTimeout(timeoutId);
        if (sttAbortRef.current === controller) {
          sttAbortRef.current = null;
        }
        await handleUtteranceRef.current(clean, { fromStt: true });
      } else {
        setPhase("idle");
        toast.info("No speech heard — check mic input or speak closer.");
      }
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError";
      setPhase("idle");
      if (aborted) {
        toast.error("Speech recognition timed out — tap Speak again or type below.");
      } else {
        toast.error("Voice service unreachable — type or tap a quick prompt.");
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (sttAbortRef.current === controller) {
        sttAbortRef.current = null;
      }
    }
  };

  const toggleMic = async () => {
    // Barge-in: tapping Speak immediately stops ongoing TTS playback
    stopSpeaking();

    // Allow canceling a slow/stuck transcription instead of overlapping a second mic session
    if (transcribing) {
      try {
        sttAbortRef.current?.abort();
        sttAbortRef.current = null;
      } catch {
        // ignore
      }
      setPhase("idle");
      toast.info("Transcription cancelled.");
      return;
    }

    if (listening) {
      vibrate([25]);
      const mr = mediaRef.current;
      stopAudioMeter();
      // Stop live interim SpeechRecognition captioning if active
      try {
        interimRecRef.current?.stop();
        interimRecRef.current = null;
      } catch {
        // ignore
      }
      // Prefer Web Audio 16 kHz mono WAV capture (proven 3.6× faster on Sarvam STT & codec-free)
      if (wavCtxRef.current && !stopFiredRef.current) {
        stopFiredRef.current = true;
        const ctx = wavCtxRef.current;
        const proc = wavProcRef.current;
        const src = wavSrcRef.current;
        const captured = pcmChunksRef.current;
        const peakRms = peakRmsRef.current;
        const micLabel = micLabelRef.current;
        wavCtxRef.current = null;
        wavProcRef.current = null;
        wavSrcRef.current = null;
        pcmChunksRef.current = [];
        try { proc?.disconnect(); } catch {}
        try { src?.disconnect(); } catch {}
        try { void ctx.close(); } catch {}
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        if (peakRms < DEAD_MIC_PEAK_RMS) {
          setPhase("idle");
          toast.error(
            micLabel
              ? `No mic signal detected on "${micLabel}" — check mute or Windows input device.`
              : "No mic signal detected — check mute or browser microphone device."
          );
          return;
        }
        const wavBlob = encodeWav16kMono(captured, ctx.sampleRate || 48000);
        if (wavBlob.size < 2048) {
          setPhase("idle");
          toast.info("Audio too short — speak clearly, then tap Stop.");
          return;
        }
        void sendAudioForStt(wavBlob, "wav");
        return;
      }
      if (mr && mr.state === "recording" && !stopFiredRef.current) {
        try {
          mr.stop();
        } catch {
          setPhase("idle");
          return;
        }
        setPhase("transcribing");
      } else if (!stopFiredRef.current) {
        // Recorder already ended before onstop could set state — don't hang in transcribing
        setPhase("idle");
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      micLabelRef.current = stream.getAudioTracks()[0]?.label || "";
      stopFiredRef.current = false;
      peakRmsRef.current = 0;

      // Progressive enhancement: show real-time interim captions in input bar while recording
      try {
        const win = window as unknown as {
          SpeechRecognition?: new () => BrowserSpeechRecognition;
          webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
        };
        const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
        if (SR) {
          const rec = new SR();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = langRef.current;
          rec.onresult = (e) => {
            let liveText = "";
            for (let i = 0; i < e.results.length; i++) {
              liveText += e.results[i]?.[0]?.transcript ?? "";
            }
            if (liveText.trim()) setTranscript(liveText.trim());
          };
          rec.onerror = () => {};
          rec.start();
          interimRecRef.current = rec;
        }
      } catch {
        // ignore if SpeechRecognition unavailable
      }

      // Primary path: 16 kHz mono PCM WAV via Web Audio (3.6× faster on Sarvam STT & immune to codec quirks)
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          await ctx.resume();
          const src = ctx.createMediaStreamSource(stream);
          const proc = ctx.createScriptProcessor(4096, 1, 1);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          pcmChunksRef.current = [];
          wavCtxRef.current = ctx;
          wavSrcRef.current = src;
          wavProcRef.current = proc;

          const freqData = new Uint8Array(analyser.frequencyBinCount);
          speechDetectedRef.current = false;
          silenceStartRef.current = null;
          vadTriggeredRef.current = false;

          proc.onaudioprocess = (ev) => {
            const ch = ev.inputBuffer.getChannelData(0);
            pcmChunksRef.current.push(new Float32Array(ch));
            let sumSq = 0;
            for (let i = 0; i < ch.length; i++) sumSq += ch[i] * ch[i];
            const rms = Math.sqrt(sumSq / Math.max(1, ch.length));
            if (rms > peakRmsRef.current) peakRmsRef.current = rms;
          };

          src.connect(analyser);
          src.connect(proc);
          proc.connect(ctx.destination);

          const meterTick = () => {
            if (!wavCtxRef.current) return;
            analyser.getByteFrequencyData(freqData);
            const bars = [2, 6, 10, 14, 18].map((idx) =>
              Math.max(0.18, Math.min(1, (freqData[idx] ?? 0) / 145))
            );
            setLevels(bars);
            rafRef.current = requestAnimationFrame(meterTick);
          };
          rafRef.current = requestAnimationFrame(meterTick);

          vibrate([25]);
          setPhase("listening");
          return;
        } catch {
          // Fall through cleanly to MediaRecorder if Web Audio capture fails
          try { await wavCtxRef.current?.close(); } catch {}
          wavCtxRef.current = null;
        }
      }

      // Fallback path: MediaRecorder (WebM/MP4)
      startLiveAmplitudeMeter(stream);
      const mimeType =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const mr = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      const ext: "webm" | "mp4" = (mr.mimeType || mimeType).includes("mp4") ? "mp4" : "webm";

      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        if (stopFiredRef.current) return;
        stopFiredRef.current = true;
        stopAudioMeter();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        mediaRef.current = null;
        const baseMime = (mr.mimeType || "audio/webm").toLowerCase().split(";")[0].trim() || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: baseMime });
        chunksRef.current = [];
        if (blob.size < 256) {
          setPhase("idle");
          toast.info("Audio too short — speak clearly, then tap Stop.");
          return;
        }
        await sendAudioForStt(blob, ext);
      };

      mr.start();
      mediaRef.current = mr;
      vibrate([25]);
      setPhase("listening");
    } catch {
      stopAudioMeter();
      setPhase("idle");
      toast.error("Microphone permission denied — allow mic in browser or type below.");
    }
  };

  const isAlert = Boolean(
    lastReply &&
      (lastReply.isAlert ||
        lastReply.evidence.toUpperCase().includes("ALERT_V") ||
        lastReply.evidence.toUpperCase().includes("RED_FLAG"))
  );
  const evidenceHref = lastReply
    ? lastReply.actionRoute ?? resolveEvidenceRoute(lastReply.evidence)
    : null;
  const ctaLabel =
    lastReply?.actionLabel ??
    (evidenceHref ? ROUTE_CTA_LABELS[evidenceHref] ?? null : null);

  const phaseLabel =
    phase === "listening"
      ? `Listening…${elapsedSec > 0 ? ` ${elapsedSec}s` : ""}`
      : phase === "transcribing"
      ? `Transcribing…${elapsedSec > 0 ? ` ${elapsedSec}s` : ""}`
      : phase === "checking"
      ? `Checking records…${elapsedSec > 0 ? ` ${elapsedSec}s` : ""}`
      : phase === "speaking"
      ? "Speaking…"
      : activeLangSpec.placeholder;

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
            role={isAlert ? "alert" : "status"}
            aria-live={isAlert ? "assertive" : "polite"}
            initial={{ opacity: 0, transform: "translateY(10px) scale(0.97)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: "translateY(6px) scale(0.97)" }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className={cn(
              "w-full rounded-2xl px-4 py-3 bg-[var(--bg-surface-elevated)]/95 backdrop-blur-xl border shadow-[var(--shadow-panel)]",
              isAlert
                ? "border-[var(--triage-red)]/70"
                : "border-[var(--border-strong)]"
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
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
                    <Volume2
                      className={cn(
                        "h-4 w-4 shrink-0 mt-0.5",
                        isAlert ? "text-[var(--triage-red)]" : "text-[var(--accent-ops)]"
                      )}
                    />
                  )}
                  <span className="break-words">{lastReply.text}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {evidenceHref ? (
                    <button
                      type="button"
                      onClick={() => router.push(evidenceHref)}
                      className={cn(
                        "font-mono-nums text-[10px] inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 border transition-colors cursor-pointer",
                        isAlert
                          ? "border-[var(--triage-red)]/50 bg-[var(--triage-red-soft)] text-[var(--triage-red)] hover:opacity-85"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                      )}
                      title={`Jump to ${evidenceHref}`}
                    >
                      {lastReply.evidence}
                      <ArrowUpRight className="h-2.5 w-2.5" />
                    </button>
                  ) : (
                    <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                      {lastReply.evidence}
                    </span>
                  )}

                  {lastReply.statusLabel && (
                    <span
                      className={cn(
                        "font-mono-nums text-[10px] inline-flex items-center rounded-md px-1.5 py-0.5 border",
                        lastReply.statusLabel === "Confirmed"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : lastReply.statusLabel === "Proposed action"
                          ? "border-[var(--triage-amber)]/40 bg-[var(--triage-amber-soft)] text-[var(--triage-amber)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      )}
                    >
                      {lastReply.statusLabel}
                    </span>
                  )}

                  {evidenceHref && ctaLabel && (
                    <button
                      type="button"
                      onClick={() => router.push(evidenceHref)}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-ops-soft)] border border-[var(--accent-ops-fill)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ops)] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      {ctaLabel}
                      <ArrowUpRight className="h-2.5 w-2.5" />
                    </button>
                  )}

                  <span className="font-mono-nums text-[10px] text-[var(--text-muted)]">
                    · {lastReply.engine}
                    {lastReply.ttsEngine ? ` · ${lastReply.ttsEngine}` : ""}
                  </span>

                  {undoSecondsLeft > 0 && isAlert && (
                    <button
                      type="button"
                      onClick={handleUndoDeterioration}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--triage-amber-soft)] border border-[var(--triage-amber)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--triage-amber)] hover:opacity-90 active:scale-[0.97] cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Undo / Misheard ({undoSecondsLeft}s)
                    </button>
                  )}

                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowHistory((s) => !s)}
                      aria-expanded={showHistory}
                      className="ml-auto inline-flex items-center gap-0.5 text-[10px] font-mono-nums text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Log ({history.length})
                      {showHistory ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setLastReply(null);
                  setShowHistory(false);
                }}
                aria-label="Dismiss reply"
                className="h-6 w-6 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Compact collapsible last-3-turns voice log */}
            <AnimatePresence>
              {showHistory && history.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="mt-2.5 pt-2 border-t border-[var(--border-hairline)] space-y-1.5 pl-6">
                    {history.map((turn) => (
                      <div
                        key={turn.id}
                        className="text-[11px] leading-snug text-[var(--text-secondary)] flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            “{turn.userText}”
                          </span>
                          <span className="font-mono-nums text-[9px] text-[var(--text-muted)] shrink-0">
                            {turn.timestamp}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {turn.replyText} <span className="font-mono-nums">{turn.evidence}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Frosted Spotlight Voice Capsule with live audio amplitude bars */}
      <div
        className={cn(
          "w-full rounded-2xl p-1.5 flex items-center gap-1.5 transition-shadow duration-200",
          floating
            ? "bg-[var(--bg-surface-elevated)]/92 backdrop-blur-xl border border-[var(--border-strong)] shadow-[var(--shadow-panel)]"
            : "bg-[var(--bg-subtle)]",
          listening && "ring-2 ring-[#ef4444]/60 shadow-[0_0_28px_rgba(239,68,68,0.28)]",
          (busy || speaking) && !listening && "ring-1 ring-[var(--accent-ops-fill)]/50"
        )}
      >
        <button
          type="button"
          onClick={toggleMic}
          aria-label={
            listening
              ? "Stop recording"
              : transcribing
              ? "Cancel transcription"
              : "Speak to SANJAY"
          }
          title={transcribing ? "Click to cancel transcription" : undefined}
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
          ) : busy ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">
                {transcribing ? "Transcribing" : "Checking"}
              </span>
            </>
          ) : speaking ? (
            <>
              <Volume2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Speaking</span>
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
          placeholder={phaseLabel}
          className="h-10 flex-1 min-w-0 bg-transparent px-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        {phase !== "idle" && (
          <span
            aria-live="polite"
            className="hidden md:inline font-mono-nums text-[10px] text-[var(--text-muted)] px-1.5 shrink-0"
          >
            {phase === "listening"
              ? `VAD ${elapsedSec}s`
              : phase === "transcribing"
              ? "STT"
              : phase === "checking"
              ? "AI"
              : "TTS"}
          </span>
        )}

        <div ref={langMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setLangMenuOpen((v) => !v)}
            aria-label="Select voice language (11 Indian languages)"
            aria-expanded={langMenuOpen}
            title={`Sarvam Multilingual (${activeLangSpec.english} · ${activeLangSpec.native}) — 23 STT · 11 TTS`}
            className="h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-mono-nums font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[var(--accent-ops)]" strokeWidth={1.75} />
            <span>{activeLangSpec.short}</span>
          </button>

          <AnimatePresence>
            {langMenuOpen && (
              <motion.div
                role="menu"
                aria-label="Sarvam 11 Indian languages"
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 bottom-11 z-50 w-[290px] rounded-2xl p-2 bg-[var(--bg-surface-elevated)]/96 backdrop-blur-xl border border-[var(--border-strong)] shadow-[var(--shadow-panel)]"
              >
                <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-[var(--border-hairline)]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Sarvam Multilingual
                  </span>
                  <span className="rounded-full bg-[var(--accent-ops-soft)] px-2 py-0.5 text-[9px] font-mono-nums font-semibold text-[var(--accent-ops)]">
                    23 STT · 11 TTS
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {SARVAM_LANGUAGES.map((item) => {
                    const selected = item.code === lang;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          selectLanguage(item.code);
                          setLangMenuOpen(false);
                          toast.success(`${item.native} (${item.english}) active`);
                        }}
                        className={cn(
                          "flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                          selected
                            ? "bg-[var(--accent-ops-soft)] text-[var(--text-primary)]"
                            : "hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-medium leading-tight truncate">
                            {item.native}
                          </span>
                          <span className="block text-[9px] text-[var(--text-muted)] leading-tight">
                            {item.english}
                          </span>
                        </span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-ops)] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="px-2 pt-2 pb-1 text-[9px] text-[var(--text-muted)] leading-snug">
                  Speak in any Indian language — saaras:v4 auto-detects and replies in your language.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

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

      {/* Multilingual live example prompts synced to selected Indian language */}
      <div className="hidden sm:flex items-center justify-center gap-3 text-[11px] text-[var(--text-muted)] max-w-full overflow-hidden">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance(activeLangSpec.hospitalPrompt)}
          className="hover:text-[var(--text-primary)] transition-colors disabled:opacity-45 cursor-pointer truncate max-w-[230px]"
        >
          “{activeLangSpec.hospitalPrompt}”
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance(activeLangSpec.statusPrompt.replace("SJ-042", activeCase.tagId))}
          className="hover:text-[var(--text-primary)] transition-colors disabled:opacity-45 cursor-pointer truncate max-w-[220px]"
        >
          “{activeLangSpec.statusPrompt.replace("SJ-042", activeCase.tagId)}”
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleUtterance("दो बार उल्टी हुई है, सिर पर चोट थी")}
          className="text-[var(--triage-red)] hover:underline transition-colors disabled:opacity-45 cursor-pointer shrink-0"
        >
          “दो बार उल्टी हुई है”
        </button>
      </div>
    </div>
  );
}
