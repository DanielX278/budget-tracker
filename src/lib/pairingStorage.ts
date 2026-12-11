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
  /** ISO-8601 timestamp of the most recent desktop balance reconciliation. */
  lastReconciliationAt?: string;
  /** Optional Todoist credentials synced over the paired P2P channel so phone downloads are pre-filled. */
  todoistToken?: string;
  todoistInboxId?: string;
}

/**
 * Returns true when a phone capture's creation timestamp strictly precedes
 * the desktop's latest balance reconciliation timestamp.
 */
export function isCaptureBeforeReconciliation(
  captureCreatedAt?: string | null,
  lastReconciliationAt?: string | null,
): boolean {
  if (!captureCreatedAt || !lastReconciliationAt) return false;
  const captureMs = Date.parse(captureCreatedAt);
  const reconciliationMs = Date.parse(lastReconciliationAt);
  if (!Number.isFinite(captureMs) || !Number.isFinite(reconciliationMs)) return false;
  return captureMs < reconciliationMs;
}

/**
 * Resolves the effective latest balance reconciliation ISO timestamp from both
 * the explicit persisted timestamp (which covers zero-discrepancy reconciliations)
 * and any `Balance Reconciliation` / `Mise à jour` adjustment transactions in the DB.
 */
export function resolveLatestReconciliationAt(
  storedAt: string | null | undefined,
  transactions: ReadonlyArray<{
    description: string;
    category?: string;
    date?: string;
    createdAt?: string;
  }>,
): string | null {
  let bestMs = -Infinity;
  let bestIso: string | null = null;

  const consider = (iso?: string | null) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = new Date(ms).toISOString();
    }
  };

  consider(storedAt);

  for (const tx of transactions) {
    if (
      (tx.description === 'Mise à jour' || tx.description === 'Balance Reconciliation') &&
      tx.category === 'Adjustment'
    ) {
      if (tx.createdAt) {
        consider(tx.createdAt);
      } else if (tx.date && /^\d{4}-\d{2}-\d{2}$/.test(tx.date)) {
        consider(`${tx.date}T00:00:00.000Z`);
      }
    }
  }

  return bestIso;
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

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1)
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

  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestLink) return;

  // On local Wi-Fi dev server, point `<link rel="manifest">` to the dynamic companion manifest
  // served by Vite so both iOS Safari and Android Chrome bake `#pair=...` into `start_url`.
  if (isPrivateLanOrigin()) {
    const manifestUrl = `./__companion-manifest.webmanifest?pair=${encodeURIComponent(config.pairId)}&k=${encodeURIComponent(config.secret)}`;
    if (manifestLink.getAttribute('href') !== manifestUrl) {
      manifestLink.setAttribute('href', manifestUrl);
    }
    return;
  }

  // On static hosts (e.g. GitHub Pages):
  // - iOS Safari reads static `manifest.webmanifest` (`start_url: "./"`) and strips `#pair=...`
  //   when adding to Home Screen, losing pairing because iOS PWAs have isolated localStorage.
  //   Removing `<link rel="manifest">` on iOS makes Safari fall back to `apple-mobile-web-app-capable`
  //   and save the exact current URL (including `#pair=...&k=...`) into the Home Screen app!
  if (isIosDevice()) {
    manifestLink.remove();
    return;
  }

  // - On Android Chrome / other browsers on static hosts, embed a data-URI manifest with absolute
  //   URLs so `start_url` preserves `#pair=...&k=...` while keeping icons and Web Share Target.
  try {
    const baseDir = new URL('./', window.location.href).href;
    const captureUrl = new URL(`./capture.html${expectedHash}`, baseDir).href;
    const dynamicManifest = {
      name: 'Quick Capture',
      short_name: 'Quick Capture',
      description: 'Fast offline cash & receipt capture for Budget Tracker',
      start_url: captureUrl,
      scope: baseDir,
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#0f172a',
      icons: [
        { src: new URL('./icon-192.png', baseDir).href, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: new URL('./icon-512.png', baseDir).href, sizes: '512x512', type: 'image/png', purpose: 'any' },
      ],
      share_target: {
        action: new URL('./capture.html', baseDir).href,
        method: 'POST',
        enctype: 'multipart/form-data',
        params: {
          title: 'share_title',
          text: 'share_text',
          url: 'share_url',
          files: [
            { name: 'receipt_images', accept: ['image/*'] },
            {
              name: 'receipt_documents',
              accept: ['application/pdf', '.pdf', 'message/rfc822', '.eml', 'text/plain', '.txt'],
            },
          ],
        },
      },
    };
    const dataHref = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(JSON.stringify(dynamicManifest))}`;
    if (manifestLink.getAttribute('href') !== dataHref) {
      manifestLink.setAttribute('href', dataHref);
    }
  } catch {
    // ignore
  }
}
