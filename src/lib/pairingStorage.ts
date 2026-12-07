/**
 * Zero-dependency pairing storage & URL helpers.
 * Kept completely separate from PeerJS / SQLite / desktop code so the mobile
 * companion boot path loads in milliseconds.
 */
import type { Currency } from './types';

export interface PairingConfig {
  pairId: string;
  secret: string;
}

export interface SyncedAccountSummary {
  id: string;
  name: string;
  currency: Currency;
  balance?: number;
  balanceInBase?: number;
  excludeFromProjection?: boolean;
}

export interface DesktopSyncMetadata {
  accounts: SyncedAccountSummary[];
  baseCurrency: Currency;
  visibleTotalInBase?: number;
  updatedAt?: string;
}

const MOBILE_PAIRING_KEY = 'budgetTracker_mobilePairing';
const MOBILE_MODE_KEY = 'budgetTracker_mobileCompanionMode';
const MOBILE_METADATA_KEY = 'budgetTracker_mobileSyncMeta';

export function getMobilePairing(): PairingConfig | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MOBILE_PAIRING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PairingConfig>;
    if (parsed.pairId && parsed.secret) {
      return { pairId: parsed.pairId, secret: parsed.secret };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveMobilePairing(config: PairingConfig): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(MOBILE_PAIRING_KEY, JSON.stringify(config));
  localStorage.setItem(MOBILE_MODE_KEY, '1');
}

export function clearMobilePairing(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(MOBILE_PAIRING_KEY);
  localStorage.removeItem(MOBILE_MODE_KEY);
  localStorage.removeItem(MOBILE_METADATA_KEY);
}

export function isMobileCompanionMode(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(MOBILE_MODE_KEY) === '1' && Boolean(getMobilePairing());
}

export function setMobileCompanionMode(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  if (enabled) {
    localStorage.setItem(MOBILE_MODE_KEY, '1');
  } else {
    localStorage.removeItem(MOBILE_MODE_KEY);
  }
}

export function getCachedMobileMetadata(): DesktopSyncMetadata | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(MOBILE_METADATA_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DesktopSyncMetadata;
  } catch {
    return null;
  }
}

export function saveCachedMobileMetadata(meta: DesktopSyncMetadata): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MOBILE_METADATA_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

/**
 * Encodes a pairing config into a URL hash fragment `#pair=<pairId>&k=<secret>`.
 * URL fragments are never sent to any HTTP server.
 */
export function buildPairingUrl(baseUrl: string, config: PairingConfig): string {
  const cleanBase = baseUrl.replace(/#.*$/, '').replace(/\?.*$/, '');
  return `${cleanBase}#pair=${encodeURIComponent(config.pairId)}&k=${encodeURIComponent(config.secret)}`;
}

/**
 * Builds the ultra-fast standalone `/capture.html#pair=...` URL used for mobile QR codes
 * and Home Screen shortcuts.
 */
export function buildCapturePairingUrl(baseUrl: string, config: PairingConfig): string {
  const cleanBase = baseUrl.replace(/#.*$/, '').replace(/\?.*$/, '');
  const normalizedBase = cleanBase.replace(/\/index\.html$/i, '');
  const captureBase = normalizedBase.endsWith('capture.html')
    ? normalizedBase
    : `${normalizedBase.replace(/\/+$/, '')}/capture.html`;
  return `${captureBase}#pair=${encodeURIComponent(config.pairId)}&k=${encodeURIComponent(config.secret)}`;
}

/**
 * Extracts a PairingConfig from a URL hash fragment or full pairing URL
 * (`#pair=<pairId>&k=<secret>`).
 */
export function parsePairingFragment(hashOrUrl: string): PairingConfig | null {
  if (!hashOrUrl || !hashOrUrl.includes('pair=')) return null;
  const hashIdx = hashOrUrl.indexOf('#');
  const raw = hashIdx >= 0 ? hashOrUrl.slice(hashIdx + 1) : hashOrUrl;
  const params = new URLSearchParams(raw);
  const pairId = params.get('pair')?.trim();
  const secret = params.get('k')?.trim();
  if (!pairId || !secret) return null;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(pairId) || secret.length < 8) return null;
  return { pairId, secret };
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
  );
}

export function isPrivateLanOrigin(hostname?: string): boolean {
  const host = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host) ||
    host.endsWith('.local')
  );
}

/**
 * Ensures the browser URL hash and PWA manifest preserve `#pair=...` when the user
 * taps "Add to Home Screen" on iOS Safari or Android Chrome.
 */
export function syncCompanionInstallMetadata(config: PairingConfig): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const expectedHash = `#pair=${encodeURIComponent(config.pairId)}&k=${encodeURIComponent(config.secret)}`;
  // Keep `#pair=...` in the URL so bookmarking / Add to Home Screen always captures it
  if (window.location.hash !== expectedHash) {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${expectedHash}`);
    } catch {
      // ignore
    }
  }

  document.title = 'Quick Capture';

  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) {
    appleTitle.setAttribute('content', 'Quick Capture');
  }

  // On local Wi-Fi dev server, point `<link rel="manifest">` to the dynamic companion manifest
  // so both iOS Safari and Android Chrome bake `#pair=...` into `start_url`.
  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifestLink && isPrivateLanOrigin()) {
    const manifestUrl = `./__companion-manifest.webmanifest?pair=${encodeURIComponent(config.pairId)}&k=${encodeURIComponent(config.secret)}`;
    if (manifestLink.getAttribute('href') !== manifestUrl) {
      manifestLink.setAttribute('href', manifestUrl);
    }
  }
}
