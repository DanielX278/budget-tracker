import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

interface MobileQrScannerModalProps {
  open: boolean;
  onScanned: (raw: string) => void;
  onClose: () => void;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

/**
 * Full-screen camera QR scanner matching `QrScannerView.swift`.
 * Uses native `BarcodeDetector` when available (Android Chrome) and falls back to `jsQR`
 * (iOS Safari / Firefox) so scanning Desktop's `budgettracker://pair` QR works everywhere.
 */
export function MobileQrScannerModal({ open, onScanned, onClose }: MobileQrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const start = async () => {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is unavailable in this browser. Use "Connect without QR" instead.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const detector =
          typeof window.BarcodeDetector === 'function'
            ? new window.BarcodeDetector({ formats: ['qr_code'] })
            : null;

        const scanFrame = async () => {
          if (cancelled || !videoRef.current || !canvasRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            if (detector) {
              try {
                const hits = await detector.detect(v);
                const val = hits[0]?.rawValue?.trim();
                if (val) {
                  cancelled = true;
                  onScanned(val);
                  return;
                }
              } catch {
                // fall through to jsQR
              }
            }

            const canvas = canvasRef.current;
            const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data?.trim()) {
                cancelled = true;
                onScanned(decoded.data.trim());
                return;
              }
            }
          }
          timerId = window.setTimeout(() => void scanFrame(), 220);
        };

        void scanFrame();
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera permission was denied. Allow camera access in browser settings or connect without QR.'
              : 'Could not open the camera. You can still connect without QR.';
          setError(msg);
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, onScanned]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16181D] text-white flex flex-col justify-between"
      role="dialog"
      aria-modal="true"
      aria-label="Scan pairing QR code"
    >
      <video
        ref={videoRef}
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover"
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-full bg-black/55 backdrop-blur-md px-4 py-2 text-sm font-semibold text-white active:scale-[0.98] transition-transform"
        >
          Cancel
        </button>
      </div>

      {/* Center framing guide */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        {error ? (
          <div className="max-w-xs rounded-3xl bg-[#FFEBEF] text-[#881337] p-5 text-center space-y-3">
            <p className="text-sm font-medium leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-full bg-[#16181D] text-white px-5 py-2.5 text-sm font-semibold"
            >
              Go back
            </button>
          </div>
        ) : (
          <div className="h-64 w-64 rounded-[28px] border-2 border-white/85 shadow-[0_0_0_9999px_rgba(22,24,29,0.52)]" />
        )}
      </div>

      {/* Bottom caption */}
      <div className="relative z-10 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-center">
        <p className="inline-block rounded-2xl bg-black/55 backdrop-blur-md px-4 py-2.5 text-sm font-medium text-white/95">
          Point at the QR code in Settings → Sync on your computer
        </p>
      </div>
    </div>
  );
}
