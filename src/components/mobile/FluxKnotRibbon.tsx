import { useEffect, useRef } from 'react';
import type { AtmosphereTheme } from '@/lib/mobileDriveSync';

const STRAND_PALETTES: Record<AtmosphereTheme, [string, string, string]> = {
  ocean: ['#006BA6', '#0096C7', '#2EC4B6'],
  surplus: ['#1B6B4A', '#2D9B6E', '#52B788'],
  triage: ['#E03E41', '#E87A1E', '#D4A00F'],
  alert: ['#B81424', '#E55322', '#D98A16'],
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

interface FluxKnotRibbonProps {
  atmosphere: AtmosphereTheme;
  className?: string;
}

/**
 * Direct canvas port of `FluxKnotRibbonView` from `ios/Shared/DesignSystem.swift`.
 * Renders a 9-strand harmonic ribbon respecting `prefers-reduced-motion`.
 */
export function FluxKnotRibbon({ atmosphere, className = '' }: FluxKnotRibbonProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastDraw = 0;
    const startMs = performance.now();

    const draw = (nowMs: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w > 0 && h > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const elapsedSec = reduceMotion ? 0 : (nowMs - startMs) / 1000;
        const phase = ((elapsedSec % 11) / 11) * Math.PI * 2;
        const strands = 9;
        const steps = 28;
        const palette = STRAND_PALETTES[atmosphere];

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let i = 0; i < strands; i++) {
          const tStrand = i / Math.max(strands - 1, 1);
          const baseColor = palette[i % palette.length];
          const opacity = 0.16 + Math.sin(tStrand * Math.PI) * 0.24;
          const lineWidth = 1.2 + 0.7 * Math.sin(tStrand * Math.PI);

          const yOffset = h * (0.24 + tStrand * 0.52);
          const amp = h * (0.14 + 0.08 * Math.sin(tStrand * Math.PI));
          const freq = 1.65 + tStrand * 0.45;
          const strandPhase = phase + tStrand * 1.4;

          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const u = s / steps;
            const x = u * w;
            const envelope = Math.sin(u * Math.PI);
            const wave = Math.sin(u * freq * 2 * Math.PI + strandPhase);
            const harmonic = 0.35 * Math.sin(u * 3.1 * Math.PI - strandPhase * 0.7);
            const y = yOffset + (wave + harmonic) * amp * (0.35 + 0.65 * envelope);
            if (s === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = hexToRgba(baseColor, opacity);
          ctx.lineWidth = lineWidth;
          ctx.stroke();
        }
      }

      if (!reduceMotion) {
        rafId = requestAnimationFrame((ts) => {
          if (ts - lastDraw >= 32) {
            lastDraw = ts;
            draw(ts);
          } else {
            rafId = requestAnimationFrame(draw);
          }
        });
      }
    };

    draw(startMs);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [atmosphere]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
