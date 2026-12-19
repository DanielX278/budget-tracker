/* eslint-disable react-refresh/only-export-components */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { MobileCaptureView } from '@/components/MobileCaptureView';
import { detectMobilePlatform, isStandalonePwa } from '@/components/mobile/mobilePlatform';
import {
  buildPairingQrUrl,
  parsePairingQrUrl,
  type PairingQrPayload,
} from '@/lib/pairingQr';
import { extractImportPayloadFromUrl } from '@/lib/receiptImport';

// Bright mode only: ensure dark class is never left active on Mobile Quick Capture
if (typeof document !== 'undefined') {
  document.documentElement.classList.remove('dark');
}

function getInitialPairingFromUrl(): PairingQrPayload | null {
  if (typeof window === 'undefined') return null;
  const parsed = parsePairingQrUrl(window.location.href);
  if (!parsed) return null;
  const url = new URL(window.location.href);
  for (const key of ['pair', 'v', 'id', 'mode', 'name', 'folder']) {
    url.searchParams.delete(key);
  }
  window.history.replaceState(null, '', url.toString());
  return parsed;
}

function getInitialSharedText(): string | null {
  if (typeof window === 'undefined') return null;
  const payload = extractImportPayloadFromUrl({
    hash: window.location.hash,
    search: window.location.search,
  });
  if (payload) {
    window.history.replaceState(null, '', window.location.pathname);
    return payload.rawText;
  }
  // Clean up `?shared=1` redirect flag from SW POST share_target
  if (window.location.search.includes('shared=')) {
    const url = new URL(window.location.href);
    url.searchParams.delete('shared');
    window.history.replaceState(null, '', url.toString());
  }
  return null;
}

function shouldAttemptNativeHandoff(pairing: PairingQrPayload | null): boolean {
  if (!pairing || typeof window === 'undefined') return false;
  if (isStandalonePwa()) return false;
  const platform = detectMobilePlatform();
  return platform === 'ios' || platform === 'android';
}

function CaptureApp() {
  const [incomingPairing, setIncomingPairing] = useState<PairingQrPayload | null>(
    getInitialPairingFromUrl,
  );
  const [sharedText, setSharedText] = useState<string | null>(getInitialSharedText);
  const [tryingNativeApp, setTryingNativeApp] = useState<boolean>(() =>
    shouldAttemptNativeHandoff(incomingPairing),
  );

  // Smart native-app handoff: if the native iOS/Android companion is installed,
  // open `budgettracker://pair?...`; otherwise fall back smoothly to the PWA after 1.1s.
  useEffect(() => {
    if (!tryingNativeApp || !incomingPairing) return;

    let settled = false;
    const nativeDeepLink = buildPairingQrUrl({
      vaultId: incomingPairing.vaultId,
      mode: incomingPairing.mode,
      desktopLabel: incomingPairing.desktopLabel,
      folderName: incomingPairing.folderName,
    });

    const cancelFallback = () => {
      if (document.visibilityState === 'hidden') {
        settled = true;
        window.clearTimeout(timer);
      }
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setTryingNativeApp(false);
      }
    }, 1100);

    document.addEventListener('visibilitychange', cancelFallback);
    window.addEventListener('pagehide', cancelFallback);

    // Attempt native app launch via custom scheme
    window.location.href = nativeDeepLink;

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', cancelFallback);
      window.removeEventListener('pagehide', cancelFallback);
    };
  }, [tryingNativeApp, incomingPairing]);

  if (tryingNativeApp && incomingPairing) {
    return (
      <div className="min-h-dvh bg-[#FCFCFA] text-[#16181D] flex flex-col items-center justify-center px-6 text-center space-y-4">
        <div className="rounded-[28px] bg-[#E8F4FD] px-6 py-5 max-w-xs w-full space-y-2">
          <h1 className="text-[19px] font-bold tracking-tight text-[#0C4A6E]">
            Opening Quick Capture…
          </h1>
          <p className="text-[13.5px] leading-relaxed text-[#474C57]">
            Checking for the installed app on your phone. If it isn&apos;t installed, the web app will open automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTryingNativeApp(false)}
          className="min-h-10 rounded-full bg-[#F4F3EF] px-4 py-2 text-[13px] font-semibold text-[#16181D]"
        >
          Continue in browser
        </button>
      </div>
    );
  }

  return (
    <MobileCaptureView
      initialSharedText={sharedText}
      onConsumeSharedText={() => setSharedText(null)}
      incomingPairing={incomingPairing}
      onConsumeIncomingPairing={() => setIncomingPairing(null)}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CaptureApp />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore on unsupported origins (e.g. plain HTTP LAN IP)
    });
  });
}
