"use client";

import { useState, useRef, useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Camera,
  ImagePlus,
  Video,
  Sparkles,
  User,
  Trash2,
  ScanLine,
} from "lucide-react";
import { BodyMap } from "@/components/body-map";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BodyZoneId, ClinicalObservation, IdTrait, PersonProfile, TriageLevel } from "@/lib/sanjay-types";
import { toast } from "sonner";

type MediaMode = "bodymap" | "photo" | "video" | "camera";

interface MediaEvidence {
  id: string;
  dataUrl: string;
  label: string;
  kind: "photo" | "video_frame" | "camera";
  createdAt: string;
}

interface MediaWorkspaceProps {
  activeTagId?: string;
  observations: ClinicalObservation[];
  idTraits: IdTrait[];
  showIdTraits?: boolean;
  selectedZone: BodyZoneId | null;
  initialPhotoThumb?: string | null;
  onSelectZone: (zone: BodyZoneId) => void;
  onVisionExtract: (
    payload: {
      personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
      suggestedTriage: Exclude<TriageLevel, null> | null;
      triageReason?: string | null;
      photoThumb?: string | null;
      observations: { bodyZone: BodyZoneId; label: string; severityFlag: "RED_FLAG" | "CAUTION" | "INFO"; notes: string; box?: [number, number, number, number] }[];
      idTraits: { category: IdTrait["category"]; bodyZone: BodyZoneId; description: string; color: string; conditionNote?: string }[];
      sourceLabel: string;
    },
    targetTagId?: string
  ) => void;
}

interface SampleCardSpec {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeTone: string;
  svg: string;
}

const SAMPLE_CASUALTIES: SampleCardSpec[] = [
  {
    id: "sample-head-shirt",
    title: "Sample 1: Forehead injury + blue checkered shirt",
    subtitle: "Adult male · Dark wavy hair · Surface forehead bleeding",
    badge: "RED demo",
    badgeTone: "bg-[#b91c1c] text-white",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
  <defs>
    <linearGradient id="bg1" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <pattern id="checker" width="32" height="32" patternUnits="userSpaceOnUse">
      <rect width="32" height="32" fill="#1d4ed8"/>
      <rect width="16" height="16" fill="#eff6ff" fill-opacity="0.88"/>
      <rect x="16" y="16" width="16" height="16" fill="#eff6ff" fill-opacity="0.88"/>
      <rect width="32" height="32" fill="none" stroke="#1e3a8a" stroke-width="1" opacity="0.35"/>
    </pattern>
  </defs>
  <rect width="640" height="480" fill="url(#bg1)"/>
  <circle cx="320" cy="200" r="220" fill="#38bdf8" opacity="0.06"/>
  <!-- Blue & white checkered collared shirt shoulders -->
  <path d="M110 480 C125 360, 195 315, 320 315 C445 315, 515 360, 530 480 Z" fill="url(#checker)" stroke="#93c5fd" stroke-width="2"/>
  <!-- Collar -->
  <path d="M250 312 L320 385 L285 405 L228 332 Z" fill="#dbeafe" stroke="#1e3a8a" stroke-width="2"/>
  <path d="M390 312 L320 385 L355 405 L412 332 Z" fill="#dbeafe" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="320" y1="385" x2="320" y2="480" stroke="#1e3a8a" stroke-width="3" opacity="0.6"/>
  <!-- Neck -->
  <rect x="282" y="268" width="76" height="72" rx="22" fill="#d4a373"/>
  <path d="M282 292 Q320 316 358 292 L358 310 Q320 330 282 310 Z" fill="#b07d52" opacity="0.45"/>
  <!-- Ears -->
  <ellipse cx="236" cy="200" rx="16" ry="26" fill="#c99666"/>
  <ellipse cx="404" cy="200" rx="16" ry="26" fill="#c99666"/>
  <!-- Head / Face -->
  <ellipse cx="320" cy="196" rx="84" ry="102" fill="#d9aa7d" stroke="#b07d52" stroke-width="2"/>
  <!-- Short dark wavy hair -->
  <path d="M236 182 C230 105, 275 76, 324 76 C375 76, 412 108, 405 182 C398 148, 378 130, 355 128 C338 140, 315 122, 294 134 C274 128, 250 148, 236 182 Z" fill="#18181b"/>
  <path d="M262 110 Q288 88 315 104 Q342 84 374 108" fill="none" stroke="#3f3f46" stroke-width="4" stroke-linecap="round"/>
  <!-- Closed/drowsy eyes & brows -->
  <path d="M270 184 Q288 176 306 184" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
  <path d="M334 184 Q352 176 370 184" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
  <path d="M276 204 Q290 212 304 204" fill="none" stroke="#451a03" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M336 204 Q350 212 364 204" fill="none" stroke="#451a03" stroke-width="3.5" stroke-linecap="round"/>
  <!-- Nose & mouth -->
  <path d="M320 202 L314 234 Q320 240 326 234" fill="none" stroke="#a16c40" stroke-width="3" stroke-linecap="round"/>
  <path d="M298 260 Q320 256 342 260" fill="none" stroke="#7c2d12" stroke-width="4" stroke-linecap="round"/>
  <!-- Forehead laceration & bleeding illustration -->
  <path d="M330 138 Q356 132 376 146" fill="none" stroke="#7f1d1d" stroke-width="7" stroke-linecap="round"/>
  <path d="M335 138 Q356 134 372 145" fill="none" stroke="#dc2626" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M352 143 Q354 166 349 180" fill="none" stroke="#b91c1c" stroke-width="4" stroke-linecap="round"/>
  <circle cx="348" cy="184" r="3.5" fill="#b91c1c"/>
  <path d="M366 146 Q370 158 368 168" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round"/>
  <!-- Subtle medical callout ring -->
  <circle cx="355" cy="150" r="34" fill="none" stroke="#fca5a5" stroke-width="2" stroke-dasharray="6 4"/>
  <!-- Clinical caption bar -->
  <rect x="24" y="20" width="236" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="38" y="42" fill="#f8fafc" font-family="Arial, sans-serif" font-size="14" font-weight="bold">ILLUSTRATION · CASE SAMPLE 1</text>
  <rect x="24" y="426" width="592" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="40" y="448" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="13">Adult male · Blue &amp; white checkered shirt · Dark wavy hair · Forehead laceration</text>
</svg>`,
  },
  {
    id: "sample-tattoo-watch",
    title: "Sample 2: Forearm bird tattoo + black watch",
    subtitle: "Left forearm ID clues · Black ink flying bird · Matte analog watch",
    badge: "ID Vault",
    badgeTone: "bg-[#0369a1] text-white",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#172033"/>
      <stop offset="100%" stop-color="#0b1120"/>
    </linearGradient>
    <linearGradient id="skin2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ddb084"/>
      <stop offset="60%" stop-color="#c99568"/>
      <stop offset="100%" stop-color="#b07c52"/>
    </linearGradient>
  </defs>
  <rect width="640" height="480" fill="url(#bg2)"/>
  <!-- Rolled sleeve on left -->
  <path d="M0 165 L110 175 L102 315 L0 325 Z" fill="#334155" stroke="#64748b" stroke-width="2"/>
  <path d="M98 172 L126 176 L118 318 L92 316 Z" fill="#475569"/>
  <!-- Left forearm & wrist -->
  <path d="M114 185 C230 182, 360 198, 465 206 L465 292 C360 302, 230 315, 110 310 Z" fill="url(#skin2)" stroke="#9a6b42" stroke-width="2"/>
  <!-- Hand -->
  <path d="M465 206 C500 198, 535 190, 560 196 C575 200, 582 214, 570 226 L592 232 C606 238, 604 256, 588 260 L584 268 C596 276, 588 292, 570 292 L552 296 C530 306, 492 302, 465 292 Z" fill="url(#skin2)" stroke="#9a6b42" stroke-width="2"/>
  <!-- Flying bird tattoo (black ink) -->
  <g transform="translate(215, 204) scale(1.05)" fill="none" stroke="#18181b" stroke-linecap="round" stroke-linejoin="round">
    <path d="M48 48 C28 18, 6 12, 0 24 C16 32, 30 44, 42 56" stroke-width="5" fill="#18181b" fill-opacity="0.72"/>
    <path d="M48 48 C68 10, 96 4, 112 18 C90 28, 74 42, 56 58" stroke-width="5" fill="#18181b" fill-opacity="0.72"/>
    <path d="M40 54 Q52 64 74 62 Q58 76 42 68 Z" fill="#18181b"/>
    <path d="M22 68 L36 62 M16 74 L32 66" stroke-width="3"/>
    <!-- Small accompanying birds -->
    <path d="M108 32 Q115 24 122 30 Q129 24 136 30" stroke-width="3"/>
    <path d="M128 16 Q133 10 138 14 Q143 10 148 14" stroke-width="2.5"/>
  </g>
  <!-- Matte black analog wristwatch -->
  <rect x="410" y="190" width="38" height="114" rx="6" fill="#111827" stroke="#374151" stroke-width="2"/>
  <circle cx="429" cy="247" r="34" fill="#09090b" stroke="#52525b" stroke-width="4"/>
  <circle cx="429" cy="247" r="27" fill="#18181b"/>
  <!-- Watch tick marks & hands -->
  <line x1="429" y1="224" x2="429" y2="230" stroke="#e4e4e7" stroke-width="2"/>
  <line x1="429" y1="264" x2="429" y2="270" stroke="#e4e4e7" stroke-width="2"/>
  <line x1="406" y1="247" x2="412" y2="247" stroke="#e4e4e7" stroke-width="2"/>
  <line x1="446" y1="247" x2="452" y2="247" stroke="#e4e4e7" stroke-width="2"/>
  <line x1="429" y1="247" x2="429" y2="230" stroke="#f8fafc" stroke-width="2.5" stroke-linecap="round"/>
  <line x1="429" y1="247" x2="443" y2="253" stroke="#f8fafc" stroke-width="2" stroke-linecap="round"/>
  <circle cx="429" cy="247" r="2.5" fill="#38bdf8"/>
  <!-- Crown -->
  <rect x="463" y="242" width="6" height="10" rx="2" fill="#71717a"/>
  <!-- Callouts -->
  <rect x="195" y="170" width="178" height="132" rx="14" fill="none" stroke="#7dd3fc" stroke-width="2" stroke-dasharray="6 4"/>
  <circle cx="429" cy="247" r="48" fill="none" stroke="#7dd3fc" stroke-width="2" stroke-dasharray="6 4"/>
  <!-- Caption bars -->
  <rect x="24" y="20" width="236" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="38" y="42" fill="#f8fafc" font-family="Arial, sans-serif" font-size="14" font-weight="bold">ILLUSTRATION · CASE SAMPLE 2</text>
  <rect x="24" y="426" width="592" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="40" y="448" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="13">Left forearm · Black ink flying bird tattoo · Matte black analog wristwatch</text>
</svg>`,
  },
  {
    id: "sample-minor-scrape",
    title: "Sample 3: Minor forearm scrape",
    subtitle: "Superficial abrasion · Dirt debris · Walking wounded",
    badge: "GREEN demo",
    badgeTone: "bg-[#047857] text-white",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
  <defs>
    <linearGradient id="bg3" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="skin3" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e3b88f"/>
      <stop offset="55%" stop-color="#cf9d70"/>
      <stop offset="100%" stop-color="#b58255"/>
    </linearGradient>
  </defs>
  <rect width="640" height="480" fill="url(#bg3)"/>
  <!-- White t-shirt sleeve -->
  <path d="M0 155 L118 168 L112 326 L0 336 Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
  <path d="M106 168 L124 170 L118 326 L100 326 Z" fill="#cbd5e1"/>
  <!-- Forearm -->
  <path d="M114 182 C240 184, 380 202, 490 212 L490 288 C380 302, 240 316, 112 310 Z" fill="url(#skin3)" stroke="#9a6b42" stroke-width="2"/>
  <!-- Hand -->
  <path d="M490 212 C522 204, 558 202, 578 214 C590 222, 594 240, 588 256 C582 276, 560 292, 530 292 L490 288 Z" fill="url(#skin3)" stroke="#9a6b42" stroke-width="2"/>
  <!-- Superficial abrasion / scrape -->
  <ellipse cx="304" cy="248" rx="68" ry="26" fill="#be123c" fill-opacity="0.22"/>
  <path d="M250 242 Q285 232 342 240" fill="none" stroke="#b91c1c" stroke-width="4" stroke-linecap="round" opacity="0.65"/>
  <path d="M258 250 Q300 244 352 252" fill="none" stroke="#dc2626" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
  <path d="M270 259 Q304 256 340 260" fill="none" stroke="#9f1239" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/>
  <!-- Minor dust / debris specks -->
  <circle cx="278" cy="246" r="2" fill="#44403c"/>
  <circle cx="312" cy="254" r="2.2" fill="#44403c"/>
  <circle cx="328" cy="241" r="1.8" fill="#57534e"/>
  <circle cx="294" cy="260" r="1.7" fill="#57534e"/>
  <!-- Mild bandage strip hint nearby -->
  <circle cx="304" cy="248" r="56" fill="none" stroke="#6ee7b7" stroke-width="2" stroke-dasharray="6 4"/>
  <!-- Caption bars -->
  <rect x="24" y="20" width="236" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="38" y="42" fill="#f8fafc" font-family="Arial, sans-serif" font-size="14" font-weight="bold">ILLUSTRATION · CASE SAMPLE 3</text>
  <rect x="24" y="426" width="592" height="34" rx="8" fill="#0f172a" fill-opacity="0.82" stroke="#334155"/>
  <text x="40" y="448" fill="#e2e8f0" font-family="Arial, sans-serif" font-size="13">White sleeve · Minor superficial forearm scrape with light dust debris</text>
</svg>`,
  },
];

function svgToPreviewUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function rasterizeSvgToJpeg(svg: string, width = 640, height = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas unavailable"));
        return;
      }
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => reject(new Error("Failed to render sample illustration"));
    img.src = svgToPreviewUrl(svg);
  });
}

function makeThumbnail(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const w = Math.min(280, img.width || 280);
      const h = Math.max(1, Math.round((img.height || 280) * (w / (img.width || 280))));
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL("image/jpeg", 0.65));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

const MODE_TABS: { id: MediaMode; label: string; icon: typeof ImagePlus }[] = [
  { id: "photo", label: "Photo", icon: ImagePlus },
  { id: "video", label: "Video", icon: Video },
  { id: "camera", label: "Camera", icon: Camera },
  { id: "bodymap", label: "Body", icon: User },
];

export function MediaWorkspace({
  activeTagId,
  observations,
  idTraits,
  showIdTraits = false,
  selectedZone,
  initialPhotoThumb = null,
  onSelectZone,
  onVisionExtract,
}: MediaWorkspaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const mountedRef = useRef(false);
  const analysisRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisRef.current?.abort();
    };
  }, []);
  const [mode, setMode] = useState<MediaMode>("photo");
  const [evidence, setEvidence] = useState<MediaEvidence[]>([]);
  const [activePhoto, setActivePhoto] = useState<string | null>(initialPhotoThumb);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [pins, setPins] = useState<{ id: string; x: number; y: number; label: string }[]>([]);

  useEffect(() => {
    setActivePhoto(initialPhotoThumb ?? null);
    setPins([]);
  }, [initialPhotoThumb]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const uploadVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // Live rear camera lifecycle
  useEffect(() => {
    if (mode !== "camera") {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraReady(false);
      return;
    }

    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setCameraReady(true);
      })
      .catch(() => {
        setCameraReady(false);
        toast.warning("Camera blocked — upload a Photo or Video instead");
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [mode]);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl);
    };
  }, [activeVideoUrl]);

  const runVision = async (dataUrl: string, kind: "photo" | "video_frame" | "camera") => {
    if (!mountedRef.current) return;
    analysisRef.current?.abort();
    const request = new AbortController();
    analysisRef.current = request;
    setAnalyzing(true);
    try {
      const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(dataUrl);
      const safeMime = mimeMatch ? mimeMatch[1].toLowerCase() : "image/jpeg";
      const [res, thumb] = await Promise.all([
        fetch("/api/vision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: request.signal,
          body: JSON.stringify({ imageBase64: dataUrl, mimeType: safeMime, mediaKind: kind }),
        }),
        makeThumbnail(dataUrl),
      ]);
      const data = await res.json().catch(() => ({}));
      if (request.signal.aborted) return;
      if (!res.ok) {
        toast.error(
          res.status === 429
            ? "Gemini Vision quota busy (HTTP 429) — please retry in a few seconds."
            : data?.error
            ? `${data.error} (HTTP ${res.status})`
            : `Vision analysis failed (HTTP ${res.status})`
        );
        return;
      }
      if (data.configured === false) {
        toast.info(data.note || "Add GEMINI_API_KEY in .env.local for live Vision extraction");
        return;
      }
      if (res.ok && (data.personProfile || data.observations?.length || data.idTraits?.length)) {
        onVisionExtract(
          {
            personProfile: data.personProfile ?? null,
            suggestedTriage: data.suggestedTriage ?? null,
            triageReason: data.triageReason ?? null,
            photoThumb: thumb,
            observations: data.observations ?? [],
            idTraits: data.idTraits ?? [],
            sourceLabel: `Gemini Vision (${kind})`,
          },
          activeTagId
        );
        toast.success(
          data.personProfile
            ? `Auto-tagged person & logged ${data.observations?.length ?? 0} injury finding(s)`
            : `Auto-logged ${data.observations?.length ?? 0} injury finding(s) & ${data.idTraits?.length ?? 0} ID clue(s)`
        );
      } else {
        toast.info("No injuries or traits detected — tap the Body Map to add manually.");
      }
    } catch {
      if (!request.signal.aborted) {
        toast.error("Vision endpoint unreachable — pin manually on the Body Map");
      }
    } finally {
      if (analysisRef.current === request && !request.signal.aborted) {
        analysisRef.current = null;
        setAnalyzing(false);
      }
    }
  };

  const handlePhotoFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (!mountedRef.current) return;
      const dataUrl = String(reader.result);
      setActivePhoto(dataUrl);
      setPins([]);
      setMode("photo");
      setEvidence((prev) => [
        {
          id: `ev-${Date.now()}`,
          dataUrl,
          label: file.name.slice(0, 18),
          kind: "photo",
          createdAt: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }),
        },
        ...prev,
      ]);
      // Zero-click disaster intake: automatically analyze immediately after photo capture/upload
      void runVision(dataUrl, "photo");
    };
    reader.readAsDataURL(file);
  };

  const handleSampleSelect = async (sample: SampleCardSpec) => {
    try {
      const jpegDataUrl = await rasterizeSvgToJpeg(sample.svg);
      if (!mountedRef.current) return;
      setActivePhoto(jpegDataUrl);
      setPins([]);
      setMode("photo");
      setEvidence((prev) => [
        {
          id: `ev-${Date.now()}`,
          dataUrl: jpegDataUrl,
          label: sample.title.slice(0, 18),
          kind: "photo",
          createdAt: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }),
        },
        ...prev,
      ]);
      void runVision(jpegDataUrl, "photo");
    } catch {
      if (mountedRef.current) {
        toast.error("Could not load sample illustration — upload a photo instead");
      }
    }
  };

  const handleVideoFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      toast.error("Please select a video file");
      return;
    }
    if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl);
    const url = URL.createObjectURL(file);
    setActiveVideoUrl(url);
    setMode("video");
    toast.success("Video loaded — scrub to the clearest frame and click Grab Frame");
  };

  const grabFrameFromVideo = (el: HTMLVideoElement | null, kind: "video_frame" | "camera") => {
    if (!el || el.videoWidth === 0) {
      toast.warning("Wait for video frame to load first");
      return;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1024 / el.videoWidth);
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setActivePhoto(dataUrl);
    setEvidence((prev) => [
      {
        id: `ev-${Date.now()}`,
        dataUrl,
        label: kind === "camera" ? "Camera capture" : `Frame ${Math.round(el.currentTime)}s`,
        kind,
        createdAt: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }),
      },
      ...prev,
    ]);
    setMode("photo");
    void runVision(dataUrl, kind);
  };

  const dropPinAt = (x: number, y: number) => {
    const label = selectedZone ? `${selectedZone}` : `Pin ${pins.length + 1}`;
    setPins((prev) => [...prev, { id: `pin-${Date.now()}`, x, y, label }]);
  };

  const handlePhotoPin = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activePhoto) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    dropPinAt(x, y);
  };

  const handlePhotoPinKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!activePhoto) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      // Place keyboard-added pins cleanly in view without overlapping
      const offset = (pins.length % 5) * 8;
      dropPinAt(50 + (offset - 16), 44 + (offset % 16));
      toast.info(`Marker pinned${selectedZone ? ` (${selectedZone})` : ""}`);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = MODE_TABS[(idx + 1) % MODE_TABS.length].id;
      setMode(next);
      document.getElementById(`media-tab-${next}`)?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = MODE_TABS[(idx - 1 + MODE_TABS.length) % MODE_TABS.length].id;
      setMode(prev);
      document.getElementById(`media-tab-${prev}`)?.focus();
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Hidden file pickers */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handlePhotoFile(e.target.files?.[0])}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleVideoFile(e.target.files?.[0])}
      />

      {/* Sharp operational segmented bar with spring layoutId highlight */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border-hairline)]">
        <div
          className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs font-medium overflow-x-auto isolate"
          role="tablist"
          aria-label="Visual capture mode"
        >
          {MODE_TABS.map(({ id, label, icon: Icon }, idx) => {
            const active = mode === id;
            return (
              <button
                key={id}
                id={`media-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`media-panel-${id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setMode(id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  "relative inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 whitespace-nowrap transition-colors cursor-pointer",
                  active
                    ? "text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="media-mode-pill"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    className="absolute inset-0 rounded-[6px] bg-[var(--bg-surface-elevated)] shadow-sm -z-10"
                  />
                )}
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="inline-flex shrink-0 text-[11px] sm:text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer whitespace-nowrap"
        >
          <span className="sm:hidden">+ Img</span>
          <span className="hidden sm:inline">+ Upload</span>
        </button>
      </div>

      {/* Main Canvas — instant switch guarantees BodyMap never stalls behind exiting Camera stream */}
      <div
        id={`media-panel-${mode}`}
        role="tabpanel"
        aria-labelledby={`media-tab-${mode}`}
        className="flex-1 flex flex-col min-h-[380px]"
      >
        <motion.div
          key={mode}
          initial={{ opacity: 0.25 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
          className="flex-1 flex flex-col"
        >
          {mode === "bodymap" && (
            <BodyMap
              observations={observations}
              idTraits={idTraits}
              showIdTraits={showIdTraits}
              selectedZone={selectedZone}
              onSelectZone={onSelectZone}
            />
          )}

          {mode === "photo" && (
            <div className="flex-1 flex flex-col p-4 gap-3">
              {activePhoto ? (
                <>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={
                      selectedZone
                        ? `Rescue photo canvas. Click or press Enter to drop a marker for ${selectedZone}.`
                        : "Rescue photo canvas. Click or press Enter to drop a marker."
                    }
                    onClick={handlePhotoPin}
                    onKeyDown={handlePhotoPinKeyDown}
                    className="relative flex-1 min-h-[300px] rounded-xl overflow-hidden bg-black/5 flex items-center justify-center cursor-crosshair border border-[var(--border-hairline)] focus-visible:outline-2 focus-visible:outline-[var(--accent-ops-fill)] focus-visible:outline-offset-2"
                    title="Click or press Enter to drop a marker on the photo"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activePhoto}
                      alt="Uploaded rescue photo"
                      className={cn(
                        "max-h-[400px] w-full object-contain select-none transition-opacity duration-200",
                        analyzing && "opacity-70"
                      )}
                    />
                    {/* Real Gemini Vision bounding boxes (persist via clinicalObservations, clickable to zoom BodyMap!) */}
                    {!analyzing &&
                      observations
                        .filter((o) => Array.isArray(o.box) && o.box.length === 4)
                        .map((o) => {
                          const [ymin, xmin, ymax, xmax] = o.box!;
                          const top = Math.max(0, Math.min(98, ymin / 10));
                          const left = Math.max(0, Math.min(98, xmin / 10));
                          const height = Math.max(4, Math.min(100 - top, (ymax - ymin) / 10));
                          const width = Math.max(4, Math.min(100 - left, (xmax - xmin) / 10));
                          const color =
                            o.severityFlag === "RED_FLAG"
                              ? "border-[#ef4444] bg-[#ef4444]/15"
                              : o.severityFlag === "CAUTION"
                              ? "border-[#f59e0b] bg-[#f59e0b]/15"
                              : "border-sky-400 bg-sky-400/15";
                          return (
                            <button
                              key={`box-${o.id}`}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectZone(o.bodyZone);
                                setMode("bodymap");
                              }}
                              style={{ top: `${top}%`, left: `${left}%`, width: `${width}%`, height: `${height}%` }}
                              className={cn(
                                "absolute rounded-md border-2 transition-colors hover:bg-white/10 cursor-pointer",
                                color
                              )}
                              title={`${o.label} — click to inspect on BodyMap`}
                              aria-label={`Inspect ${o.label} on body map`}
                            >
                              <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-zinc-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
                                {o.label.slice(0, 26)}
                              </span>
                            </button>
                          );
                        })}
                    {analyzing && (
                      <div
                        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/35 backdrop-blur-[2px]"
                        role="status"
                        aria-live="polite"
                      >
                        <motion.div
                          initial={prefersReducedMotion ? { top: "48%" } : { top: "10%" }}
                          animate={prefersReducedMotion ? { top: "48%" } : { top: ["10%", "88%", "10%"] }}
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
                          }
                          className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent"
                        />
                        <div className="relative z-10 inline-flex items-center gap-2 rounded-full bg-zinc-950/88 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white shadow-xl">
                          <Sparkles className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                          Analyzing image for person ID &amp; injuries…
                        </div>
                      </div>
                    )}
                    {pins.map((p, i) => (
                      <div
                        key={p.id}
                        style={{ left: `${p.x}%`, top: `${p.y}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-[#b91c1c] text-white text-[11px] font-bold shadow-md ring-2 ring-white"
                        aria-label={`Marker ${i + 1}: ${p.label}`}
                        title={p.label}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        Replace Photo
                      </Button>
                      {pins.length > 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="rounded-full"
                          onClick={() => setPins([])}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear pins
                        </Button>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ops"
                      disabled={analyzing}
                      className="rounded-full"
                      onClick={() => void runVision(activePhoto, "photo")}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {analyzing ? "Analyzing…" : "Analyze with Vision"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="flex-1 min-h-[190px] rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/40 hover:bg-[var(--bg-subtle)] transition-colors flex flex-col items-center justify-center gap-2 px-6 py-5 text-center cursor-pointer"
                  >
                    <div className="h-10 w-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center">
                      <ImagePlus className="h-4 w-4 text-[var(--text-primary)]" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Attach rescue photo
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                        Upload a full-person shot or wound/tattoo close-up, or try a built-in illustration below.
                      </p>
                    </div>
                  </button>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)] px-0.5">
                      <span>1-click Vision demo illustrations</span>
                      <span>DRISHTI · live analysis</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {SAMPLE_CASUALTIES.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => void handleSampleSelect(sample)}
                          className="group flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card-inner)] hover:bg-[var(--bg-subtle-hover)] hover:border-[var(--accent-ops-border)] p-2 text-left transition-colors cursor-pointer"
                        >
                          <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[#0f172a]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={svgToPreviewUrl(sample.svg)}
                              alt={sample.title}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {sample.title}
                              </span>
                              <span
                                className={cn(
                                  "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                                  sample.badgeTone
                                )}
                              >
                                {sample.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                              {sample.subtitle}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === "video" && (
            <div className="flex-1 flex flex-col p-4 gap-3">
              {activeVideoUrl ? (
                <>
                  <div className="flex-1 min-h-[300px] rounded-xl overflow-hidden bg-black flex items-center justify-center">
                    <video
                      ref={uploadVideoRef}
                      src={activeVideoUrl}
                      controls
                      playsInline
                      className="max-h-[400px] w-full"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => videoInputRef.current?.click()}
                    >
                      <Video className="h-3.5 w-3.5" />
                      Replace Video
                    </Button>
                    <Button
                      size="sm"
                      variant="ops"
                      disabled={analyzing}
                      className="rounded-full"
                      onClick={() => grabFrameFromVideo(uploadVideoRef.current, "video_frame")}
                    >
                      <ScanLine className="h-3.5 w-3.5" />
                      {analyzing ? "Analyzing…" : "Grab Frame & Analyze"}
                    </Button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="flex-1 min-h-[320px] rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 hover:bg-[var(--bg-subtle)] transition-colors flex flex-col items-center justify-center gap-2.5 px-6 text-center cursor-pointer"
                >
                  <div className="h-12 w-12 rounded-full bg-[var(--bg-surface)] shadow-sm flex items-center justify-center">
                    <Video className="h-5 w-5 text-[var(--accent-ops)]" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Add a rescue video clip
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Scrub to the clearest frame of a wound or tattoo and grab it straight into the case record.
                    </p>
                  </div>
                </button>
              )}
            </div>
          )}

          {mode === "camera" && (
            <div className="flex-1 flex flex-col p-4 gap-3">
              <div className="relative flex-1 min-h-[320px] rounded-xl overflow-hidden bg-[#0e1014] flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                {!cameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6 text-white/80">
                    <Camera className="h-8 w-8 opacity-70" />
                    <p className="text-xs">
                      Allow camera access to capture live, or pick a photo/video instead.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full bg-white text-black border-0 hover:bg-white/90"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        Upload Photo
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full bg-white/15 text-white border-white/30 hover:bg-white/25"
                        onClick={() => videoInputRef.current?.click()}
                      >
                        Upload Video
                      </Button>
                    </div>
                  </div>
                )}
                {cameraReady && (
                  <button
                    type="button"
                    onClick={() => grabFrameFromVideo(videoRef.current, "camera")}
                    aria-label="Capture photo frame"
                    className="absolute bottom-4 left-1/2 -translate-x-1/2 h-14 w-14 rounded-full bg-white ring-4 ring-white/40 hover:scale-95 transition-transform cursor-pointer"
                  />
                )}
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Evidence Thumbnail Strip */}
      {evidence.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto px-4 py-2.5 border-t border-[var(--border-hairline)]">
          {evidence.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => {
                setActivePhoto(ev.dataUrl);
                setMode("photo");
              }}
              className="group relative shrink-0 h-14 w-14 rounded-lg overflow-hidden border border-[var(--border-hairline)] hover:border-[var(--accent-ops)] cursor-pointer"
              title={`${ev.label} · ${ev.createdAt}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ev.dataUrl} alt={ev.label} className="h-full w-full object-cover" />
              <span className="absolute bottom-0 inset-x-0 bg-black/65 text-[9px] text-white font-medium text-center truncate px-0.5">
                {ev.kind === "video_frame" ? "Frame" : ev.kind === "camera" ? "Cam" : "Photo"}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
