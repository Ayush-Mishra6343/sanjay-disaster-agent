"use client";

import { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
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
  observations: ClinicalObservation[];
  idTraits: IdTrait[];
  showIdTraits?: boolean;
  selectedZone: BodyZoneId | null;
  initialPhotoThumb?: string | null;
  onSelectZone: (zone: BodyZoneId) => void;
  onVisionExtract: (payload: {
    personProfile: Omit<PersonProfile, "source" | "updatedAt"> | null;
    suggestedTriage: Exclude<TriageLevel, null> | null;
    triageReason?: string | null;
    photoThumb?: string | null;
    observations: { bodyZone: BodyZoneId; label: string; severityFlag: "RED_FLAG" | "CAUTION" | "INFO"; notes: string }[];
    idTraits: { category: IdTrait["category"]; bodyZone: BodyZoneId; description: string; color: string; conditionNote?: string }[];
    sourceLabel: string;
  }) => void;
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

export function MediaWorkspace({
  observations,
  idTraits,
  showIdTraits = false,
  selectedZone,
  initialPhotoThumb = null,
  onSelectZone,
  onVisionExtract,
}: MediaWorkspaceProps) {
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
    setAnalyzing(true);
    try {
      const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(dataUrl);
      const safeMime = mimeMatch ? mimeMatch[1].toLowerCase() : "image/jpeg";
      const [res, thumb] = await Promise.all([
        fetch("/api/vision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: dataUrl, mimeType: safeMime, mediaKind: kind }),
        }),
        makeThumbnail(dataUrl),
      ]);
      const data = await res.json();
      if (!data.configured) {
        toast.info(data.note || "Add GEMINI_API_KEY in .env.local for live Vision extraction");
        return;
      }
      if (res.ok && (data.personProfile || data.observations?.length || data.idTraits?.length)) {
        onVisionExtract({
          personProfile: data.personProfile ?? null,
          suggestedTriage: data.suggestedTriage ?? null,
          triageReason: data.triageReason ?? null,
          photoThumb: thumb,
          observations: data.observations ?? [],
          idTraits: data.idTraits ?? [],
          sourceLabel: `Gemini Vision (${kind})`,
        });
        toast.success(
          data.personProfile
            ? `Auto-tagged person & logged ${data.observations?.length ?? 0} injury finding(s)`
            : `Auto-logged ${data.observations?.length ?? 0} injury finding(s) & ${data.idTraits?.length ?? 0} ID clue(s)`
        );
      } else {
        toast.info("No injuries or traits detected — tap the Body Map to add manually.");
      }
    } catch {
      toast.error("Vision endpoint unreachable — pin manually on the Body Map");
    } finally {
      setAnalyzing(false);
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

  const handlePhotoPin = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activePhoto) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const label = selectedZone ? `${selectedZone}` : `Pin ${pins.length + 1}`;
    setPins((prev) => [...prev, { id: `pin-${Date.now()}`, x, y, label }]);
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
          {(
            [
              { id: "photo", label: "Photo", icon: ImagePlus },
              { id: "video", label: "Video", icon: Video },
              { id: "camera", label: "Camera", icon: Camera },
              { id: "bodymap", label: "Body", icon: User },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(id)}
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
                <Icon className="h-3.5 w-3.5" />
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
      <div className="flex-1 flex flex-col min-h-[380px]">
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
                  onClick={handlePhotoPin}
                  className="relative flex-1 min-h-[300px] rounded-xl overflow-hidden bg-black/5 flex items-center justify-center cursor-crosshair border border-[var(--border-hairline)]"
                  title="Click anywhere on photo to drop a marker"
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
                  {analyzing && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/35 backdrop-blur-[2px]">
                      <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent animate-pulse mb-3" />
                      <div className="inline-flex items-center gap-2 rounded-full bg-zinc-950/85 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white shadow-xl">
                        <Sparkles className="h-3.5 w-3.5 text-sky-400 animate-pulse" />
                        Auto-identifying person &amp; injuries…
                      </div>
                    </div>
                  )}
                  {pins.map((p, i) => (
                    <div
                      key={p.id}
                      style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-[#dc2626] text-white text-[11px] font-bold shadow-md ring-2 ring-white"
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
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="flex-1 min-h-[320px] rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/40 hover:bg-[var(--bg-subtle)] transition-colors flex flex-col items-center justify-center gap-2.5 px-6 text-center cursor-pointer"
              >
                <div className="h-10 w-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center">
                  <ImagePlus className="h-4 w-4 text-[var(--text-primary)]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Attach rescue photo
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                    Upload a full-person shot or wound/tattoo close-up. Click directly on the image to pin findings, or analyze with Gemini Vision.
                  </p>
                </div>
              </button>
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
