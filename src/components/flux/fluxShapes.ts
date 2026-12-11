/**
 * Brand-new geometric vector sculpture generators for the Flux Knot engine.
 * Every shape lives in a 0..1000 x 0..1000 viewBox with comfortable margin
 * (110..890) so multi-strand Bezier ribbons breathe cleanly without clipping.
 * Strictly geometric: zero faces, eyes, limbs, or clip-art characters.
 */

export interface FluxShapeDef {
  id: string;
  name: string;
  strokes: string[];
}

type Vec2 = [number, number];

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Converts a sampled polyline into a silky Catmull-Rom cubic Bezier SVG path.
 */
function smoothCurvePath(pts: Vec2[], closed = false): string {
  const n = pts.length;
  if (n < 2) return '';

  const get = (idx: number): Vec2 => {
    if (closed) {
      return pts[((idx % n) + n) % n];
    }
    return pts[clamp(idx, 0, n - 1)];
  };

  const segments = closed ? n : n - 1;
  const parts: string[] = [`M ${r1(pts[0][0])} ${r1(pts[0][1])}`];

  for (let i = 0; i < segments; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    parts.push(
      `C ${r1(c1x)} ${r1(c1y)} ${r1(c2x)} ${r1(c2y)} ${r1(p2[0])} ${r1(p2[1])}`,
    );
  }

  return parts.join(' ');
}

/**
 * Generates a tilted elliptical arc as a smooth cubic Bezier path.
 */
function tiltedArcPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  rotDeg = 0,
  steps = 28,
): string {
  const rot = rotDeg * DEG;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const isFullLoop = Math.abs(endDeg - startDeg) >= 359.5;
  const count = isFullLoop ? steps : steps + 1;
  const pts: Vec2[] = [];

  for (let i = 0; i < count; i++) {
    const t = isFullLoop ? i / steps : i / steps;
    const theta = (startDeg + (endDeg - startDeg) * t) * DEG;
    const lx = Math.cos(theta) * rx;
    const ly = Math.sin(theta) * ry;
    pts.push([cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR]);
  }
  return smoothCurvePath(pts, isFullLoop);
}

/**
 * Generates a Material-You superellipse (squircle / shield contour).
 */
function superellipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  exponent = 3.2,
  rotDeg = 0,
  steps = 36,
): string {
  const rot = rotDeg * DEG;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const p = 2 / exponent;
  const pts: Vec2[] = [];

  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * TAU;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const lx = Math.sign(ct) * Math.pow(Math.abs(ct), p) * rx;
    const ly = Math.sign(st) * Math.pow(Math.abs(st), p) * ry;
    pts.push([cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR]);
  }
  return smoothCurvePath(pts, true);
}

/**
 * Generates a sharp architectural polygon with subtle chamfered corners so
 * ribbon strokes turn cleanly without self-intersecting knots.
 */
function polygonRibbonPath(vertices: Vec2[], closed = true): string {
  if (vertices.length < 2) return '';
  const parts: string[] = [`M ${r1(vertices[0][0])} ${r1(vertices[0][1])}`];
  for (let i = 1; i < vertices.length; i++) {
    parts.push(`L ${r1(vertices[i][0])} ${r1(vertices[i][1])}`);
  }
  if (closed) {
    parts.push(`L ${r1(vertices[0][0])} ${r1(vertices[0][1])}`);
  }
  return parts.join(' ');
}

function rotatePoints(pts: Vec2[], cx: number, cy: number, deg: number): Vec2[] {
  const rad = deg * DEG;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return pts.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  });
}

// ---------------------------------------------------------------------------
// 1. Dashboard — Data-Shaped Runway Trajectory Sculpture
// ---------------------------------------------------------------------------

export function buildRunwayCurveShape(params: {
  currentCash: number;
  projectedCash: number;
  totalIncoming: number;
  totalOutgoing: number;
}): FluxShapeDef {
  const { currentCash, projectedCash, totalIncoming, totalOutgoing } = params;
  const scale = Math.max(
    Math.abs(currentCash),
    Math.abs(projectedCash),
    totalIncoming,
    totalOutgoing,
    1,
  );

  const deltaRatio = clamp((projectedCash - currentCash) / scale, -1, 1);
  const flowTotal = Math.max(1, totalIncoming + totalOutgoing);
  const inShare = clamp(totalIncoming / flowTotal, 0.12, 0.88);
  const isDeficit = projectedCash < 0;

  // Quantize ID so tiny float noise does not cause redundant re-morphs
  const qDelta = Math.round(deltaRatio * 20);
  const qIn = Math.round(inShare * 20);
  const id = `runway:${isDeficit ? 'def' : 'ok'}:${qDelta}:${qIn}`;

  // Starting elevation on left (x=140) and projected horizon elevation on right (x=855)
  const startY = clamp(560 + deltaRatio * 115, 360, 720);
  const endY = clamp(
    isDeficit ? 715 - deltaRatio * 40 : 455 - deltaRatio * 215,
    190,
    790,
  );
  const archLift = (inShare - 0.45) * 190;

  const strokes: string[] = [];

  // Two sleek sweeping trajectory curves (primary + harmonic momentum echo)
  const primaryPts: Vec2[] = [];
  const echoPts: Vec2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = 145 + u * 690;
    const s = u * u * (3 - 2 * u);
    const baseY = startY + (endY - startY) * s;
    const env = Math.sin(u * Math.PI);
    const lift = env * (-archLift * 0.55);
    const gentleWave = Math.sin(u * Math.PI * (isDeficit ? 1.8 : 1.0)) * (isDeficit ? 28 : 16) * env;

    primaryPts.push([x, clamp(baseY + lift + gentleWave, 165, 835)]);
    echoPts.push([x, clamp(baseY + lift * 0.72 + gentleWave * 0.65 + 74 * (0.55 + 0.45 * u), 185, 865)]);
  }
  strokes.push(smoothCurvePath(primaryPts, false));
  strokes.push(smoothCurvePath(echoPts, false));

  // Crisp directional apex chevron aligned to the trajectory's ending slope
  const tip = primaryPts[primaryPts.length - 1];
  const prev = primaryPts[primaryPts.length - 3];
  const slopeAngle = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const wingLen = 84;
  const spread = 0.62;
  const wing1: Vec2 = [
    tip[0] - Math.cos(slopeAngle - spread) * wingLen,
    tip[1] - Math.sin(slopeAngle - spread) * wingLen,
  ];
  const wing2: Vec2 = [
    tip[0] - Math.cos(slopeAngle + spread) * wingLen,
    tip[1] - Math.sin(slopeAngle + spread) * wingLen,
  ];
  strokes.push(polygonRibbonPath([wing1, tip, wing2], false));

  // Calm horizontal datum baseline anchoring starting cash level
  const datumY = clamp(startY + 42, 240, 810);
  strokes.push(
    smoothCurvePath(
      [
        [155, datumY],
        [500, datumY - 8],
        [835, datumY],
      ],
      false,
    ),
  );

  return {
    id,
    name: isDeficit ? 'Runway Inflection' : 'Runway Trajectory',
    strokes,
  };
}

// ---------------------------------------------------------------------------
// 2. Transactions — Triage Signal Knot & Inbox-Zero Harmonic Bloom
// ---------------------------------------------------------------------------

export function buildTriagePulseShape(pendingCount: number): FluxShapeDef {
  const count = Math.max(1, Math.min(12, Math.round(pendingCount)));
  const petals = count <= 2 ? 3 : count <= 5 ? 4 : 5;
  const strokes: string[] = [];

  // Primary continuous closed star-knot contour (strands circulate continuously along it)
  const knotPts: Vec2[] = [];
  const steps = 64;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * TAU;
    const rMod = 1 + 0.24 * Math.cos(petals * t);
    const x = 500 + Math.cos(t) * 268 * rMod;
    const y = 500 + Math.sin(t) * 242 * rMod;
    knotPts.push([x, y]);
  }
  strokes.push(smoothCurvePath(knotPts, true));

  // Counter-rotating tilted orbital ring
  strokes.push(tiltedArcPath(500, 500, 355, 190, 0, 360, -24, 40));

  // Clean inner focal ring
  strokes.push(tiltedArcPath(500, 500, 108, 108, 0, 360, 0, 28));

  return {
    id: `triage:${count}`,
    name: `Triage Pulse (${count})`,
    strokes,
  };
}

export function buildPrismBloomShape(): FluxShapeDef {
  const strokes: string[] = [];

  // Serene interlocking 3-loop harmonic rosette (closed loops for calm counter-circulation)
  strokes.push(tiltedArcPath(500, 500, 335, 148, 0, 360, -30, 40));
  strokes.push(tiltedArcPath(500, 500, 335, 148, 0, 360, 30, 40));
  strokes.push(tiltedArcPath(500, 500, 225, 225, 0, 360, 0, 36));

  return {
    id: 'prism-bloom',
    name: 'Radiant Prism Bloom',
    strokes,
  };
}

// ---------------------------------------------------------------------------
// 3. Projects & Wishlists — Clean Sculptural Geometric Identities (2-4 strokes)
// ---------------------------------------------------------------------------

function buildWishlistConstellation(): FluxShapeDef {
  const strokes: string[] = [];

  // Bold 4-point concave celestial star loop
  const starPts: Vec2[] = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * TAU;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const x = 500 + Math.sign(ct) * Math.pow(Math.abs(ct), 1.55) * 320;
    const y = 500 + Math.sign(st) * Math.pow(Math.abs(st), 1.55) * 320;
    starPts.push([x, y]);
  }
  strokes.push(smoothCurvePath(starPts, true));

  // Single tilted astrolabe orbit circulating around the star
  strokes.push(tiltedArcPath(500, 500, 365, 155, 0, 360, -24, 38));

  return {
    id: 'project:wishlist-constellation',
    name: 'Wishlist Constellation',
    strokes,
  };
}

function buildVoyageCompass(progressPct: number): FluxShapeDef {
  const tilt = -22 + clamp(progressPct, 0, 100) * 0.08;
  const strokes: string[] = [
    // Outer meridian globe loop
    tiltedArcPath(500, 500, 310, 310, 0, 360, 0, 40),
    // Tilted equatorial orbit loop
    tiltedArcPath(500, 500, 325, 138, 0, 360, tilt, 38),
    // Sweeping parabolic voyage flight ribbon
    smoothCurvePath(
      [
        [155, 650],
        [315, 425],
        [525, 275],
        [720, 265],
        [850, 370],
      ],
      false,
    ),
  ];

  return {
    id: `project:voyage:${Math.round(progressPct / 10)}`,
    name: 'Voyage Compass',
    strokes,
  };
}

function buildArchitecturalPrism(progressPct: number): FluxShapeDef {
  const lift = clamp(progressPct, 0, 100) * 0.4;
  const strokes: string[] = [
    // Clean modernist pavilion silhouette (closed loop)
    polygonRibbonPath(
      [
        [205, 525],
        [500, 225 - lift * 0.35],
        [795, 525],
        [795, 745],
        [205, 745],
      ],
      true,
    ),
    // Graceful inner golden-ratio archway
    smoothCurvePath(
      [
        [375, 745],
        [375, 535],
        [415, 430],
        [500, 390],
        [585, 430],
        [625, 535],
        [625, 745],
      ],
      false,
    ),
    // Calm cantilevered horizon deck
    smoothCurvePath(
      [
        [145, 795],
        [500, 782],
        [855, 795],
      ],
      false,
    ),
  ];

  return {
    id: `project:architecture:${Math.round(progressPct / 10)}`,
    name: 'Architectural Prism',
    strokes,
  };
}

function buildVelocityTorus(progressPct: number): FluxShapeDef {
  const lean = -14 + clamp(progressPct, 0, 100) * 0.08;
  const strokes: string[] = [
    // Twin circulating harmonic wheel loops
    tiltedArcPath(325, 595, 135, 135, 0, 360, 0, 32),
    tiltedArcPath(680, 595, 135, 135, 0, 360, 0, 32),
    // Aerodynamic streamline canopy curve
    smoothCurvePath(
      [
        [145, 555],
        [285, 360],
        [515, 310],
        [740, 370],
        [865, 530],
      ],
      false,
    ),
    // Subtle trailing speed arc
    tiltedArcPath(500, 490, 360, 135, 195, 345, lean, 24),
  ];

  return {
    id: `project:velocity:${Math.round(progressPct / 10)}`,
    name: 'Kinetic Streamline',
    strokes,
  };
}

function buildHarmonicOscillator(progressPct: number): FluxShapeDef {
  const freq = 2 + clamp(progressPct, 0, 100) * 0.014;
  const wave1: Vec2[] = [];
  const wave2: Vec2[] = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    const x = 165 + u * 670;
    const env = Math.sin(u * Math.PI);
    wave1.push([x, 500 - Math.sin(u * Math.PI * freq) * 145 * env]);
    wave2.push([x, 500 + Math.cos(u * Math.PI * freq) * 115 * env]);
  }

  const strokes: string[] = [
    // Clean outer squircle resonance frame (closed loop)
    superellipsePath(500, 500, 325, 295, 3.2, 0, 40),
    smoothCurvePath(wave1, false),
    smoothCurvePath(wave2, false),
  ];

  return {
    id: `project:oscillator:${Math.round(progressPct / 10)}`,
    name: 'Harmonic Prism',
    strokes,
  };
}

function buildMobiusRings(progressPct: number): FluxShapeDef {
  const spread = 78 + clamp(progressPct, 0, 100) * 0.2;
  const strokes: string[] = [
    tiltedArcPath(500 - spread, 500, 215, 190, 0, 360, -22, 36),
    tiltedArcPath(500 + spread, 500, 215, 190, 0, 360, 22, 36),
    // Figure-eight lemniscate threading both rings
    (() => {
      const pts: Vec2[] = [];
      for (let i = 0; i < 44; i++) {
        const t = (i / 44) * TAU;
        const denom = 1 + Math.sin(t) * Math.sin(t);
        const x = 500 + (330 * Math.cos(t)) / denom;
        const y = 500 + (265 * Math.sin(t) * Math.cos(t)) / denom;
        pts.push([x, y]);
      }
      return smoothCurvePath(pts, true);
    })(),
  ];

  return {
    id: `project:mobius:${Math.round(progressPct / 10)}`,
    name: 'Interlocking Torus',
    strokes,
  };
}

function buildOrigamiEnvelope(seed: number, progressPct: number): FluxShapeDef {
  const tilt = ((seed % 15) - 7) * 1.1;
  const sweep = clamp(progressPct, 25, 100) * 3.1;

  const basePts = (pts: Vec2[]): Vec2[] => rotatePoints(pts, 500, 500, tilt);

  const strokes: string[] = [
    // Clean outer rounded envelope contour (closed loop)
    superellipsePath(500, 500, 310, 220, 4.0, tilt, 40),
    // Bold geometric fold chevron
    polygonRibbonPath(
      basePts([
        [215, 345],
        [500, 545],
        [785, 345],
      ]),
      false,
    ),
    // Sweeping outer progress arc
    tiltedArcPath(500, 500, 382, 295, -135, -135 + sweep, tilt * 0.5, 30),
  ];

  return {
    id: `project:envelope:${seed % 97}:${Math.round(progressPct / 10)}`,
    name: 'Origami Envelope',
    strokes,
  };
}

export function buildProjectSculptureShape(opts: {
  name?: string;
  isWishlist?: boolean;
  progressPct?: number;
}): FluxShapeDef {
  const progress = clamp(opts.progressPct ?? 45, 0, 100);
  if (opts.isWishlist) {
    return buildWishlistConstellation();
  }

  const label = (opts.name ?? '').trim().toLowerCase();

  if (
    /(travel|trip|voyage|flight|vacation|holiday|japan|italy|paris|london|beach|sea|cruise|mountain|hike|ski|tour|camp)/.test(
      label,
    )
  ) {
    return buildVoyageCompass(progress);
  }

  if (
    /(home|house|apart|flat|rent|reno|furnit|kitchen|garden|studio|office|build|decor|move|interior)/.test(
      label,
    )
  ) {
    return buildArchitecturalPrism(progress);
  }

  if (/(car|auto|bike|moto|vehicle|train|commute|tesla|drive|wheel|van)/.test(label)) {
    return buildVelocityTorus(progress);
  }

  if (
    /(tech|laptop|mac|phone|camera|audio|synth|music|gear|setup|pc|watch|workstation|server)/.test(
      label,
    )
  ) {
    return buildHarmonicOscillator(progress);
  }

  if (/(wedding|ring|gift|family|baby|anniversary|birthday|party|event|celebrat)/.test(label)) {
    return buildMobiusRings(progress);
  }

  const seed = hashString(label || 'envelope');
  return buildOrigamiEnvelope(seed, progress);
}

// ---------------------------------------------------------------------------
// 4. Modernist Single-Stroke Vector Font & Monogram Tracer
// ---------------------------------------------------------------------------

/**
 * Normalized 0..1 x 0..1 modernist geometric strokes for uppercase letters, digits,
 * and major currency symbols. Guarantees silky Bezier ribbons everywhere (no jagged
 * scanline pixel traces and 100% deterministic in headless tests).
 */
const GLYPH_STROKES: Record<string, Vec2[][]> = {
  A: [
    [
      [0.12, 0.94],
      [0.5, 0.08],
      [0.88, 0.94],
    ],
    [
      [0.25, 0.64],
      [0.75, 0.64],
    ],
  ],
  B: [
    [
      [0.2, 0.94],
      [0.2, 0.08],
      [0.62, 0.08],
      [0.78, 0.2],
      [0.76, 0.39],
      [0.58, 0.49],
      [0.2, 0.49],
    ],
    [
      [0.56, 0.49],
      [0.82, 0.6],
      [0.82, 0.82],
      [0.62, 0.94],
      [0.2, 0.94],
    ],
  ],
  C: [
    [
      [0.84, 0.26],
      [0.66, 0.09],
      [0.4, 0.09],
      [0.18, 0.28],
      [0.14, 0.51],
      [0.18, 0.74],
      [0.4, 0.93],
      [0.66, 0.93],
      [0.84, 0.76],
    ],
  ],
  D: [
    [
      [0.18, 0.94],
      [0.18, 0.08],
      [0.52, 0.08],
      [0.78, 0.24],
      [0.86, 0.51],
      [0.78, 0.78],
      [0.52, 0.94],
      [0.18, 0.94],
    ],
  ],
  E: [
    [
      [0.8, 0.08],
      [0.2, 0.08],
      [0.2, 0.94],
      [0.82, 0.94],
    ],
    [
      [0.2, 0.5],
      [0.68, 0.5],
    ],
  ],
  F: [
    [
      [0.82, 0.08],
      [0.22, 0.08],
      [0.22, 0.94],
    ],
    [
      [0.22, 0.5],
      [0.68, 0.5],
    ],
  ],
  G: [
    [
      [0.83, 0.25],
      [0.64, 0.09],
      [0.38, 0.09],
      [0.17, 0.28],
      [0.14, 0.52],
      [0.18, 0.76],
      [0.4, 0.93],
      [0.7, 0.92],
      [0.84, 0.75],
      [0.84, 0.54],
      [0.54, 0.54],
    ],
  ],
  H: [
    [
      [0.18, 0.08],
      [0.18, 0.94],
    ],
    [
      [0.82, 0.08],
      [0.82, 0.94],
    ],
    [
      [0.18, 0.5],
      [0.82, 0.5],
    ],
  ],
  I: [
    [
      [0.5, 0.08],
      [0.5, 0.94],
    ],
    [
      [0.28, 0.08],
      [0.72, 0.08],
    ],
    [
      [0.28, 0.94],
      [0.72, 0.94],
    ],
  ],
  J: [
    [
      [0.74, 0.08],
      [0.74, 0.68],
      [0.64, 0.88],
      [0.44, 0.94],
      [0.24, 0.84],
      [0.18, 0.68],
    ],
  ],
  K: [
    [
      [0.2, 0.08],
      [0.2, 0.94],
    ],
    [
      [0.82, 0.08],
      [0.24, 0.52],
      [0.84, 0.94],
    ],
  ],
  L: [
    [
      [0.22, 0.08],
      [0.22, 0.94],
      [0.82, 0.94],
    ],
  ],
  M: [
    [
      [0.14, 0.94],
      [0.14, 0.08],
      [0.5, 0.58],
      [0.86, 0.08],
      [0.86, 0.94],
    ],
  ],
  N: [
    [
      [0.18, 0.94],
      [0.18, 0.08],
      [0.82, 0.94],
      [0.82, 0.08],
    ],
  ],
  O: [
    [
      [0.5, 0.08],
      [0.78, 0.2],
      [0.86, 0.51],
      [0.78, 0.82],
      [0.5, 0.94],
      [0.22, 0.82],
      [0.14, 0.51],
      [0.22, 0.2],
      [0.5, 0.08],
    ],
  ],
  P: [
    [
      [0.2, 0.94],
      [0.2, 0.08],
      [0.6, 0.08],
      [0.82, 0.2],
      [0.82, 0.42],
      [0.6, 0.54],
      [0.2, 0.54],
    ],
  ],
  Q: [
    [
      [0.5, 0.08],
      [0.78, 0.2],
      [0.86, 0.5],
      [0.78, 0.8],
      [0.5, 0.92],
      [0.22, 0.8],
      [0.14, 0.5],
      [0.22, 0.2],
      [0.5, 0.08],
    ],
    [
      [0.58, 0.68],
      [0.88, 0.96],
    ],
  ],
  R: [
    [
      [0.2, 0.94],
      [0.2, 0.08],
      [0.6, 0.08],
      [0.8, 0.2],
      [0.8, 0.42],
      [0.6, 0.54],
      [0.2, 0.54],
    ],
    [
      [0.52, 0.54],
      [0.84, 0.94],
    ],
  ],
  S: [
    [
      [0.8, 0.22],
      [0.62, 0.08],
      [0.36, 0.09],
      [0.2, 0.24],
      [0.24, 0.42],
      [0.52, 0.51],
      [0.78, 0.61],
      [0.82, 0.8],
      [0.62, 0.94],
      [0.34, 0.93],
      [0.18, 0.78],
    ],
  ],
  T: [
    [
      [0.14, 0.08],
      [0.86, 0.08],
    ],
    [
      [0.5, 0.08],
      [0.5, 0.94],
    ],
  ],
  U: [
    [
      [0.18, 0.08],
      [0.18, 0.66],
      [0.3, 0.88],
      [0.5, 0.94],
      [0.7, 0.88],
      [0.82, 0.66],
      [0.82, 0.08],
    ],
  ],
  V: [
    [
      [0.14, 0.08],
      [0.5, 0.94],
      [0.86, 0.08],
    ],
  ],
  W: [
    [
      [0.1, 0.08],
      [0.28, 0.94],
      [0.5, 0.42],
      [0.72, 0.94],
      [0.9, 0.08],
    ],
  ],
  X: [
    [
      [0.16, 0.08],
      [0.84, 0.94],
    ],
    [
      [0.84, 0.08],
      [0.16, 0.94],
    ],
  ],
  Y: [
    [
      [0.14, 0.08],
      [0.5, 0.5],
      [0.86, 0.08],
    ],
    [
      [0.5, 0.5],
      [0.5, 0.94],
    ],
  ],
  Z: [
    [
      [0.16, 0.08],
      [0.84, 0.08],
      [0.16, 0.94],
      [0.84, 0.94],
    ],
  ],
  '€': [
    [
      [0.84, 0.24],
      [0.64, 0.09],
      [0.38, 0.11],
      [0.22, 0.3],
      [0.18, 0.51],
      [0.22, 0.72],
      [0.38, 0.91],
      [0.64, 0.93],
      [0.84, 0.78],
    ],
    [
      [0.08, 0.41],
      [0.68, 0.41],
    ],
    [
      [0.08, 0.61],
      [0.62, 0.61],
    ],
  ],
  $: [
    [
      [0.78, 0.24],
      [0.6, 0.12],
      [0.36, 0.14],
      [0.22, 0.29],
      [0.27, 0.45],
      [0.52, 0.52],
      [0.76, 0.6],
      [0.8, 0.77],
      [0.62, 0.9],
      [0.36, 0.89],
      [0.2, 0.76],
    ],
    [
      [0.5, 0.02],
      [0.5, 0.98],
    ],
  ],
  '£': [
    [
      [0.8, 0.22],
      [0.65, 0.09],
      [0.44, 0.11],
      [0.34, 0.28],
      [0.35, 0.62],
      [0.2, 0.92],
      [0.84, 0.92],
    ],
    [
      [0.16, 0.52],
      [0.66, 0.52],
    ],
  ],
  '¥': [
    [
      [0.16, 0.08],
      [0.5, 0.5],
      [0.84, 0.08],
    ],
    [
      [0.5, 0.5],
      [0.5, 0.94],
    ],
    [
      [0.22, 0.58],
      [0.78, 0.58],
    ],
    [
      [0.22, 0.75],
      [0.78, 0.75],
    ],
  ],
  '0': [
    [
      [0.5, 0.08],
      [0.76, 0.22],
      [0.82, 0.51],
      [0.76, 0.8],
      [0.5, 0.94],
      [0.24, 0.8],
      [0.18, 0.51],
      [0.24, 0.22],
      [0.5, 0.08],
    ],
  ],
  '1': [
    [
      [0.3, 0.24],
      [0.52, 0.08],
      [0.52, 0.94],
    ],
    [
      [0.28, 0.94],
      [0.76, 0.94],
    ],
  ],
  '2': [
    [
      [0.2, 0.26],
      [0.36, 0.1],
      [0.64, 0.1],
      [0.8, 0.26],
      [0.76, 0.48],
      [0.2, 0.94],
      [0.82, 0.94],
    ],
  ],
  '3': [
    [
      [0.22, 0.2],
      [0.48, 0.09],
      [0.76, 0.2],
      [0.74, 0.42],
      [0.46, 0.5],
      [0.78, 0.62],
      [0.76, 0.84],
      [0.48, 0.94],
      [0.2, 0.82],
    ],
  ],
  '4': [
    [
      [0.7, 0.94],
      [0.7, 0.08],
      [0.18, 0.66],
      [0.84, 0.66],
    ],
  ],
  '5': [
    [
      [0.78, 0.09],
      [0.26, 0.09],
      [0.22, 0.46],
      [0.54, 0.42],
      [0.8, 0.56],
      [0.78, 0.82],
      [0.5, 0.94],
      [0.2, 0.82],
    ],
  ],
  '6': [
    [
      [0.76, 0.18],
      [0.48, 0.09],
      [0.22, 0.3],
      [0.18, 0.66],
      [0.32, 0.88],
      [0.56, 0.94],
      [0.78, 0.8],
      [0.78, 0.58],
      [0.54, 0.46],
      [0.22, 0.58],
    ],
  ],
  '7': [
    [
      [0.18, 0.09],
      [0.82, 0.09],
      [0.38, 0.94],
    ],
  ],
  '8': [
    [
      [0.5, 0.48],
      [0.24, 0.34],
      [0.26, 0.16],
      [0.5, 0.08],
      [0.74, 0.16],
      [0.76, 0.34],
      [0.5, 0.48],
      [0.2, 0.64],
      [0.22, 0.85],
      [0.5, 0.94],
      [0.78, 0.85],
      [0.8, 0.64],
      [0.5, 0.48],
    ],
  ],
  '9': [
    [
      [0.78, 0.42],
      [0.5, 0.54],
      [0.22, 0.42],
      [0.22, 0.2],
      [0.48, 0.08],
      [0.76, 0.22],
      [0.8, 0.56],
      [0.64, 0.86],
      [0.34, 0.94],
    ],
  ],
};

function layoutGlyphStrokes(
  chars: string[],
  centerX: number,
  centerY: number,
  glyphHeight: number,
): string[] {
  const validChars = chars.filter((ch) => Boolean(GLYPH_STROKES[ch]));
  if (validChars.length === 0) return [];

  const glyphWidth = glyphHeight * 0.72;
  const gap = glyphHeight * 0.18;
  const totalWidth = validChars.length * glyphWidth + (validChars.length - 1) * gap;
  const startX = centerX - totalWidth / 2;
  const startY = centerY - glyphHeight / 2;

  const strokes: string[] = [];
  for (let idx = 0; idx < validChars.length; idx++) {
    const glyph = GLYPH_STROKES[validChars[idx]];
    const ox = startX + idx * (glyphWidth + gap);
    for (const poly of glyph) {
      const pts: Vec2[] = poly.map(([nx, ny]) => [ox + nx * glyphWidth, startY + ny * glyphHeight]);
      strokes.push(pts.length <= 3 ? polygonRibbonPath(pts, false) : smoothCurvePath(pts, false));
    }
  }
  return strokes;
}

export function traceMonogramStrokes(text: string): FluxShapeDef | null {
  const clean = text.trim().toUpperCase();
  if (!clean) return null;

  // Preserve currency symbols or up to 4 alphanumeric monogram characters
  const chars = Array.from(clean)
    .filter((ch) => Boolean(GLYPH_STROKES[ch]))
    .slice(0, 4);

  if (chars.length === 0) {
    return null;
  }

  const glyphHeight = chars.length === 1 ? 370 : chars.length === 2 ? 290 : chars.length === 3 ? 225 : 185;
  const strokes = layoutGlyphStrokes(chars, 500, 500, glyphHeight);

  // Frame the monogram with two subtle geometric atelier orbital arcs
  strokes.push(tiltedArcPath(500, 500, 388, 285, -145, -25, -10, 22));
  strokes.push(tiltedArcPath(500, 500, 388, 285, 35, 155, -10, 22));

  return {
    id: `monogram:${chars.join('')}`,
    name: `Monogram ${chars.join('')}`,
    strokes,
  };
}

// ---------------------------------------------------------------------------
// 5. Accounts — Proportional Concentric Currency Orbits & Base Ticker Glyph
// ---------------------------------------------------------------------------

const CURRENCY_GLYPH_MAP: Record<string, string[]> = {
  EUR: ['€'],
  USD: ['$'],
  GBP: ['£'],
  JPY: ['¥'],
  CNY: ['¥'],
  CHF: ['C', 'H', 'F'],
  CAD: ['C', '$'],
  AUD: ['A', '$'],
};

export function buildCurrencyOrbitShape(
  baseCurrency: string,
  currencyShares?: Array<{ currency: string; share: number }>,
): FluxShapeDef {
  const code = (baseCurrency || 'CHF').trim().toUpperCase().slice(0, 3);
  const glyphChars = CURRENCY_GLYPH_MAP[code] ?? Array.from(code);
  const glyphHeight = glyphChars.length === 1 ? 285 : glyphChars.length === 2 ? 220 : 175;

  const strokes: string[] = layoutGlyphStrokes(glyphChars, 500, 500, glyphHeight);

  const validShares = (currencyShares ?? [])
    .filter((s) => Number.isFinite(s.share) && s.share > 0.04)
    .slice(0, 3);

  const shareKey = validShares
    .map((s) => `${s.currency}:${Math.round(s.share * 100)}`)
    .join(',');

  // Keep the orbital framing crisp and uncluttered: 1 circulating outer ring + optional proportional secondary ring
  strokes.push(tiltedArcPath(500, 500, 355, 305, 0, 360, -10, 40));

  if (validShares.length > 1) {
    const total = validShares.reduce((acc, s) => acc + s.share, 0) || 1;
    const secondary = validShares[1];
    const sweepDeg = clamp((secondary.share / total) * 340, 80, 290);
    strokes.push(tiltedArcPath(500, 500, 285, 250, -110, -110 + sweepDeg, 14, 30));
  } else {
    strokes.push(tiltedArcPath(500, 500, 275, 255, 0, 360, 12, 34));
  }

  return {
    id: `currency-orbit:${code}:${shareKey || 'default'}`,
    name: `${code} Currency Orbit`,
    strokes,
  };
}

// ---------------------------------------------------------------------------
// 6. Full-Screen 5-Step Onboarding Sculptures (Clean 3-4 Stroke Identities)
// ---------------------------------------------------------------------------

function createVaultTorusShape(): FluxShapeDef {
  // Clean 3-ring woven torus dome symbolizing local-first vault privacy
  const strokes: string[] = [
    tiltedArcPath(500, 500, 330, 155, 0, 360, -30, 38),
    tiltedArcPath(500, 500, 330, 155, 0, 360, 30, 38),
    tiltedArcPath(500, 500, 330, 155, 0, 360, 90, 38),
    tiltedArcPath(500, 500, 130, 130, 0, 360, 0, 28),
  ];

  return {
    id: 'onboarding:vault-torus',
    name: 'Local Vault Torus',
    strokes,
  };
}

function createLiquidityWaveShape(): FluxShapeDef {
  const strokes: string[] = [];
  for (let k = 0; k < 3; k++) {
    const pts: Vec2[] = [];
    const offset = (k - 1) * 68;
    for (let i = 0; i <= 22; i++) {
      const u = i / 22;
      const x = 140 + u * 710;
      const rise = 660 - u * 320;
      const wave = Math.sin(u * Math.PI * 1.4 + k * 0.45) * 42 * Math.sin(u * Math.PI);
      pts.push([x, clamp(rise + offset * (0.45 + 0.55 * u) + wave, 155, 845)]);
    }
    strokes.push(smoothCurvePath(pts, false));
  }

  return {
    id: 'onboarding:liquidity-wave',
    name: 'Liquidity Wave',
    strokes,
  };
}

function createCadenceRingsShape(): FluxShapeDef {
  // Concentric rhythmic rings & sweeping harmonic time wave
  const strokes: string[] = [
    tiltedArcPath(500, 500, 340, 340, 0, 360, 0, 40),
    tiltedArcPath(500, 500, 210, 210, 0, 360, 0, 34),
  ];

  const waveA: Vec2[] = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    const x = 135 + u * 730;
    const env = Math.sin(u * Math.PI);
    waveA.push([x, 500 - Math.sin(u * Math.PI * 3) * 120 * env]);
  }
  strokes.push(smoothCurvePath(waveA, false));

  return {
    id: 'onboarding:cadence-rings',
    name: 'Cadence Rings',
    strokes,
  };
}

function createEnvelopeShieldShape(): FluxShapeDef {
  // Clean protective superellipse shield enclosing an origami envelope fold
  const strokes: string[] = [
    superellipsePath(500, 500, 345, 290, 3.6, 0, 40),
    polygonRibbonPath(
      [
        [225, 375],
        [500, 565],
        [775, 375],
      ],
      false,
    ),
    tiltedArcPath(500, 500, 120, 120, 0, 360, 0, 28),
  ];

  return {
    id: 'onboarding:envelope-shield',
    name: 'Envelope Shield',
    strokes,
  };
}

function createSignalArcsShape(): FluxShapeDef {
  // Twin geometric nodes connected by bidirectional P2P sync arcs
  const strokes: string[] = [
    superellipsePath(245, 500, 76, 132, 3.6, 0, 30),
    superellipsePath(745, 500, 118, 118, 3.2, 0, 32),
    smoothCurvePath(
      [
        [330, 425],
        [445, 325],
        [555, 325],
        [635, 415],
      ],
      false,
    ),
    smoothCurvePath(
      [
        [635, 585],
        [555, 675],
        [445, 675],
        [330, 575],
      ],
      false,
    ),
  ];

  return {
    id: 'onboarding:signal-arcs',
    name: 'Sync Signal Arcs',
    strokes,
  };
}

export const ONBOARDING_SHAPES = {
  vaultTorus: createVaultTorusShape(),
  liquidityWave: createLiquidityWaveShape(),
  cadenceRings: createCadenceRingsShape(),
  envelopeShield: createEnvelopeShieldShape(),
  signalArcs: createSignalArcsShape(),
};
