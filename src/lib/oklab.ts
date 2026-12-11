/**
 * Oklab color space utilities and Material-You light-canvas Flux Knot palettes.
 *
 * All palette crossfades interpolate in perceptual Oklab (L, a, b) rather than
 * sRGB so mid-transition blends retain chroma and optical clarity against the
 * warm-porcelain (#FCFCFA) canvas without muddy gray dips.
 */

export type FluxPaletteId = 'portfolio' | 'ocean' | 'forest' | 'sunset' | 'ember';

export interface FluxPaletteDef {
  id: FluxPaletteId;
  label: string;
  description: string;
  colors: readonly string[];
}

export const FLUX_PALETTES: Record<FluxPaletteId, FluxPaletteDef> = {
  portfolio: {
    id: 'portfolio',
    label: 'Portfolio',
    description: 'Orchid magenta, solar marigold, and cobalt ink',
    colors: ['#A82CC2', '#D99B00', '#246BCE'],
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean',
    description: 'Deep marine, cerulean, tidal teal, and seafoam',
    colors: ['#006BA6', '#0096C7', '#2EC4B6', '#38A3A5'],
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    description: 'Alpine pine, jade, leaf emerald, and deep teal',
    colors: ['#1B6B4A', '#2D9B6E', '#52B788', '#0F766E'],
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    description: 'Vermilion, tangerine, warm saffron, and terracotta',
    colors: ['#E03E41', '#E87A1E', '#D4A00F', '#C2410C'],
  },
  ember: {
    id: 'ember',
    label: 'Ember',
    description: 'Crimson, flame, amber ochre, and garnet',
    colors: ['#B81424', '#E55322', '#D98A16', '#9F1239'],
  },
};

export const FLUX_PALETTE_IDS: readonly FluxPaletteId[] = [
  'portfolio',
  'ocean',
  'forest',
  'sunset',
  'ember',
] as const;

function paletteColors(id: FluxPaletteId): readonly string[] {
  return (FLUX_PALETTES[id] ?? FLUX_PALETTES.portfolio).colors;
}

// ─── Color space math (Björn Ottosson Oklab) ────────────────────────────────

export function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.slice(0, 6);
  const parsed = Number.parseInt(full, 16);
  if (Number.isNaN(parsed)) return [22, 24, 29];
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v: number): number {
  const clamped = Math.max(0, v);
  const c =
    clamped <= 0.0031308
      ? clamped * 12.92
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(1, c)) * 255);
}

export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function oklabToHex(L: number, a: number, b: number): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = linearToSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);

  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

const oklabCache = new Map<string, [number, number, number]>();

function oklabOf(hex: string): [number, number, number] {
  const key = hex.toLowerCase();
  let cached = oklabCache.get(key);
  if (!cached) {
    const [r, g, b] = hexToRgb(key);
    cached = rgbToOklab(r, g, b);
    oklabCache.set(key, cached);
  }
  return cached;
}

export function mixColors(hexA: string, hexB: string, t: number): string {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = oklabOf(hexA);
  const b = oklabOf(hexB);
  return oklabToHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

/** Rotate hue in Oklab's (a, b) chroma plane by `radians`. */
export function shiftHue(hex: string, radians: number): string {
  if (!radians) return hex;
  const [L, a, b] = oklabOf(hex);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return oklabToHex(L, a * cos - b * sin, a * sin + b * cos);
}

// ─── Stateful Palette Crossfader ────────────────────────────────────────────

export class PaletteState {
  currentId: FluxPaletteId;
  targetId: FluxPaletteId;
  mix: number;
  durationMs: number;
  hueShift: number;

  private _cache = new Map<number, string>();
  private _cacheKey = '';

  constructor(id: FluxPaletteId = 'portfolio') {
    const safeId: FluxPaletteId = id in FLUX_PALETTES ? id : 'portfolio';
    this.currentId = safeId;
    this.targetId = safeId;
    this.mix = 1;
    this.durationMs = 700;
    this.hueShift = 0;
  }

  /** Begin an Oklab crossfade. Re-requesting the active target palette is a no-op. */
  setPalette(id: FluxPaletteId, durationMs = 700): boolean {
    if (!(id in FLUX_PALETTES) || id === this.targetId) return false;
    this.currentId = this.mix >= 1 ? this.targetId : this.currentId;
    this.targetId = id;
    this.mix = 0;
    this.durationMs = Math.max(1, durationMs);
    return true;
  }

  tick(dtMs: number): void {
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + Math.max(0, dtMs) / this.durationMs);
      if (this.mix >= 1) {
        this.currentId = this.targetId;
      }
    }
  }

  get transitioning(): boolean {
    return this.mix < 1;
  }

  /**
   * Returns the Oklab-blended hex color for strand `index`.
   * Memoized per (currentId, targetId, mix, hueShift) snapshot to keep 60fps SVG
   * updates allocation-light.
   */
  colorAt(index: number): string {
    const key = `${this.currentId}|${this.targetId}|${this.mix.toFixed(3)}|${this.hueShift.toFixed(3)}`;
    if (key !== this._cacheKey) {
      this._cache.clear();
      this._cacheKey = key;
    }

    const normalizedIndex = Math.abs(Math.floor(index));
    const hit = this._cache.get(normalizedIndex);
    if (hit !== undefined) return hit;

    const from = paletteColors(this.currentId);
    const to = paletteColors(this.targetId);
    const a = from[normalizedIndex % from.length];
    const b = to[normalizedIndex % to.length];
    let color = this.mix >= 1 ? b : mixColors(a, b, this.mix);
    if (this.hueShift) {
      color = shiftHue(color, this.hueShift);
    }

    this._cache.set(normalizedIndex, color);
    return color;
  }
}
