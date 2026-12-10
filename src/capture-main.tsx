/* eslint-disable react-refresh/only-export-components */
import { StrictMode, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { ClipboardPaste, ArrowRight, Monitor } from 'lucide-react';
import './index.css';
import { MobileCaptureView } from '@/components/MobileCaptureView';
import { MobilePairArt } from '@/components/ui/SpotIllustrations';
import {
  parsePairingFragment,
  saveMobilePairing,
  getMobilePairing,
  syncCompanionInstallMetadata,
  type PairingConfig,
} from '@/lib/pairingStorage';
import { extractImportPayloadFromUrl } from '@/lib/receiptImport';

// Bright mode only: ensure dark class is never left active on Mobile Quick Capture
if (typeof document !== 'undefined') {
  document.documentElement.classList.remove('dark');
}

function getInitialPairing(): PairingConfig | null {
  if (typeof window === 'undefined') return null;
  const fromHash = parsePairingFragment(window.location.hash);
  if (fromHash) {
    saveMobilePairing(fromHash);
    return fromHash;
  }
  return getMobilePairing();
}

function getInitialSharedText(): string | null {
  if (typeof window === 'undefined') return null;
  const payload = extractImportPayloadFromUrl({
    hash: window.location.hash,
    search: window.location.search,
  });
  if (payload) {
    const pairing = parsePairingFragment(window.location.hash);
    const keepHash = pairing
      ? `#pair=${encodeURIComponent(pairing.pairId)}&k=${encodeURIComponent(pairing.secret)}`
      : '';
    window.history.replaceState(null, '', `${window.location.pathname}${keepHash}`);
    return payload.rawText;
  }
  // Clean up `?shared=1` redirect flag from SW POST share_target
  if (window.location.search.includes('shared=')) {
    const pairing = parsePairingFragment(window.location.hash);
    const keepHash = pairing
      ? `#pair=${encodeURIComponent(pairing.pairId)}&k=${encodeURIComponent(pairing.secret)}`
      : '';
    window.history.replaceState(null, '', `${window.location.pathname}${keepHash}`);
  }
  return null;
}

function CaptureApp() {
  const [pairing, setPairing] = useState<PairingConfig | null>(getInitialPairing);
  const [sharedText, setSharedText] = useState<string | null>(getInitialSharedText);
  const [linkInput, setLinkInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (pairing) {
      syncCompanionInstallMetadata(pairing);
    }
  }, [pairing]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parsePairingFragment(window.location.hash);
      if (parsed) {
        saveMobilePairing(parsed);
        setPairing(parsed);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (pairing) {
    return (
      <MobileCaptureView
        pairing={pairing}
        initialSharedText={sharedText}
        onConsumeSharedText={() => setSharedText(null)}
        onExitCompanionMode={() => {
          window.location.href = './';
        }}
      />
    );
  }

  const handleConnect = (raw: string) => {
    const parsed = parsePairingFragment(raw.trim());
    if (!parsed) {
      setError('Invalid pairing link. Scan the QR code from Desktop → Settings → Sync.');
      return;
    }
    saveMobilePairing(parsed);
    setError('');
    setPairing(parsed);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setLinkInput(text);
        handleConnect(text);
      }
    } catch {
      setError('Long-press the box above and tap Paste to insert your pairing link.');
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col justify-between px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] touch-manipulation">
      <div className="flex-1 flex items-center justify-center">
        <div className="max-w-sm w-full space-y-6">
          <div className="space-y-3 text-center flex flex-col items-center">
            <MobilePairArt className="h-24 w-auto" />
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Quick Capture</h1>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-[290px] mx-auto">
                Scan the pairing QR code from your desktop Budget Tracker, or paste your pairing link below.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleConnect(linkInput);
            }}
            className="rounded-3xl bg-card p-5 space-y-3.5"
          >
            <input
              type="text"
              value={linkInput}
              onChange={(e) => {
                setLinkInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="Paste pairing link (#pair=…)"
              autoComplete="off"
              className="w-full min-h-11 rounded-2xl bg-white px-4 py-2.5 text-base outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/30 transition-all"
            />
            {error && <p className="text-xs text-destructive leading-snug">{error}</p>}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handlePaste()}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full bg-white hover:bg-white/80 px-4 py-2.5 text-xs font-semibold text-foreground transition-colors active:scale-[0.98]"
              >
                <ClipboardPaste className="h-4 w-4" />
                <span>Paste Link</span>
              </button>
              <button
                type="submit"
                disabled={!linkInput.trim()}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full bg-foreground text-background hover:bg-foreground/90 px-4 py-2.5 text-xs font-semibold transition-all active:scale-[0.98] disabled:opacity-40"
              >
                <span>Connect</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="pt-6 text-center">
        <button
          type="button"
          onClick={() => {
            window.location.href = './';
          }}
          className="min-h-11 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <Monitor className="h-4 w-4" />
          <span>Open Full Budget App</span>
        </button>
      </div>
    </div>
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
