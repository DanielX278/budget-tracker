export const COMPANION_SHORTCUTS = {
  walletUrl: 'https://www.icloud.com/shortcuts/bf3d2e0472ee4b1b8ddf97c764459ccc',
  siriUrl: 'https://www.icloud.com/shortcuts/a283d6c418b742b28282f533070d888a',
  ocrUrl: 'https://www.icloud.com/shortcuts/cde0dc240fd048518035751bd12b078a',
  screenshotFolderUrl: 'https://www.icloud.com/shortcuts/dda280ca2892422d86be893f331b8703',
  macrodroidPlayStoreUrl: 'https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid',
} as const;

export function detectMobilePlatform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function formatRelativeEpoch(epochSec?: number, nowMs = Date.now()): string {
  if (!epochSec) return 'Not synced yet';
  const diffSec = Math.max(0, Math.floor(nowMs / 1000 - epochSec));
  if (diffSec < 45) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `Updated ${diffDay}d ago`;
}
