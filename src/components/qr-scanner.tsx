"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface QrScannerProps {
  onScan: (value: string) => void;
}

export function QrScanner({ onScan }: QrScannerProps) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastValueRef = useRef<{ value: string; ts: number }>({ value: "", ts: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    setError(null);

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
          if (code?.data) {
            const now = Date.now();
            if (code.data !== lastValueRef.current.value || now - lastValueRef.current.ts > 2500) {
              lastValueRef.current = { value: code.data, ts: now };
              onScanRef.current(code.data);
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        rafRef.current = requestAnimationFrame(tick);
      })
      .catch(() => {
        setError("Camera access denied. Use manual input or allow camera permission.");
        setActive(false);
      });

    return () => {
      cancelled = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [active]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          Live Webcam QR Reader (jsQR — offline capable)
        </span>
        <Button
          size="sm"
          variant={active ? "outline" : "default"}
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

      {active && (
        <div className="relative rounded-md overflow-hidden border border-[var(--border-strong)] bg-black max-w-md aspect-[4/3]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />
          <div className="pointer-events-none absolute inset-8 border border-white/60 rounded-sm" />
          <div className="pointer-events-none absolute bottom-2 inset-x-0 text-center text-[11px] font-mono-nums text-white/90">
            Hold printed tag inside frame
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-[var(--triage-red)]">{error}</p>
      )}
    </div>
  );
}
