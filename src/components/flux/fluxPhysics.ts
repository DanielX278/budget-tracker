import { hexToRgb, type FluxPaletteId, type PaletteState, FLUX_PALETTES } from '@/lib/oklab';

export const STAGE_SIZE = 1000;
export const STAGE_CENTER = STAGE_SIZE / 2;
export const SAMPLES_PER_LINE = 64;
export const DEFAULT_MORPH_DURATION = 1.05;
export const NODE_STAGGER = 0.28;
export const CLOSED_LOOP_ARC_FRACTION = 0.88;

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = 2.399963229728653;

export type FluxEnergy = 'calm' | 'lively' | 'tense';
export type FluxLineLifecycle = 'active' | 'emerging' | 'retiring' | 'done';

export interface Point2D {
  x: number;
  y: number;
}

export interface PointerField {
  x: number;
  y: number;
  active: boolean;
}

export interface FluxSlot {
  points: Point2D[];
  cx: number;
  cy: number;
  /** True when the underlying SVG stroke is a closed loop that supports chasing-tail circulation */
  isClosed: boolean;
  /** Dense sampled contour of the full closed stroke for seamless single-line circulation */
  contour?: Point2D[];
  /** Normalized starting phase offset [0..1) along `contour` */
  phaseOffset?: number;
  /** Normalized arc fraction (0..1] drawn along `contour` (e.g. 0.88 for chasing-tail gap) */
  arcFraction?: number;
  /** Direction of circulation (+1 or -1) */
  flowDir?: number;
}

export interface FluxPhysicsParams {
  headSpeed: number;
  turnRate: number;
  boundaryRadius: number;
  waveAmplitude: number;
  waveFrequency: number;
  segmentLength: number;
  /** Gentle tangential orbital swirl in abstract knot-walk mode */
  swirlStrength: number;
  /** Radial 2D breathing amplitude while holding a sculpture */
  breathAmp: number;
  breathRate: number;
  /** Traveling perpendicular 2D silk-wave amplitude (in 1000x1000 stage units) */
  rippleAmp: number;
  /** Circulation speed along closed sculpture contours (loops per second) */
  contourFlowSpeed: number;
  /** Whole-sculpture slow 2D floating drift (stage units) */
  swayAmp: number;
}

export const ENERGY_PRESETS: Record<FluxEnergy, FluxPhysicsParams> = {
  calm: {
    headSpeed: 216,
    turnRate: 0.68,
    boundaryRadius: 315,
    waveAmplitude: 0.13,
    waveFrequency: 1.35,
    segmentLength: 16.0,
    swirlStrength: 0.62,
    breathAmp: 0.022,
    breathRate: 0.82,
    rippleAmp: 3.8,
    contourFlowSpeed: 0.092,
    swayAmp: 11,
  },
  lively: {
    headSpeed: 274,
    turnRate: 0.88,
    boundaryRadius: 325,
    waveAmplitude: 0.17,
    waveFrequency: 1.8,
    segmentLength: 16.8,
    swirlStrength: 0.80,
    breathAmp: 0.028,
    breathRate: 1.18,
    rippleAmp: 5.2,
    contourFlowSpeed: 0.133,
    swayAmp: 14,
  },
  tense: {
    headSpeed: 325,
    turnRate: 1.12,
    boundaryRadius: 305,
    waveAmplitude: 0.21,
    waveFrequency: 2.3,
    segmentLength: 15.8,
    swirlStrength: 0.94,
    breathAmp: 0.034,
    breathRate: 1.55,
    rippleAmp: 6.5,
    contourFlowSpeed: 0.182,
    swayAmp: 13,
  },
};

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t: number): number {
  return t * t * t;
}

function nodeEase(blend: number, i: number, count: number, stagger: number): number {
  const offset = (i / Math.max(1, count - 1)) * stagger;
  const local = Math.max(0, Math.min(1, (blend - offset) / (1 - stagger)));
  return easeInOutCubic(local);
}

function sampleClosedContour(contour: Point2D[], u: number): Point2D {
  const n = contour.length;
  if (n === 0) return { x: STAGE_CENTER, y: STAGE_CENTER };
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const idx = Math.floor(scaled) % n;
  const next = (idx + 1) % n;
  const frac = scaled - Math.floor(scaled);
  const a = contour[idx];
  const b = contour[next];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
}

/**
 * Resamples a polyline `src` onto a sub-interval `[uStart..uEnd]` (0..1) into `dst`.
 * Used for smooth zip-to-point disappearing and unfurl-from-point emerging along the curve.
 */
function resampleSpan(src: Point2D[], dst: Point2D[], uStart: number, uEnd: number): void {
  const n = src.length;
  const last = n - 1;
  if (n === 0) return;

  for (let i = 0; i < dst.length; i++) {
    const frac = dst.length > 1 ? i / (dst.length - 1) : 0;
    const u = Math.max(0, Math.min(1, uStart + (uEnd - uStart) * frac));
    const pos = u * last;
    const idx = Math.min(last - 1, Math.max(0, Math.floor(pos)));
    const f = pos - idx;
    const a = src[idx];
    const b = src[Math.min(last, idx + 1)];
    dst[i].x = a.x + (b.x - a.x) * f;
    dst[i].y = a.y + (b.y - a.y) * f;
  }
}

export class FluxLine {
  id: number;
  colorIndex: number;
  seed: number;
  sampleCount: number;

  home: Point2D[];
  points: Point2D[];
  private scratch: Point2D[];

  blend: number;
  goal: number;
  duration: number;
  delay: number;
  arcSign: number;
  contourPhase: number;

  lifecycle: FluxLineLifecycle;
  lifecycleT: number;
  lifecycleDuration: number;
  /** Unique anchor position [0..1] along the curve where this line emerges or vanishes */
  anchorU: number;
  /** Dynamic opacity multiplier [0..1] used during emerge/retire fades */
  opacityScale: number;
  private retirePoints: Point2D[] | null;

  target: FluxSlot | null;
  source: FluxSlot | null;

  headX: number;
  headY: number;
  baseAngle: number;
  headAngle: number;
  freq1: number;
  freq2: number;
  phase1: number;
  phase2: number;
  wavePhase: number;
  swirlDir: number;

  constructor(sampleCount: number, id: number, colorIndex = id) {
    this.id = id;
    this.colorIndex = colorIndex;
    this.seed = (id * GOLDEN_ANGLE) % TAU;
    this.sampleCount = sampleCount;

    this.home = new Array<Point2D>(sampleCount);
    this.points = new Array<Point2D>(sampleCount);
    this.scratch = new Array<Point2D>(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      this.home[i] = { x: STAGE_CENTER, y: STAGE_CENTER };
      this.points[i] = { x: STAGE_CENTER, y: STAGE_CENTER };
      this.scratch[i] = { x: STAGE_CENTER, y: STAGE_CENTER };
    }

    this.blend = 0;
    this.goal = 0;
    this.duration = DEFAULT_MORPH_DURATION;
    this.delay = 0;
    this.arcSign = id % 2 === 0 ? 1 : -1;
    this.contourPhase = 0;

    this.lifecycle = 'active';
    this.lifecycleT = 1;
    this.lifecycleDuration = 0.6;
    this.anchorU = seededUnit(id + 43.1) * 0.72 + 0.14;
    this.opacityScale = 1;
    this.retirePoints = null;

    this.target = null;
    this.source = null;

    this.headX = STAGE_CENTER;
    this.headY = STAGE_CENTER;
    this.baseAngle = 0;
    this.headAngle = 0;
    this.freq1 = 0.2;
    this.freq2 = 0.3;
    this.phase1 = 0;
    this.phase2 = 0;
    this.wavePhase = 0;
    this.swirlDir = id % 2 === 0 ? 1 : -1;

    this.initPhysics();
  }

  private initPhysics(): void {
    const u1 = seededUnit(this.id + 1.1);
    const u2 = seededUnit(this.id + 7.3);
    const u3 = seededUnit(this.id + 19.7);
    const u4 = seededUnit(this.id + 31.4);

    const angle = this.id * GOLDEN_ANGLE;
    const radius = 95 + u1 * 185;
    this.headX = STAGE_CENTER + Math.cos(angle) * radius;
    this.headY = STAGE_CENTER + Math.sin(angle) * radius;
    this.baseAngle = angle + Math.PI * 0.5 * this.swirlDir + (u2 - 0.5) * 0.6;
    this.headAngle = this.baseAngle;

    this.freq1 = 0.16 + u2 * 0.2;
    this.freq2 = 0.24 + u3 * 0.24;
    this.phase1 = u1 * TAU;
    this.phase2 = u4 * TAU;
    this.wavePhase = u3 * TAU;

    let x = this.headX;
    let y = this.headY;
    for (let i = 0; i < this.sampleCount; i++) {
      this.home[i].x = x;
      this.home[i].y = y;
      this.points[i].x = x;
      this.points[i].y = y;
      x += Math.cos(this.baseAngle + Math.PI) * 16.0;
      y += Math.sin(this.baseAngle + Math.PI) * 16.0;
    }

    // Pre-warm for 80 steps so frame 0 opens straight in lush, moving curled ribbons
    // — never showing spawning positions or straight sticks.
    const warmupParams = ENERGY_PRESETS.calm;
    const warmupDt = 1 / 30;
    for (let step = 0; step < 80; step++) {
      this.step(warmupDt, step * warmupDt, warmupParams, 0, false);
    }
    for (let i = 0; i < this.sampleCount; i++) {
      this.points[i].x = this.home[i].x;
      this.points[i].y = this.home[i].y;
    }
  }

  /**
   * Unfurls a newly added line out of its own unique point along the target stroke.
   */
  emergeTo(slot: FluxSlot, duration = 0.68, delay = 0): void {
    this.target = slot;
    this.source = null;
    this.blend = 1;
    this.goal = 1;
    this.delay = Math.max(0, delay);
    this.contourPhase = 0;
    this.lifecycle = 'emerging';
    this.lifecycleT = 0;
    this.lifecycleDuration = Math.max(0.18, duration);
    this.opacityScale = 0;
    this.retirePoints = null;

    // Seed points collapsed at the unique anchor point (invisible until emerge progresses)
    const anchorIdx = Math.min(
      slot.points.length - 1,
      Math.max(0, Math.round(this.anchorU * (slot.points.length - 1))),
    );
    const anchorPt = slot.points[anchorIdx];
    this.headX = anchorPt.x;
    this.headY = anchorPt.y;
    for (let i = 0; i < this.sampleCount; i++) {
      this.points[i].x = anchorPt.x;
      this.points[i].y = anchorPt.y;
      this.home[i].x = anchorPt.x;
      this.home[i].y = anchorPt.y;
    }
  }

  /**
   * Smoothly zips a surplus line along its own curve into its own head point and fades out.
   */
  retire(duration = 0.52): void {
    if (this.lifecycle === 'retiring' || this.lifecycle === 'done') return;
    this.retirePoints = this.points.map((p) => ({ x: p.x, y: p.y }));
    this.lifecycle = 'retiring';
    this.lifecycleT = 0;
    this.lifecycleDuration = Math.max(0.16, duration);
    this.delay = 0;
  }

  aimAt(slot: FluxSlot | null, duration = DEFAULT_MORPH_DURATION, delay = 0): void {
    if (this.lifecycle === 'retiring') {
      // Rescue a retiring line if needed again
      this.lifecycle = 'active';
      this.lifecycleT = 1;
      this.opacityScale = 1;
      this.retirePoints = null;
    }

    const wasInChaos = !this.target && !this.source;
    this.source = wasInChaos ? null : this.freeze();
    this.duration = Math.max(0.12, duration);
    this.delay = Math.max(0, delay);
    this.contourPhase = 0;

    if (slot) {
      this.blend = 0;
      this.target = slot;
      this.goal = 1;
    } else {
      this.syncHomeToCurrent();
      this.target = null;
      this.goal = 0;
      this.blend = 1;
      this.source = this.freeze();
    }
  }

  syncHomeToCurrent(): void {
    for (let i = 0; i < this.sampleCount; i++) {
      this.home[i].x = this.points[i].x;
      this.home[i].y = this.points[i].y;
    }
    this.headX = this.points[0].x;
    this.headY = this.points[0].y;
    const dx = this.points[0].x - this.points[Math.min(4, this.sampleCount - 1)].x;
    const dy = this.points[0].y - this.points[Math.min(4, this.sampleCount - 1)].y;
    if (Math.hypot(dx, dy) > 1e-2) {
      this.baseAngle = Math.atan2(dy, dx);
      this.headAngle = this.baseAngle;
    }
  }

  snapTo(slot: FluxSlot | null): void {
    this.delay = 0;
    this.contourPhase = 0;
    this.lifecycle = 'active';
    this.lifecycleT = 1;
    this.opacityScale = 1;
    this.retirePoints = null;

    if (!slot) {
      this.target = null;
      this.source = null;
      this.blend = 0;
      this.goal = 0;
      for (let i = 0; i < this.sampleCount; i++) {
        this.points[i].x = this.home[i].x;
        this.points[i].y = this.home[i].y;
      }
      return;
    }

    this.target = slot;
    this.source = null;
    this.blend = 1;
    this.goal = 1;
    this.headX = slot.points[0].x;
    this.headY = slot.points[0].y;

    // Under reduced motion / snapTo, draw closed loops cleanly as complete full contours
    if (slot.isClosed && slot.contour && slot.contour.length >= 4) {
      for (let i = 0; i < this.sampleCount; i++) {
        const u = i / Math.max(1, this.sampleCount - 1);
        const pt = sampleClosedContour(slot.contour, u);
        this.points[i].x = pt.x;
        this.points[i].y = pt.y;
        this.home[i].x = pt.x;
        this.home[i].y = pt.y;
      }
      return;
    }

    for (let i = 0; i < this.sampleCount; i++) {
      const pt = slot.points[Math.min(i, slot.points.length - 1)];
      this.points[i].x = pt.x;
      this.points[i].y = pt.y;
      this.home[i].x = pt.x;
      this.home[i].y = pt.y;
    }
  }

  /**
   * Fast-forwards a snapped line into live mid-motion on its target stroke
   * (so frame 0 is already shape-like and flowing, never flying in from the distance).
   */
  fastForwardOnTarget(time: number, p: FluxPhysicsParams): void {
    if (this.target?.isClosed) {
      this.contourPhase = (this.id * 0.19) % 1;
    }
    this.resolve(time, p, 0);
  }

  freeze(): FluxSlot {
    const pts = new Array<Point2D>(this.sampleCount);
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < this.sampleCount; i++) {
      const p = this.points[i];
      pts[i] = { x: p.x, y: p.y };
      cx += p.x;
      cy += p.y;
    }
    return {
      points: pts,
      cx: cx / this.sampleCount,
      cy: cy / this.sampleCount,
      isClosed: false,
    };
  }

  step(
    dt: number,
    time: number,
    p: FluxPhysicsParams,
    impulse: number,
    isLoosening = false,
  ): void {
    if (this.lifecycle === 'retiring' || this.lifecycle === 'done') return;

    const count = this.sampleCount;
    const speed =
      (p.headSpeed + impulse * 210) * (0.90 + Math.sin(this.seed + time * 0.65) * 0.10);
    const waveAmp = p.waveAmplitude + impulse * 0.10;
    const segLen = p.segmentLength;

    // Advance chasing-tail flow phase along closed contours
    if (this.target?.isClosed) {
      const dir = this.target.flowDir ?? 1;
      const flowBoost = 1 + impulse * 1.45;
      this.contourPhase = (this.contourPhase + dt * p.contourFlowSpeed * flowBoost * dir) % 1;
    }

    if (this.target && !this.source && !isLoosening) {
      // Morphing directly from live chaos into target: steer head smoothly toward target
      const head = this.target.points[0];
      const dx = head.x - this.headX;
      const dy = head.y - this.headY;
      const dist = Math.hypot(dx, dy);

      if (dist > 1) {
        const desired = Math.atan2(dy, dx);
        this.baseAngle += wrapAngle(desired - this.baseAngle) * 7.5 * dt;
        this.headAngle =
          this.baseAngle + Math.sin(time * p.waveFrequency + this.wavePhase) * waveAmp * 0.4;
        const move = Math.min(dist, Math.max(speed * 2.5, dist * 3.2) * dt);
        this.headX += Math.cos(this.headAngle) * move;
        this.headY += Math.sin(this.headAngle) * move;
      } else {
        this.headX = head.x;
        this.headY = head.y;
      }
    } else {
      // Living 2D chaotic knot-walk with gentle orbital swirl around a slowly drifting focal center
      const driftCx = STAGE_CENTER + Math.cos(time * 0.34) * 52;
      const driftCy = STAGE_CENTER + Math.sin(time * 0.27) * 44;

      this.baseAngle +=
        (Math.sin(time * this.freq1 + this.phase1) +
          Math.cos(time * this.freq2 + this.phase2) * 0.55) *
        p.turnRate *
        dt;

      const dxc = this.headX - driftCx;
      const dyc = this.headY - driftCy;
      const distFromCenter = Math.hypot(dxc, dyc);

      if (distFromCenter > 24 && p.swirlStrength > 0) {
        const radialAngle = Math.atan2(dyc, dxc);
        const tangentAngle = radialAngle + Math.PI * 0.5 * this.swirlDir;
        const swirlPull = p.swirlStrength * Math.min(1, distFromCenter / 140);
        this.baseAngle += wrapAngle(tangentAngle - this.baseAngle) * swirlPull * dt;
      }

      if (distFromCenter > p.boundaryRadius) {
        const inward = Math.atan2(-dyc, -dxc);
        const excess = Math.min(2.2, 1 + (distFromCenter - p.boundaryRadius) / 90);
        this.baseAngle += wrapAngle(inward - this.baseAngle) * 2.6 * excess * dt;
      }

      this.headAngle =
        this.baseAngle + Math.sin(time * p.waveFrequency + this.wavePhase) * waveAmp;
      this.headX += Math.cos(this.headAngle) * speed * dt;
      this.headY += Math.sin(this.headAngle) * speed * dt;
    }

    this.home[0].x = this.headX;
    this.home[0].y = this.headY;
    for (let i = 1; i < count; i++) {
      const leader = this.home[i - 1];
      const follower = this.home[i];
      const dx = follower.x - leader.x;
      const dy = follower.y - leader.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-4) {
        follower.x = leader.x + (dx / d) * segLen;
        follower.y = leader.y + (dy / d) * segLen;
      }
    }
  }

  advance(dt: number): void {
    if (this.delay > 0) {
      this.delay = Math.max(0, this.delay - dt);
      if (this.delay > 0) return;
    }

    if (this.lifecycle === 'emerging') {
      this.lifecycleT = Math.min(1, this.lifecycleT + dt / this.lifecycleDuration);
      if (this.lifecycleT >= 1) {
        this.lifecycle = 'active';
        this.opacityScale = 1;
      }
      return;
    }

    if (this.lifecycle === 'retiring') {
      this.lifecycleT = Math.min(1, this.lifecycleT + dt / this.lifecycleDuration);
      if (this.lifecycleT >= 1) {
        this.lifecycle = 'done';
        this.opacityScale = 0;
      }
      return;
    }

    if (this.blend === this.goal) return;
    const step = dt / this.duration;
    if (this.goal > this.blend) {
      this.blend = Math.min(1, this.blend + step);
    } else {
      this.blend = Math.max(0, this.blend - step);
      if (this.blend === 0 && !this.target) {
        this.source = null;
      }
    }
  }

  resolve(
    time: number,
    p: FluxPhysicsParams,
    impulse: number,
    pointer?: PointerField,
    loosenAmount = 0,
  ): void {
    const count = this.sampleCount;
    const lastIdx = count - 1;

    // Retiring line: zip smoothly along its own curve into its own head point and fade out
    if (this.lifecycle === 'retiring' && this.retirePoints) {
      const e = easeInCubic(this.lifecycleT);
      const uEnd = Math.max(0.001, 1 - e);
      resampleSpan(this.retirePoints, this.points, 0, uEnd);
      this.opacityScale = e < 0.72 ? 1 : Math.max(0, 1 - (e - 0.72) / 0.28);
      return;
    }

    if (this.lifecycle === 'done') {
      this.opacityScale = 0;
      return;
    }

    if (!this.target) {
      if (this.source) {
        for (let i = 0; i < count; i++) {
          const e = nodeEase(this.blend, i, count, NODE_STAGGER);
          this.points[i].x = this.home[i].x + (this.source.points[i].x - this.home[i].x) * e;
          this.points[i].y = this.home[i].y + (this.source.points[i].y - this.home[i].y) * e;
        }
      } else {
        for (let i = 0; i < count; i++) {
          this.points[i].x = this.home[i].x;
          this.points[i].y = this.home[i].y;
        }
      }
      if (pointer?.active) {
        this.applyPointerField(pointer, 1);
      }
      return;
    }

    const t = this.target;
    const eased = easeInOutCubic(this.blend);

    // Pure 2D floating sway & radial breathing (zero 3D tilt/perspective)
    const swayX = eased * Math.sin(time * 0.58) * p.swayAmp;
    const swayY = eased * Math.cos(time * 0.46) * (p.swayAmp * 0.78);
    const breath = 1 + eased * p.breathAmp * Math.sin(time * p.breathRate + this.seed * 0.5);
    const rippleStrength = eased * (p.rippleAmp + impulse * 9.5);

    const hasClosedContour =
      t.isClosed &&
      Array.isArray(t.contour) &&
      t.contour.length >= 4 &&
      typeof t.phaseOffset === 'number' &&
      typeof t.arcFraction === 'number';

    const baseOffset = t.phaseOffset ?? 0;
    const baseArcFrac = t.arcFraction ?? CLOSED_LOOP_ARC_FRACTION;
    // Dynamic within-stroke length breathing: each moving stroke organically stretches
    // and compresses as it glides around its closed contour.
    const lengthBreathRate = 1.05 + (this.seed % 0.65);
    const lengthMod = Math.sin(time * lengthBreathRate + this.seed * 1.7) * 0.042;
    const arcFrac = Math.max(0.81, Math.min(0.94, baseArcFrac + lengthMod));

    const writeTarget = this.lifecycle === 'emerging' ? this.scratch : this.points;

    for (let i = 0; i < count; i++) {
      const u = i / lastIdx;
      const e = nodeEase(this.blend, i, count, NODE_STAGGER);

      let rawX: number;
      let rawY: number;
      let tanX = 0;
      let tanY = 0;

      if (hasClosedContour && t.contour) {
        const contourU = baseOffset + this.contourPhase + u * arcFrac;
        const pt = sampleClosedContour(t.contour, contourU);
        rawX = pt.x;
        rawY = pt.y;
        if (rippleStrength > 0.05) {
          const prev = sampleClosedContour(t.contour, contourU - 0.012);
          const next = sampleClosedContour(t.contour, contourU + 0.012);
          tanX = next.x - prev.x;
          tanY = next.y - prev.y;
        }
      } else {
        const tp = t.points[i];
        rawX = tp.x;
        rawY = tp.y;
        if (rippleStrength > 0.05 && i > 0 && i < lastIdx) {
          const prev = t.points[i - 1];
          const next = t.points[i + 1];
          tanX = next.x - prev.x;
          tanY = next.y - prev.y;
        }
      }

      // Pure 2D radial breath + floating sway
      let tx = STAGE_CENTER + (rawX - STAGE_CENTER) * breath + swayX;
      let ty = STAGE_CENTER + (rawY - STAGE_CENTER) * breath + swayY;

      // Visible 2D traveling silk-ribbon wave perpendicular to the stroke
      if (rippleStrength > 0.05) {
        const tanLen = Math.hypot(tanX, tanY);
        if (tanLen > 1e-3) {
          const nx = -tanY / tanLen;
          const ny = tanX / tanLen;
          const envelope = hasClosedContour ? 0.68 + 0.32 * Math.sin(u * Math.PI) : Math.sin(u * Math.PI);
          const wave = Math.sin(time * 2.15 + this.seed + u * 2.2);
          const offset = envelope * wave * rippleStrength;
          tx += nx * offset;
          ty += ny * offset;
        }
      }

      // Periodic subtle loosening: blend gently toward the swimming 2D knot-walk chain
      if (loosenAmount > 0.001 && this.lifecycle === 'active') {
        tx += (this.home[i].x - tx) * loosenAmount;
        ty += (this.home[i].y - ty) * loosenAmount;
      }

      const base = this.source ? this.source.points[i] : this.home[i];
      const dx = tx - base.x;
      const dy = ty - base.y;

      // Curved calligraphic swoop during morph transition
      let swoopX = 0;
      let swoopY = 0;
      if (e > 0.001 && e < 0.999) {
        const arc = Math.sin(e * Math.PI) * 0.22 * this.arcSign;
        swoopX = -dy * arc;
        swoopY = dx * arc;
      }

      writeTarget[i].x = base.x + dx * e + swoopX;
      writeTarget[i].y = base.y + dy * e + swoopY;
    }

    // Emerging line: unfurl smoothly along the destination stroke from its unique anchor point
    if (this.lifecycle === 'emerging') {
      const e = easeOutCubic(this.lifecycleT);
      const uStart = this.anchorU * (1 - e);
      const uEnd = this.anchorU + (1 - this.anchorU) * e;
      resampleSpan(this.scratch, this.points, uStart, uEnd);
      this.opacityScale = Math.min(1, e / 0.22);
    }

    if (pointer?.active && this.lifecycle === 'active') {
      this.applyPointerField(pointer, 0.85);
    }
  }

  private applyPointerField(pointer: PointerField, strengthScale: number): void {
    const radius = 195;
    const radius2 = radius * radius;
    const maxPush = 38 * strengthScale;

    for (let i = 0; i < this.sampleCount; i++) {
      const pt = this.points[i];
      const dx = pt.x - pointer.x;
      const dy = pt.y - pointer.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1 && d2 < radius2) {
        const d = Math.sqrt(d2);
        const falloff = 1 - d / radius;
        const smooth = falloff * falloff * (3 - 2 * falloff);
        const push = smooth * maxPush;
        const nx = dx / d;
        const ny = dy / d;
        pt.x += (nx * 0.82 - ny * 0.32 * this.swirlDir) * push;
        pt.y += (ny * 0.82 + nx * 0.32 * this.swirlDir) * push;
      }
    }
  }
}

/**
 * Fallback polyline sampler for headless / jsdom environments where
 * SVGPathElement.prototype.getTotalLength may not exist.
 */
function samplePathFallback(d: string, sampleCount: number): Point2D[] {
  const nums = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!nums || nums.length < 4) {
    return Array.from({ length: sampleCount }, (_, i) => ({
      x: 240 + (520 * i) / Math.max(1, sampleCount - 1),
      y: STAGE_CENTER,
    }));
  }
  const coords: Point2D[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      coords.push({ x, y });
    }
  }
  if (coords.length < 2) {
    return Array.from({ length: sampleCount }, () => ({ x: STAGE_CENTER, y: STAGE_CENTER }));
  }

  const out: Point2D[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = (i / Math.max(1, sampleCount - 1)) * (coords.length - 1);
    const idx = Math.floor(t);
    const frac = t - idx;
    const a = coords[idx];
    const b = coords[Math.min(idx + 1, coords.length - 1)];
    out.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }
  return out;
}

/**
 * 1-to-1 element resolver: creates exactly one FluxSlot per distinct SVG stroke.
 * Closed loops are pre-sampled densely (128 points) so a single continuous line can
 * glide around the loop with a subtle chasing-tail living gap (~88% arc).
 */
export function resolveShapeElements(
  strokes: string[],
  sampleCount: number,
  measurePath: SVGPathElement | null,
): FluxSlot[] | null {
  if (!strokes.length) return null;

  const canMeasureDom =
    measurePath !== null &&
    typeof measurePath.getTotalLength === 'function' &&
    typeof measurePath.getPointAtLength === 'function';

  if (!canMeasureDom) {
    return strokes.map((d) => {
      const pts = samplePathFallback(d, sampleCount);
      let cx = 0;
      let cy = 0;
      for (const pt of pts) {
        cx += pt.x;
        cy += pt.y;
      }
      return {
        points: pts,
        cx: cx / pts.length,
        cy: cy / pts.length,
        isClosed: /[zZ]\s*$/.test(d),
      };
    });
  }

  const slots: FluxSlot[] = [];

  for (let s = 0; s < strokes.length; s++) {
    const d = strokes[s];
    try {
      measurePath.setAttribute('d', d);
      const length = measurePath.getTotalLength();
      if (!Number.isFinite(length) || length <= 1) continue;

      const startPt = measurePath.getPointAtLength(0);
      const endPt = measurePath.getPointAtLength(length);
      const closedDist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
      const isClosed = /[zZ]\s*$/.test(d) || closedDist < 14;

      if (isClosed) {
        const denseCount = 128;
        const contour: Point2D[] = new Array(denseCount);
        for (let i = 0; i < denseCount; i++) {
          const pt = measurePath.getPointAtLength((length * i) / denseCount);
          contour[i] = { x: pt.x, y: pt.y };
        }
        const phaseOffset = (s * 0.37) % 1;
        // Per-stroke tail-head gap variance in [8%..15%] -> arcFraction in [0.85..0.92]
        const gapFraction = 0.08 + seededUnit(s + 17.3) * 0.07;
        const arcFraction = 1 - gapFraction;
        const flowDir = s % 2 === 0 ? 1 : -1;
        const points: Point2D[] = new Array(sampleCount);
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < sampleCount; i++) {
          const pt = sampleClosedContour(
            contour,
            phaseOffset + (i / Math.max(1, sampleCount - 1)) * arcFraction,
          );
          points[i] = pt;
          cx += pt.x;
          cy += pt.y;
        }
        slots.push({
          points,
          cx: cx / sampleCount,
          cy: cy / sampleCount,
          isClosed: true,
          contour,
          phaseOffset,
          arcFraction,
          flowDir,
        });
      } else {
        const points: Point2D[] = new Array(sampleCount);
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < sampleCount; i++) {
          const pt = measurePath.getPointAtLength(
            (length * i) / Math.max(1, sampleCount - 1),
          );
          points[i] = { x: pt.x, y: pt.y };
          cx += pt.x;
          cy += pt.y;
        }
        slots.push({
          points,
          cx: cx / sampleCount,
          cy: cy / sampleCount,
          isClosed: false,
        });
      }
    } catch {
      // Skip malformed path gracefully
    }
  }

  return slots.length > 0 ? slots : null;
}

function dist2(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Reconciles the active line troupe 1-to-1 against `slots`:
 * - Closest existing lines morph smoothly into matched slots (with optional reverse flip for open strokes).
 * - Any surplus existing lines zip smoothly into their own head point and retire.
 * - Any unmatched new slots spawn new lines that unfurl out of unique points along those strokes.
 */
export function reconcileLinesToSlots(
  lines: FluxLine[],
  slots: FluxSlot[],
  nextIdRef: { current: number },
  duration = DEFAULT_MORPH_DURATION,
  instant = false,
): void {
  const activeIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].lifecycle !== 'retiring' && lines[i].lifecycle !== 'done') {
      activeIndices.push(i);
    }
  }

  const candidates: Array<{ d: number; l: number; s: number; flip: boolean }> = [];
  for (let s = 0; s < slots.length; s++) {
    const slotPts = slots[s].points;
    const slotStart = slotPts[0];
    const slotEnd = slotPts[slotPts.length - 1];
    for (const l of activeIndices) {
      const linePts = lines[l].points;
      const lineStart = linePts[0];
      const lineEnd = linePts[linePts.length - 1];
      const forward = dist2(lineStart, slotStart) + dist2(lineEnd, slotEnd);
      const reverse = dist2(lineStart, slotEnd) + dist2(lineEnd, slotStart);
      if (forward <= reverse) {
        candidates.push({ d: forward, l, s, flip: false });
      } else {
        candidates.push({ d: reverse, l, s, flip: true });
      }
    }
  }

  candidates.sort((a, b) => a.d - b.d);

  const takenLines = new Set<number>();
  const takenSlots = new Set<number>();
  const matchLimit = Math.min(activeIndices.length, slots.length);
  let order = 0;

  for (const c of candidates) {
    if (takenLines.size === matchLimit) break;
    if (takenLines.has(c.l) || takenSlots.has(c.s)) continue;
    takenLines.add(c.l);
    takenSlots.add(c.s);

    const baseSlot = slots[c.s];
    const assigned: FluxSlot =
      c.flip && !baseSlot.isClosed
        ? {
            ...baseSlot,
            points: baseSlot.points.slice().reverse(),
          }
        : baseSlot;

    if (instant) {
      lines[c.l].snapTo(assigned);
    } else {
      const delay = matchLimit > 1 ? (order / (matchLimit - 1)) * 0.14 : 0;
      lines[c.l].aimAt(assigned, duration, delay);
    }
    order++;
  }

  // Surplus active lines retire by zipping into their own head point
  for (const l of activeIndices) {
    if (!takenLines.has(l)) {
      if (instant) {
        lines[l].lifecycle = 'done';
        lines[l].opacityScale = 0;
      } else {
        lines[l].retire(0.52);
      }
    }
  }

  // Unmatched new slots spawn new lines that unfurl out of unique points along the stroke
  let emergeOrder = 0;
  for (let s = 0; s < slots.length; s++) {
    if (takenSlots.has(s)) continue;
    const id = nextIdRef.current++;
    const line = new FluxLine(SAMPLES_PER_LINE, id, id);
    if (instant) {
      line.snapTo(slots[s]);
    } else {
      line.emergeTo(slots[s], 0.68, emergeOrder * 0.08);
    }
    lines.push(line);
    emergeOrder++;
  }
}

/**
 * Converts a chain of 2D points into a smooth Catmull-Rom cubic Bezier SVG path string.
 */
export function pointsToCatmullRomPath(points: Point2D[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${round1(points[0].x)} ${round1(points[0].y)}`;

  const parts = new Array<string>(n);
  parts[0] = `M ${round1(points[0].x)} ${round1(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i > 0 ? i - 1 : 0];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < n ? i + 2 : n - 1];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    parts[i + 1] =
      `C ${round1(c1x)} ${round1(c1y)} ${round1(c2x)} ${round1(c2y)} ` +
      `${round1(p2.x)} ${round1(p2.y)}`;
  }
  return parts.join(' ');
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function rgbaFromHex(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped.toFixed(3)})`;
}

interface ChordBloomRing {
  age: number;
  life: number;
  strength: number;
  colorIndex: number;
  paletteOverride?: FluxPaletteId;
  wobble: boolean;
}

/**
 * Soft watercolor-like expanding Oklab rings tuned for bright #FCFCFA porcelain
 * using `source-over` blending (alpha 0.08–0.26).
 */
export class ChordBloomField {
  rings: ChordBloomRing[] = [];
  private nextColorIdx = 0;
  private maxRings = 5;

  trigger(opts?: {
    strength?: number;
    paletteOverride?: FluxPaletteId;
    wobble?: boolean;
  }): void {
    const strength = Math.max(0.25, Math.min(1.1, opts?.strength ?? 0.78));
    this.rings.push({
      age: 0,
      life: 1450,
      strength,
      colorIndex: this.nextColorIdx++,
      paletteOverride: opts?.paletteOverride,
      wobble: Boolean(opts?.wobble),
    });
    while (this.rings.length > this.maxRings) {
      this.rings.shift();
    }
  }

  tick(dtMs: number): void {
    for (const r of this.rings) {
      r.age += dtMs;
    }
    this.rings = this.rings.filter((r) => r.age < r.life);
  }

  draw(ctx: CanvasRenderingContext2D, palette: PaletteState, time: number): void {
    if (this.rings.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    for (const ring of this.rings) {
      const t = ring.age / ring.life;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = 85 + eased * 355;
      const fade = (1 - t) * (1 - t);
      const strokeAlpha = fade * ring.strength * 0.24;
      const washAlpha = fade * ring.strength * 0.11;
      if (strokeAlpha < 0.004) continue;

      const hex = ring.paletteOverride
        ? FLUX_PALETTES[ring.paletteOverride].colors[
            ring.colorIndex % FLUX_PALETTES[ring.paletteOverride].colors.length
          ]
        : palette.colorAt(ring.colorIndex);

      const innerR = Math.max(1, radius * 0.62);
      const outerR = radius * 1.06;
      const grad = ctx.createRadialGradient(
        STAGE_CENTER,
        STAGE_CENTER,
        innerR,
        STAGE_CENTER,
        STAGE_CENTER,
        outerR,
      );
      grad.addColorStop(0, rgbaFromHex(hex, 0));
      grad.addColorStop(0.72, rgbaFromHex(hex, washAlpha));
      grad.addColorStop(1, rgbaFromHex(hex, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(STAGE_CENTER, STAGE_CENTER, outerR, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = rgbaFromHex(hex, strokeAlpha);
      ctx.lineWidth = 3 + (1 - t) * 11 * ring.strength;
      ctx.beginPath();
      if (ring.wobble) {
        const lobes = 5;
        const amp = radius * 0.042 * (1 - t);
        for (let i = 0; i <= 84; i++) {
          const a = (i / 84) * TAU;
          const r = radius + Math.sin(a * lobes + time * 2.8) * amp;
          const x = STAGE_CENTER + Math.cos(a) * r;
          const y = STAGE_CENTER + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      } else {
        ctx.arc(STAGE_CENTER, STAGE_CENTER, radius, 0, TAU);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  reset(): void {
    this.rings = [];
  }
}

interface OnsetPulseWave {
  age: number;
  life: number;
  strength: number;
  colorIndex: number;
}

/**
 * Brisk radial translucent Oklab ripple triggered on interaction or live financial events.
 */
export class OnsetPulseField {
  pulses: OnsetPulseWave[] = [];
  private nextColorIdx = 0;
  private maxPulses = 6;

  trigger(strength = 0.6): void {
    this.pulses.push({
      age: 0,
      life: 620,
      strength: Math.max(0.18, Math.min(1.1, strength)),
      colorIndex: this.nextColorIdx++,
    });
    while (this.pulses.length > this.maxPulses) {
      this.pulses.shift();
    }
  }

  tick(dtMs: number): void {
    for (const p of this.pulses) {
      p.age += dtMs;
    }
    this.pulses = this.pulses.filter((p) => p.age < p.life);
  }

  draw(ctx: CanvasRenderingContext2D, palette: PaletteState): void {
    if (this.pulses.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    for (const p of this.pulses) {
      const t = p.age / p.life;
      const eased = 1 - Math.pow(1 - t, 2.4);
      const alpha = (1 - t) * (1 - t) * p.strength * 0.22;
      if (alpha < 0.004) continue;

      const radius = 55 + eased * 320;
      const hex = palette.colorAt(p.colorIndex);
      const grad = ctx.createRadialGradient(
        STAGE_CENTER,
        STAGE_CENTER,
        radius * 0.38,
        STAGE_CENTER,
        STAGE_CENTER,
        radius,
      );
      grad.addColorStop(0, rgbaFromHex(hex, 0));
      grad.addColorStop(0.7, rgbaFromHex(hex, alpha));
      grad.addColorStop(1, rgbaFromHex(hex, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(STAGE_CENTER, STAGE_CENTER, radius, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  reset(): void {
    this.pulses = [];
  }
}

/**
 * Draws a whisper-soft ambient watercolor aura beneath the Flux Knot that fades
 * to zero well before the stage boundary so no rectangular edge ever appears.
 */
export function drawAmbientPorcelainWash(
  ctx: CanvasRenderingContext2D,
  palette: PaletteState,
  time: number,
  impulse: number,
): void {
  const c0 = palette.colorAt(0);
  const c1 = palette.colorAt(2);
  const driftX = Math.cos(time * 0.36) * 44;
  const driftY = Math.sin(time * 0.28) * 34;
  const boost = Math.min(0.055, impulse * 0.04);

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';

  const g1 = ctx.createRadialGradient(
    STAGE_CENTER - 45 + driftX,
    STAGE_CENTER - 25 + driftY,
    20,
    STAGE_CENTER - 45 + driftX,
    STAGE_CENTER - 25 + driftY,
    370,
  );
  g1.addColorStop(0, rgbaFromHex(c0, 0.095 + boost));
  g1.addColorStop(0.55, rgbaFromHex(c0, 0.035 + boost * 0.4));
  g1.addColorStop(1, rgbaFromHex(c0, 0));
  ctx.fillStyle = g1;
  ctx.beginPath();
  ctx.arc(STAGE_CENTER - 45 + driftX, STAGE_CENTER - 25 + driftY, 370, 0, TAU);
  ctx.fill();

  const g2 = ctx.createRadialGradient(
    STAGE_CENTER + 55 - driftX * 0.8,
    STAGE_CENTER + 35 - driftY * 0.8,
    18,
    STAGE_CENTER + 55 - driftX * 0.8,
    STAGE_CENTER + 35 - driftY * 0.8,
    340,
  );
  g2.addColorStop(0, rgbaFromHex(c1, 0.08 + boost));
  g2.addColorStop(0.55, rgbaFromHex(c1, 0.028 + boost * 0.35));
  g2.addColorStop(1, rgbaFromHex(c1, 0));
  ctx.fillStyle = g2;
  ctx.beginPath();
  ctx.arc(STAGE_CENTER + 55 - driftX * 0.8, STAGE_CENTER + 35 - driftY * 0.8, 340, 0, TAU);
  ctx.fill();

  ctx.restore();
}
