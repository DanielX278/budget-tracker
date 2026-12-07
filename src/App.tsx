import { useState, useEffect, lazy, Suspense } from 'react';
import {
  parsePairingFragment,
  saveMobilePairing,
  getMobilePairing,
  isMobileCompanionMode,
  isStandalonePwa,
  syncCompanionInstallMetadata,
  type PairingConfig,
} from '@/lib/pairingStorage';
import { extractImportPayloadFromUrl } from '@/lib/receiptImport';

const MobileCaptureView = lazy(() =>
  import('@/components/MobileCaptureView').then(m => ({ default: m.MobileCaptureView })),
);
const DesktopApp = lazy(() => import('@/components/DesktopApp'));

function hasLocalDesktopBudget(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return Boolean(
    localStorage.getItem('budgetTracker_onboardingComplete') === 'true' ||
      localStorage.getItem('budgetTracker_currencyMode') ||
      localStorage.getItem('budgetTracker_todoistToken') ||
      localStorage.getItem('budgetTracker_keywordMap') ||
      localStorage.getItem('budgetTracker_projectionMonths'),
  );
}

function getInitialMobilePairing(): PairingConfig | null {
  if (typeof window === 'undefined') return null;
  const fromHash = parsePairingFragment(window.location.hash);
  if (fromHash) {
    saveMobilePairing(fromHash);
    // Do NOT strip `#pair=...` from the URL so "Add to Home Screen" preserves it!
    return fromHash;
  }
  return isMobileCompanionMode() ? getMobilePairing() : null;
}

function getInitialSharedText(isMobile: boolean): string | null {
  if (typeof window === 'undefined' || !isMobile) return null;
  const payload = extractImportPayloadFromUrl({
    hash: window.location.hash,
    search: window.location.search,
  });
  if (payload) {
    // Only clear query/import params; preserve `#pair=...` if present
    const pairing = parsePairingFragment(window.location.hash);
    const keepHash = pairing
      ? `#pair=${encodeURIComponent(pairing.pairId)}&k=${encodeURIComponent(pairing.secret)}`
      : '';
    window.history.replaceState(null, '', `${window.location.pathname}${keepHash}`);
    return payload.rawText;
  }
  return null;
}

function StandalonePairRecovery({
  onPaired,
  onOpenFullApp,
}: {
  onPaired: (config: PairingConfig) => void;
  onOpenFullApp: () => void;
}) {
  const [linkInput, setLinkInput] = useState('');
  const [error, setError] = useState('');

  const handleConnect = (raw: string) => {
    const parsed = parsePairingFragment(raw.trim());
    if (!parsed) {
      setError('Invalid pairing link. Copy the link from your desktop Budget Tracker → Guide → Pair Your Phone.');
      return;
    }
    saveMobilePairing(parsed);
    setError('');
    onPaired(parsed);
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
    <div className="min-h-dvh bg-background text-foreground flex items-center justify-center p-5">
      <div className="max-w-sm w-full space-y-5 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="space-y-1.5">
          <h1 className="text-base font-semibold">Pair Quick Capture</h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Your Home Screen app needs to be linked once to your desktop Budget Tracker. Scan the QR code again (then re-add to Home Screen), or paste your pairing link below:
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleConnect(linkInput);
          }}
          className="space-y-2.5"
        >
          <input
            type="text"
            value={linkInput}
            onChange={(e) => {
              setLinkInput(e.target.value);
              if (error) setError('');
            }}
            placeholder="Paste pairing link (#pair=...)"
            className="w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handlePaste()}
              className="flex-1 rounded-xl border bg-secondary px-3 py-2 text-xs font-medium text-secondary-foreground"
            >
              Paste Link
            </button>
            <button
              type="submit"
              disabled={!linkInput.trim()}
              className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              Connect
            </button>
          </div>
        </form>

        <div className="pt-2 border-t text-center">
          <button
            type="button"
            onClick={onOpenFullApp}
            className="text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
          >
            Open Full Budget App instead
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [mobilePairing, setMobilePairing] = useState<PairingConfig | null>(getInitialMobilePairing);
  const [mobileSharedText, setMobileSharedText] = useState<string | null>(() =>
    getInitialSharedText(Boolean(getInitialMobilePairing())),
  );
  const [forceFullApp, setForceFullApp] = useState(false);

  // Sync URL hash & dynamic companion manifest whenever paired
  useEffect(() => {
    if (mobilePairing) {
      syncCompanionInstallMetadata(mobilePairing);
    }
  }, [mobilePairing]);

  // Listen for `#pair=` hash changes while app is open
  useEffect(() => {
    const onHashPair = () => {
      const parsed = parsePairingFragment(window.location.hash);
      if (parsed) {
        saveMobilePairing(parsed);
        setMobilePairing(parsed);
      }
    };
    window.addEventListener('hashchange', onHashPair);
    return () => window.removeEventListener('hashchange', onHashPair);
  }, []);

  if (mobilePairing) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center bg-background">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        }
      >
        <MobileCaptureView
          pairing={mobilePairing}
          initialSharedText={mobileSharedText}
          onConsumeSharedText={() => setMobileSharedText(null)}
          onExitCompanionMode={() => {
            setForceFullApp(true);
            setMobilePairing(null);
          }}
        />
      </Suspense>
    );
  }

  // If opened from a Home Screen shortcut with isolated empty storage, offer 1-tap pairing
  // instead of booting a slow empty desktop SQLite database.
  if (!forceFullApp && isStandalonePwa() && !hasLocalDesktopBudget()) {
    return (
      <StandalonePairRecovery
        onPaired={(config) => setMobilePairing(config)}
        onOpenFullApp={() => setForceFullApp(true)}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-center space-y-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
            <p className="text-muted-foreground text-sm">Loading Budget Tracker…</p>
          </div>
        </div>
      }
    >
      <DesktopApp />
    </Suspense>
  );
}
