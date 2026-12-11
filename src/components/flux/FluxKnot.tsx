import React, { useEffect, useRef } from 'react';
import { PaletteState, type FluxPaletteId } from '@/lib/oklab';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import {
  ChordBloomField,
  DEFAULT_MORPH_DURATION,
  drawAmbientPorcelainWash,
  ENERGY_PRESETS,
  FluxLine,
  OnsetPulseField,
  SAMPLES_PER_LINE,
  STAGE_SIZE,
  pointsToCatmullRomPath,
  reconcileLinesToSlots,
  resolveShapeElements,
  type FluxEnergy,
  type FluxPhysicsParams,
  type PointerField,
} from './fluxPhysics';
import type { FluxShapeDef } from './fluxShapes';

export interface FluxKnotProps {
  shape?: FluxShapeDef | null;
  palette?: FluxPaletteId;
  energy?: FluxEnergy;
  /** Fallback chaos line count when no `shape` is provided (defaults to 4) */
  lineCount?: number;
  className?: string;
  ariaLabel?: string;
  interactive?: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const BASE_STRAND_OPACITY = 0.93;
const LOOSEN_INTERVAL_SEC = 12.5;
const LOOSEN_DURATION_SEC = 2.8;
const LOOSEN_PEAK = 0.48;

interface FluxEngineState {
  lines: FluxLine[];
  nextLineId: { current: number };
  palette: PaletteState;
  chordBloom: ChordBloomField;
  onsetPulse: OnsetPulseField;
  impulse: number;
  time: number;
  lastTime: number;
  params: FluxPhysicsParams;
  targetParams: FluxPhysicsParams;
  pointer: PointerField;
  freeFlow: boolean;
  /** Periodic subtle loosening state while resting on an illustration */
  settledSeconds: number;
  loosenTimer: number;
  isLoosening: boolean;
  paths: SVGPathElement[];
  lastD: string[];
  lastStroke: string[];
  lastWidth: string;
  lastOpacity: string[];
  lastShapeKey: string | null;
  lastHoverTs: number;
  hasMountedShape: boolean;
  mountMorphTimer: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function shapeKeyOf(shape?: FluxShapeDef | null): string {
  if (!shape || !shape.strokes.length) return '__chaos__';
  return `${shape.id}|${shape.strokes.length}|${shape.strokes[0].slice(0, 28)}`;
}

function createEngineState(
  initialPalette: FluxPaletteId,
  initialEnergy: FluxEnergy,
  initialLineCount: number,
): FluxEngineState {
  const count = clamp(Math.round(initialLineCount), 1, 20);
  const nextLineId = { current: 0 };
  const lines: FluxLine[] = [];
  for (let i = 0; i < count; i++) {
    const id = nextLineId.current++;
    lines.push(new FluxLine(SAMPLES_PER_LINE, id, id));
  }
  const preset = ENERGY_PRESETS[initialEnergy];
  return {
    lines,
    nextLineId,
    palette: new PaletteState(initialPalette),
    chordBloom: new ChordBloomField(),
    onsetPulse: new OnsetPulseField(),
    impulse: 0,
    time: 0,
    lastTime: 0,
    params: { ...preset },
    targetParams: { ...preset },
    pointer: { x: STAGE_SIZE / 2, y: STAGE_SIZE / 2, active: false },
    freeFlow: false,
    settledSeconds: 0,
    loosenTimer: -1,
    isLoosening: false,
    paths: [],
    lastD: [],
    lastStroke: [],
    lastWidth: '',
    lastOpacity: [],
    lastShapeKey: null,
    lastHoverTs: 0,
    hasMountedShape: false,
    mountMorphTimer: null,
  };
}

function ensureSvgPool(
  group: SVGGElement,
  engine: FluxEngineState,
  count: number,
): void {
  while (engine.paths.length < count) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    group.appendChild(path);
    engine.paths.push(path);
    engine.lastD.push('');
    engine.lastStroke.push('');
    engine.lastOpacity.push('');
    // Force width sync on newly created path element
    engine.lastWidth = '';
  }

  for (let i = 0; i < engine.paths.length; i++) {
    const display = i < count ? '' : 'none';
    if (engine.paths[i].style.display !== display) {
      engine.paths[i].style.display = display;
    }
  }
}

/**
 * Renders every active/transitioning strand with a single bold, uniform stroke weight
 * (~4.0–4.6 CSS px) so 3–5 continuous lines carry lush calligraphic presence.
 */
function renderSvgStrands(
  group: SVGGElement,
  container: HTMLDivElement,
  engine: FluxEngineState,
): void {
  const count = engine.lines.length;
  ensureSvgPool(group, engine, count);

  const rect = container.getBoundingClientRect();
  const minDim = Math.min(rect.width || 320, rect.height || 320);
  const stageScale = Math.max(0.14, minDim / STAGE_SIZE);

  // Bolder uniform calligraphic ribbons (~4.0px on compact stages up to ~4.6px on hero stages)
  const baseCssPx = clamp(3.75 + (minDim / 360) * 0.85, 4.0, 4.65);
  const impulseSwell = 1 + Math.min(0.15, engine.impulse * 0.085);
  const vbWidth = clamp((baseCssPx * impulseSwell) / stageScale, 12.0, 28.0);
  const widthStr = vbWidth.toFixed(1);

  const widthChanged = widthStr !== engine.lastWidth;
  if (widthChanged) engine.lastWidth = widthStr;

  for (let i = 0; i < count; i++) {
    const line = engine.lines[i];
    const path = engine.paths[i];

    const effectiveOpacity = BASE_STRAND_OPACITY * line.opacityScale;
    if (effectiveOpacity <= 0.005) {
      if (path.style.display !== 'none') path.style.display = 'none';
      continue;
    } else if (path.style.display === 'none') {
      path.style.display = '';
    }

    const d = pointsToCatmullRomPath(line.points);
    if (d !== engine.lastD[i]) {
      path.setAttribute('d', d);
      engine.lastD[i] = d;
    }

    const stroke = engine.palette.colorAt(line.colorIndex);
    if (stroke !== engine.lastStroke[i]) {
      path.setAttribute('stroke', stroke);
      engine.lastStroke[i] = stroke;
    }

    if (widthChanged) {
      path.setAttribute('stroke-width', widthStr);
    }

    const opacityStr = effectiveOpacity.toFixed(2);
    if (opacityStr !== engine.lastOpacity[i]) {
      path.setAttribute('stroke-opacity', opacityStr);
      engine.lastOpacity[i] = opacityStr;
    }
  }
}

function renderCanvasUnderlay(
  canvas: HTMLCanvasElement,
  engine: FluxEngineState,
  reducedMotion: boolean,
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const scale = (Math.min(rect.width, rect.height) / STAGE_SIZE) * dpr;
  if (!Number.isFinite(scale) || scale <= 0) return;

  ctx.setTransform(
    scale,
    0,
    0,
    scale,
    (w - STAGE_SIZE * scale) / 2,
    (h - STAGE_SIZE * scale) / 2,
  );

  drawAmbientPorcelainWash(ctx, engine.palette, engine.time, reducedMotion ? 0 : engine.impulse);
  if (!reducedMotion) {
    engine.onsetPulse.draw(ctx, engine.palette);
    engine.chordBloom.draw(ctx, engine.palette, engine.time);
  }
}

function smoothPhysicsParams(
  current: FluxPhysicsParams,
  target: FluxPhysicsParams,
  dtMs: number,
): void {
  const alpha = 1 - Math.exp(-dtMs / 220);
  current.headSpeed += (target.headSpeed - current.headSpeed) * alpha;
  current.turnRate += (target.turnRate - current.turnRate) * alpha;
  current.boundaryRadius += (target.boundaryRadius - current.boundaryRadius) * alpha;
  current.waveAmplitude += (target.waveAmplitude - current.waveAmplitude) * alpha;
  current.waveFrequency += (target.waveFrequency - current.waveFrequency) * alpha;
  current.segmentLength += (target.segmentLength - current.segmentLength) * alpha;
  current.swirlStrength += (target.swirlStrength - current.swirlStrength) * alpha;
  current.breathAmp += (target.breathAmp - current.breathAmp) * alpha;
  current.breathRate += (target.breathRate - current.breathRate) * alpha;
  current.rippleAmp += (target.rippleAmp - current.rippleAmp) * alpha;
  current.contourFlowSpeed += (target.contourFlowSpeed - current.contourFlowSpeed) * alpha;
  current.swayAmp += (target.swayAmp - current.swayAmp) * alpha;
}

function clientToStagePoint(
  clientX: number,
  clientY: number,
  container: HTMLDivElement,
): { x: number; y: number } | null {
  const rect = container.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const scale = Math.min(rect.width, rect.height) / STAGE_SIZE;
  if (scale <= 0) return null;
  const offsetX = (rect.width - STAGE_SIZE * scale) / 2;
  const offsetY = (rect.height - STAGE_SIZE * scale) / 2;
  return {
    x: (clientX - rect.left - offsetX) / scale,
    y: (clientY - rect.top - offsetY) / scale,
  };
}

export function FluxKnot({
  shape = null,
  palette,
  energy = 'calm',
  lineCount = 4,
  className,
  ariaLabel,
  interactive = true,
}: FluxKnotProps): React.ReactElement {
  const atmosphere = useAtmosphere();
  const effectivePalette: FluxPaletteId = palette ?? atmosphere.activePalette;
  // Chaos count matches the current page's illustration stroke count (or fallback `lineCount`)
  const initialElementCount = shape?.strokes.length ? shape.strokes.length : clamp(Math.round(lineCount), 2, 12);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strandsGroupRef = useRef<SVGGElement | null>(null);
  const measurePathRef = useRef<SVGPathElement | null>(null);

  const engineRef = useRef<FluxEngineState | null>(null);
  const shapeRef = useRef<FluxShapeDef | null>(shape);

  const isIntersectingRef = useRef(true);
  const isTabVisibleRef = useRef(
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden',
  );
  const isReducedMotionRef = useRef(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  const rafIdRef = useRef<number | null>(null);
  const lastSignalSeqRef = useRef<number>(atmosphere.lastSignal?.seq ?? 0);

  // Sync energy preset targets smoothly
  useEffect(() => {
    if (engineRef.current === null) {
      engineRef.current = createEngineState(effectivePalette, energy, initialElementCount);
    }
    engineRef.current.targetParams = { ...ENERGY_PRESETS[energy] };
  }, [energy, effectivePalette, initialElementCount]);

  // Sync Oklab palette crossfade (650ms, or instant under reduced motion)
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const duration = isReducedMotionRef.current ? 0 : 650;
    engine.palette.setPalette(effectivePalette, duration);

    if (isReducedMotionRef.current && strandsGroupRef.current && containerRef.current) {
      renderSvgStrands(strandsGroupRef.current, containerRef.current, engine);
      if (canvasRef.current) {
        renderCanvasUnderlay(canvasRef.current, engine, true);
      }
    }
  }, [effectivePalette]);

  // Subscribe to Atmosphere event signals ('impulse' & 'bloom')
  useEffect(() => {
    const signal = atmosphere.lastSignal;
    if (!signal || signal.seq <= lastSignalSeqRef.current) return;
    lastSignalSeqRef.current = signal.seq;

    if (isReducedMotionRef.current) return;
    const engine = engineRef.current;
    if (!engine) return;

    if (signal.kind === 'impulse') {
      engine.impulse = Math.min(2.2, engine.impulse + signal.strength * 0.85);
      engine.onsetPulse.trigger(signal.strength);
    } else if (signal.kind === 'bloom') {
      engine.impulse = Math.min(2.2, engine.impulse + signal.strength * 0.45);
      engine.chordBloom.trigger({
        strength: signal.strength,
        paletteOverride: signal.paletteOverride,
        wobble: signal.wobble,
      });
      engine.onsetPulse.trigger(signal.strength * 0.52);
    }
  }, [atmosphere.lastSignal]);

  // Handle 1-to-1 shape reconciliation & zip-to/from-point transitions
  useEffect(() => {
    shapeRef.current = shape;
    const engine = engineRef.current;
    const group = strandsGroupRef.current;
    const container = containerRef.current;
    if (!engine || !group || !container) return;

    const nextKey = shapeKeyOf(shape);
    if (engine.lastShapeKey === nextKey) return;

    const wasAlreadyMounted = engine.hasMountedShape;
    engine.lastShapeKey = nextKey;
    engine.hasMountedShape = true;
    engine.freeFlow = false;
    engine.settledSeconds = 0;
    engine.loosenTimer = -1;
    engine.isLoosening = false;

    if (engine.mountMorphTimer !== null) {
      window.clearTimeout(engine.mountMorphTimer);
      engine.mountMorphTimer = null;
    }

    const instant = isReducedMotionRef.current;

    const applyTargetShape = (targetShape: FluxShapeDef, duration: number, emitBloom: boolean) => {
      const slots = resolveShapeElements(
        targetShape.strokes,
        SAMPLES_PER_LINE,
        measurePathRef.current,
      );
      if (slots && slots.length > 0) {
        reconcileLinesToSlots(engine.lines, slots, engine.nextLineId, duration, instant);
        // Prune immediately if instant (reduced motion)
        if (instant) {
          engine.lines = engine.lines.filter((l) => l.lifecycle !== 'done');
        }
        if (emitBloom && !instant) {
          engine.impulse = Math.min(1.6, engine.impulse + 0.3);
          engine.chordBloom.trigger({ strength: 0.44 });
        }
      }
    };

    if (shape && shape.strokes.length > 0) {
      if (!wasAlreadyMounted) {
        // First appearance: start immediately in the living shape (fast-forwarded
        // into the stroke's motion, never flying in from the distance).
        const slots = resolveShapeElements(
          shape.strokes,
          SAMPLES_PER_LINE,
          measurePathRef.current,
        );
        if (slots && slots.length > 0) {
          reconcileLinesToSlots(engine.lines, slots, engine.nextLineId, 0, true);
          engine.lines = engine.lines.filter((l) => l.lifecycle !== 'done');
          if (!instant) {
            for (const line of engine.lines) {
              line.fastForwardOnTarget(engine.time, engine.params);
            }
          }
        }
      } else {
        applyTargetShape(shape, DEFAULT_MORPH_DURATION, true);
      }
    } else {
      for (const line of engine.lines) {
        if (line.lifecycle === 'retiring' || line.lifecycle === 'done') continue;
        if (instant) {
          line.snapTo(null);
        } else {
          line.aimAt(null, DEFAULT_MORPH_DURATION);
        }
      }
    }

    renderSvgStrands(group, container, engine);
    if (canvasRef.current) {
      renderCanvasUnderlay(canvasRef.current, engine, instant);
    }
  }, [shape]);

  // Main animation lifecycle: IntersectionObserver + document.visibilityState + prefers-reduced-motion
  useEffect(() => {
    const container = containerRef.current;
    const group = strandsGroupRef.current;
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!container || !group || !canvas || !engine) return;

    const renderStaticSettled = () => {
      const currentShape = shapeRef.current;
      if (currentShape && currentShape.strokes.length > 0) {
        const slots = resolveShapeElements(
          currentShape.strokes,
          SAMPLES_PER_LINE,
          measurePathRef.current,
        );
        if (slots && slots.length > 0) {
          reconcileLinesToSlots(engine.lines, slots, engine.nextLineId, 0, true);
          engine.lines = engine.lines.filter((l) => l.lifecycle !== 'done');
        }
      }
      engine.chordBloom.reset();
      engine.onsetPulse.reset();
      engine.impulse = 0;
      renderSvgStrands(group, container, engine);
      renderCanvasUnderlay(canvas, engine, true);
    };

    const tick = (now: number) => {
      if (
        isReducedMotionRef.current ||
        !isIntersectingRef.current ||
        !isTabVisibleRef.current
      ) {
        rafIdRef.current = null;
        return;
      }

      const dtMs = engine.lastTime > 0 ? Math.min(48, Math.max(0, now - engine.lastTime)) : 16.6;
      engine.lastTime = now;
      const dt = dtMs / 1000;
      engine.time += dt;

      smoothPhysicsParams(engine.params, engine.targetParams, dtMs);
      engine.palette.tick(dtMs);
      engine.impulse = Math.max(0, engine.impulse - dt * 2.8);

      // Periodic subtle loosening while resting on a settled illustration
      const isHoldingIllustration =
        !engine.freeFlow &&
        engine.mountMorphTimer === null &&
        Boolean(shapeRef.current?.strokes.length) &&
        engine.lines.every(
          (l) => l.lifecycle === 'active' && l.target !== null && l.blend >= 0.99,
        );

      let loosenAmount = 0;
      if (isHoldingIllustration && !engine.pointer.active) {
        if (engine.loosenTimer >= 0) {
          engine.loosenTimer += dt;
          if (engine.loosenTimer >= LOOSEN_DURATION_SEC) {
            engine.loosenTimer = -1;
            engine.isLoosening = false;
            engine.settledSeconds = 0;
          } else {
            const u = engine.loosenTimer / LOOSEN_DURATION_SEC;
            const bell = Math.sin(u * Math.PI);
            loosenAmount = bell * bell * LOOSEN_PEAK;
          }
        } else {
          engine.settledSeconds += dt;
          if (engine.settledSeconds >= LOOSEN_INTERVAL_SEC) {
            engine.settledSeconds = 0;
            engine.loosenTimer = 0;
            engine.isLoosening = true;
            for (const line of engine.lines) {
              line.syncHomeToCurrent();
            }
          }
        }
      } else if (engine.isLoosening) {
        engine.loosenTimer = -1;
        engine.isLoosening = false;
        engine.settledSeconds = 0;
      }

      let hasDoneLines = false;
      for (const line of engine.lines) {
        line.step(dt, engine.time, engine.params, engine.impulse, engine.isLoosening);
        line.advance(dt);
        line.resolve(engine.time, engine.params, engine.impulse, engine.pointer, loosenAmount);
        if (line.lifecycle === 'done') {
          hasDoneLines = true;
        }
      }

      if (hasDoneLines) {
        engine.lines = engine.lines.filter((l) => l.lifecycle !== 'done');
        // Clear cached attributes after array compaction so pool indices stay clean
        engine.lastD.fill('');
        engine.lastStroke.fill('');
        engine.lastOpacity.fill('');
      }

      engine.chordBloom.tick(dtMs);
      engine.onsetPulse.tick(dtMs);

      renderCanvasUnderlay(canvas, engine, false);
      renderSvgStrands(group, container, engine);

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      const shouldRun =
        !isReducedMotionRef.current &&
        isIntersectingRef.current &&
        isTabVisibleRef.current;

      if (shouldRun) {
        if (rafIdRef.current === null) {
          engine.lastTime = performance.now();
          rafIdRef.current = window.requestAnimationFrame(tick);
        }
      } else {
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        if (isReducedMotionRef.current) {
          renderStaticSettled();
        }
      }
    };

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isIntersectingRef.current = entry.isIntersecting;
          syncLoop();
        },
        { threshold: 0.02 },
      );
      intersectionObserver.observe(container);
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        engine.lastWidth = '';
        renderSvgStrands(group, container, engine);
        renderCanvasUnderlay(canvas, engine, isReducedMotionRef.current);
      });
      resizeObserver.observe(container);
    }

    const handleVisibilityChange = () => {
      isTabVisibleRef.current = document.visibilityState !== 'hidden';
      syncLoop();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const handleReducedMotionChange = (ev: MediaQueryListEvent) => {
      isReducedMotionRef.current = ev.matches;
      syncLoop();
    };
    if (mediaQuery) {
      isReducedMotionRef.current = mediaQuery.matches;
      mediaQuery.addEventListener('change', handleReducedMotionChange);
    }

    syncLoop();

    return () => {
      if (engine.mountMorphTimer !== null) {
        window.clearTimeout(engine.mountMorphTimer);
        engine.mountMorphTimer = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      mediaQuery?.removeEventListener('change', handleReducedMotionChange);
    };
  }, []);

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || isReducedMotionRef.current) return;
    const engine = engineRef.current;
    const container = containerRef.current;
    if (!engine || !container) return;

    const pt = clientToStagePoint(e.clientX, e.clientY, container);
    if (pt) {
      engine.pointer.x = pt.x;
      engine.pointer.y = pt.y;
      engine.pointer.active = true;
    }

    const now = performance.now();
    if (now - engine.lastHoverTs < 380) return;
    engine.lastHoverTs = now;
    engine.impulse = Math.min(2.0, engine.impulse + 0.34);
    engine.onsetPulse.trigger(0.32);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || isReducedMotionRef.current) return;
    const engine = engineRef.current;
    const container = containerRef.current;
    if (!engine || !container) return;
    const pt = clientToStagePoint(e.clientX, e.clientY, container);
    if (pt) {
      engine.pointer.x = pt.x;
      engine.pointer.y = pt.y;
      engine.pointer.active = true;
    }
  };

  const handlePointerLeave = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.pointer.active = false;
  };

  const handleClick = () => {
    if (!interactive || isReducedMotionRef.current) return;
    const engine = engineRef.current;
    if (!engine) return;

    if (engine.mountMorphTimer !== null) {
      window.clearTimeout(engine.mountMorphTimer);
      engine.mountMorphTimer = null;
    }
    engine.settledSeconds = 0;
    engine.loosenTimer = -1;
    engine.isLoosening = false;

    const currentShape = shapeRef.current;
    if (currentShape && currentShape.strokes.length > 0) {
      if (!engine.freeFlow) {
        engine.freeFlow = true;
        for (const line of engine.lines) {
          if (line.lifecycle === 'retiring' || line.lifecycle === 'done') continue;
          line.aimAt(null, 0.85);
        }
        engine.impulse = Math.min(2.2, engine.impulse + 0.72);
        engine.onsetPulse.trigger(0.54);
      } else {
        engine.freeFlow = false;
        const slots = resolveShapeElements(
          currentShape.strokes,
          SAMPLES_PER_LINE,
          measurePathRef.current,
        );
        if (slots && slots.length > 0) {
          reconcileLinesToSlots(
            engine.lines,
            slots,
            engine.nextLineId,
            DEFAULT_MORPH_DURATION,
            false,
          );
        }
        engine.impulse = Math.min(2.2, engine.impulse + 0.65);
        engine.chordBloom.trigger({ strength: 0.68 });
        engine.onsetPulse.trigger(0.45);
      }
    } else {
      engine.impulse = Math.min(2.2, engine.impulse + 0.85);
      engine.chordBloom.trigger({ strength: 0.68 });
      engine.onsetPulse.trigger(0.56);
    }
  };

  const a11yProps = ariaLabel
    ? ({ role: 'img', 'aria-label': ariaLabel } as const)
    : ({ 'aria-hidden': true } as const);

  return (
    <div
      ref={containerRef}
      onPointerEnter={interactive ? handlePointerEnter : undefined}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
      onClick={interactive ? handleClick : undefined}
      title={interactive ? 'Click to toggle free-flow motion and illustration' : undefined}
      className={
        className
          ? `relative select-none overflow-visible ${interactive ? 'cursor-pointer' : ''} ${className}`
          : `relative select-none overflow-visible w-full h-full ${interactive ? 'cursor-pointer' : ''}`
      }
      {...a11yProps}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />
      <svg
        viewBox={`0 0 ${STAGE_SIZE} ${STAGE_SIZE}`}
        preserveAspectRatio="xMidYMid meet"
        className="pointer-events-none relative z-[1] h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <path
          ref={measurePathRef}
          fill="none"
          stroke="none"
          visibility="hidden"
        />
        <g ref={strandsGroupRef} />
      </svg>
    </div>
  );
}
