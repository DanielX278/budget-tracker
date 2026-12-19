/**
 * Unified Desktop <-> Mobile QR pairing contract (`budgettracker://pair`).
 *
 * Desktop generates a persistent `vaultId` + friendly `desktopLabel` and encodes
 * its active sync channel (`icloud` or `gdrive`) into a single QR code.
 * The iOS or Android companion scans it once, automatically opens the matching
 * 1-tap connect flow, and verifies `vaultId` against `vault/meta.json`.
 */

export type PairingSyncMode = 'icloud' | 'gdrive';

export interface PairingQrPayload {
  version: 1;
  vaultId: string;
  mode: PairingSyncMode;
  desktopLabel: string;
  folderName: string;
}

const VAULT_ID_KEY = 'budgetTracker_vaultId';
const DESKTOP_LABEL_KEY = 'budgetTracker_desktopLabel';

function generateVaultId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `vlt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  const bytes = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join('');
  return `vlt_${bytes}`;
}

export function detectDefaultDesktopLabel(): string {
  if (typeof navigator === 'undefined') return 'My Computer';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'Mac';
  if (ua.includes('win')) return 'Windows PC';
  if (ua.includes('linux')) return 'Linux PC';
  return 'My Computer';
}

export function isMacDesktop(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.userAgent.toLowerCase().includes('mac');
}

export function getOrCreateVaultId(): string {
  if (typeof localStorage === 'undefined') return generateVaultId();
  const existing = localStorage.getItem(VAULT_ID_KEY)?.trim();
  if (existing) return existing;
  const created = generateVaultId();
  localStorage.setItem(VAULT_ID_KEY, created);
  return created;
}

/**
 * Adopts an existing `vaultId` discovered in a reconnected folder's `vault/meta.json`
 * so a new browser or Mac stays paired with an already-linked phone automatically.
 */
export function adoptVaultId(vaultId: string): string {
  const cleaned = vaultId.trim();
  if (!cleaned) return getOrCreateVaultId();
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(VAULT_ID_KEY, cleaned);
  }
  return cleaned;
}

export function getDesktopLabel(): string {
  if (typeof localStorage === 'undefined') return detectDefaultDesktopLabel();
  const saved = localStorage.getItem(DESKTOP_LABEL_KEY)?.trim();
  return saved || detectDefaultDesktopLabel();
}

export function setDesktopLabel(label: string): string {
  const cleaned = label.trim().slice(0, 40) || detectDefaultDesktopLabel();
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(DESKTOP_LABEL_KEY, cleaned);
  }
  return cleaned;
}

const DEFAULT_PUBLIC_APP_URL = 'https://danielx278.github.io/budget-tracker/';

function resolvePublicCaptureBaseUrl(): string {
  const envUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL) || '';
  if (envUrl.trim()) {
    return `${envUrl.trim().replace(/\/+$/, '')}/`;
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (!isLocalhost) {
      const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      const normalizedBase = base.endsWith('/') ? base : `${base}/`;
      return `${window.location.origin}${normalizedBase}`;
    }
  }
  return DEFAULT_PUBLIC_APP_URL;
}

export function buildPairingQrUrl(options: {
  vaultId: string;
  mode: PairingSyncMode;
  desktopLabel?: string;
  folderName?: string;
}): string {
  const params = new URLSearchParams();
  params.set('v', '1');
  params.set('id', options.vaultId.trim());
  params.set('mode', options.mode);
  params.set('name', (options.desktopLabel?.trim() || detectDefaultDesktopLabel()).slice(0, 40));
  params.set('folder', (options.folderName?.trim() || 'Budget Tracker').slice(0, 80));
  return `budgettracker://pair?${params.toString()}`;
}

/**
 * Builds a universal HTTPS QR URL (`https://.../capture.html?pair=1&v=1&...`) that:
 * - Works when scanned with the phone's normal Camera app (tries opening the native
 *   `budgettracker://pair` app first; if not installed, stays in the Quick Capture PWA).
 * - Also parses cleanly inside the native iOS, Android, and PWA in-app QR scanners.
 */
export function buildUniversalPairingQrUrl(options: {
  vaultId: string;
  mode: PairingSyncMode;
  desktopLabel?: string;
  folderName?: string;
  baseUrl?: string;
}): string {
  const base = (options.baseUrl?.trim() || resolvePublicCaptureBaseUrl()).replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('pair', '1');
  params.set('v', '1');
  params.set('id', options.vaultId.trim());
  params.set('mode', options.mode);
  params.set('name', (options.desktopLabel?.trim() || detectDefaultDesktopLabel()).slice(0, 40));
  params.set('folder', (options.folderName?.trim() || 'Budget Tracker').slice(0, 80));
  return `${base}/capture.html?${params.toString()}`;
}

export function parsePairingQrUrl(raw: string): PairingQrPayload | null {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const isCustomScheme = lower.startsWith('budgettracker://pair');
  const isHttpCapture =
    (lower.startsWith('https://') || lower.startsWith('http://')) &&
    lower.includes('capture.html');
  if (!isCustomScheme && !isHttpCapture) return null;
  try {
    const url = new URL(trimmed);
    const id = url.searchParams.get('id')?.trim();
    const mode = url.searchParams.get('mode')?.trim();
    if (!id || (mode !== 'icloud' && mode !== 'gdrive')) return null;
    const desktopLabel = url.searchParams.get('name')?.trim() || 'My Computer';
    const folderName = url.searchParams.get('folder')?.trim() || 'Budget Tracker';
    return {
      version: 1,
      vaultId: id,
      mode,
      desktopLabel,
      folderName,
    };
  } catch {
    return null;
  }
}

/**
 * Extracts `vaultId` from a `capture_envelope: 1` JSON string if present.
 * Returns `null` for non-envelope payloads or legacy captures without `vaultId`.
 */
export function extractEnvelopeVaultId(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as { capture_envelope?: unknown; vaultId?: unknown };
    if (parsed.capture_envelope !== 1) return null;
    if (typeof parsed.vaultId === 'string' && parsed.vaultId.trim()) {
      return parsed.vaultId.trim();
    }
    return null;
  } catch {
    return null;
  }
}
