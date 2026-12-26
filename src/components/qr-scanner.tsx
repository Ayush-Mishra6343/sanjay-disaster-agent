"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, CheckCircle2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

interface QrScannerProps {
  onScan: (value: string) => void;
}

interface NativeBarcodeResult {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<NativeBarcodeResult[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function getBarcodeDetector(): NativeBarcodeDetector | null {
  try {
    const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (typeof ctor !== "function") return null;
    return new ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

/** Decode a QR code from a canvas using full frame, center crop, and attemptBoth inversion. */
function decodeWithJsQr(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): string | null {
  const w = canvas.width;
  const h = canvas.height;
  if (w === 0 || h === 0) return null;

  // 1. Full frame (handles any angle / position, including inverted screen glare)
  const full = ctx.getImageData(0, 0, w, h);
  const hit = jsQR(full.data, full.width, full.height, { inversionAttempts: "attemptBoth" });
  if (hit?.data) return hit.data;

  // 2. Center 65% crop (helps small wristbands/phone screens inside the guide frame)
  const cw = Math.floor(w * 0.65);
  const ch = Math.floor(h * 0.65);
  const cx = Math.floor((w - cw) / 2);
  const cy = Math.floor((h - ch) / 2);
  if (cw > 64 && ch > 64) {
    const crop = ctx.getImageData(cx, cy, cw, ch);
    const cropHit = jsQR(crop.data, crop.width, crop.height, {
      inversionAttempts: "attemptBoth",
    });
    if (cropHit?.data) return cropHit.data;
  }

  return null;
}

export function QrScanner({ onScan }: QrScannerProps) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const lastValueRef = useRef<{ value: string; ts: number }>({ value: "", ts: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const emitScan = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    const now = Date.now();
    if (cleaned === lastValueRef.current.value && now - lastValueRef.current.ts < 2500) {
      return;
    }
    lastValueRef.current = { value: cleaned, ts: now };
    setLastScanned(cleaned);
    onScanRef.current(cleaned);
  };

  useEffect(() => {
    if (!active) {
      setStatus(null);
      return;
    }

    let cancelled = false;
    setError(null);
    setLastScanned(null);
    setStatus("Starting camera…");

    const detector = getBarcodeDetector();

    const scanOnce = async () => {
      if (cancelled || busyRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      busyRef.current = true;
      try {
        // Prefer hardware-accelerated BarcodeDetector on Chrome/Edge/Android (handles glare & angles)
        if (detector) {
          try {
            const found = await detector.detect(video);
            const val = found.find((b) => b.rawValue)?.rawValue;
            if (val) {
              emitScan(val);
              return;
            }
          } catch {
            // Fall through cleanly to jsQR
          }
        }

        // Downscale giant 4K webcams to <= 960px wide so jsQR stays snappy & sharp
        const scale = Math.min(1, 960 / video.videoWidth);
        const tw = Math.max(1, Math.round(video.videoWidth * scale));
        const th = Math.max(1, Math.round(video.videoHeight * scale));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, tw, th);
        const decoded = decodeWithJsQr(canvas, ctx);
        if (decoded) {
          emitScan(decoded);
        }
      } finally {
        busyRef.current = false;
      }
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera unavailable in this browser. Use Upload QR Image or manual entry.");
        setActive(false);
        return;
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback for laptop webcams that reject facingMode/resolution constraints
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
        const track = stream.getVideoTracks()[0];
        const settings = track?.getSettings?.();
        const resLabel =
          settings?.width && settings?.height ? `${settings.width}×${settings.height}` : "live";
        setStatus(
          `Scanning (${resLabel}${detector ? " · BarcodeDetector + jsQR" : " · jsQR"})`
        );
      }

      timerRef.current = window.setInterval(() => {
        void scanOnce();
      }, 180);
    };

    void startCamera().catch(() => {
      if (!cancelled) {
        setError("Camera access denied. Allow camera permission, upload a QR photo, or type the tag ID.");
        setActive(false);
      }
    });

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      busyRef.current = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [active]);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setLastScanned(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not load image"));
        img.src = url;
      });
      const detector = getBarcodeDetector();
      if (detector) {
        try {
          const found = await detector.detect(img);
          const val = found.find((b) => b.rawValue)?.rawValue;
          if (val) {
            emitScan(val);
            return;
          }
        } catch {
          // fall through to jsQR
        }
      }
      const scale = Math.min(1, 1280 / Math.max(1, img.naturalWidth));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setError("Could not decode image in this browser.");
        return;
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const decoded = decodeWithJsQr(canvas, ctx);
      if (decoded) {
        emitScan(decoded);
      } else {
        setError("No readable QR found in that image. Ensure bright lighting and the white border is visible.");
      }
    } catch {
      setError("Could not read that image file. Try a clear JPG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          Live Webcam QR Reader (offline capable)
        </span>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleImageUpload(e.target.files?.[0])}
          />
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload QR Image
          </Button>
          <Button
            size="sm"
            variant={active ? "outline" : "default"}
            type="button"
            onClick={() => setActive((a) => !a)}
          >
            {active ? (
              <>
                <CameraOff className="h-3.5 w-3.5" />
                Stop Camera
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                Start Live QR Scan
              </>
            )}
          </Button>
        </div>
      </div>

      {active && (
        <div className="space-y-1.5">
          <div className="relative rounded-md overflow-hidden border border-[var(--border-strong)] bg-black max-w-md aspect-[4/3]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />
            <div className="pointer-events-none absolute inset-[16%] border-2 border-white/75 rounded-md shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
            <div className="pointer-events-none absolute bottom-2 inset-x-0 text-center text-[11px] font-mono-nums text-white/95 drop-shadow">
              Hold QR steady at arm&apos;s length — include white border
            </div>
          </div>
          {status && (
            <p className="text-[11px] font-mono-nums text-[var(--text-muted)]">{status}</p>
          )}
        </div>
      )}

      {lastScanned && (
        <p className="inline-flex items-center gap-1.5 text-[11px] font-mono-nums text-[var(--triage-green)]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Decoded: {lastScanned}
        </p>
      )}

      {error && (
        <p className="text-xs text-[var(--triage-red)]">{error}</p>
      )}
    </div>
  );
}
