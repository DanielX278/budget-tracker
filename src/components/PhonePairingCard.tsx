import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  QrCode,
  Wifi,
  WifiOff,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getOrCreateDesktopPairing,
  regenerateDesktopPairing,
  buildCapturePairingUrl,
  getCompanionBaseUrl,
  setCompanionBaseUrl,
  isLocalhostOrigin,
  type PairingConfig,
  type SyncConnectionState,
} from '@/lib/phoneSync';

interface PhonePairingCardProps {
  connectionState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  compact?: boolean;
}

export function PhonePairingCard({
  connectionState,
  connectedPhones,
  onPairingRegenerated,
  compact = false,
}: PhonePairingCardProps) {
  const [pairing, setPairing] = useState<PairingConfig>(() => getOrCreateDesktopPairing());
  const [companionBaseUrl, setBaseUrlState] = useState<string>(() => getCompanionBaseUrl());
  const [detectedLanUrl, setDetectedLanUrl] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const runningOnLocalhost = isLocalhostOrigin();

  // Auto-detect this Mac's Wi-Fi LAN URL when running locally so scanning the QR code works immediately on Wi-Fi
  useEffect(() => {
    if (!runningOnLocalhost) return;
    let active = true;
    void fetch('/__lan-url')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { url?: string | null } | null) => {
        if (!active || !data?.url) return;
        setDetectedLanUrl(data.url);
        // Auto-switch away from unreachable `localhost` unless the user already configured a custom URL
        setBaseUrlState((prev) => (isLocalhostOrigin(prev) ? data.url! : prev));
      })
      .catch(() => {
        // Not running under Vite dev server (e.g. static build) — ignore
      });
    return () => {
      active = false;
    };
  }, [runningOnLocalhost]);

  const pairingUrl = buildCapturePairingUrl(companionBaseUrl, pairing);
  const pairingPointsToLocalhost = isLocalhostOrigin(companionBaseUrl);
  const pairingPointsToLanHttp = !pairingPointsToLocalhost && companionBaseUrl.startsWith('http://');

  useEffect(() => {
    let active = true;
    void QRCode.toString(pairingUrl, {
      type: 'svg',
      margin: 1,
      width: compact ? 156 : 180,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl, compact]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopied(true);
      toast.success('Pairing link copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleRegenerate = () => {
    const next = regenerateDesktopPairing();
    setPairing(next);
    onPairingRegenerated?.(next);
    toast.success('Generated a new pairing QR code (previous phones unpaired)');
  };

  const handleSaveBaseUrl = (nextUrl: string) => {
    setBaseUrlState(nextUrl);
    setCompanionBaseUrl(nextUrl);
  };

  return (
    <div className="rounded-xl border bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-primary" />
              Pair Your Phone (Zero Accounts)
            </h3>
            <Badge variant="secondary" className="text-[10px] font-medium">
              Recommended
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Scan once with your phone camera to open Quick Capture for <strong>cash</strong>, <strong>receipt photos</strong>, <strong>screenshots</strong>, and <strong>shared emails</strong>. Syncs peer-to-peer whenever both devices are open.
          </p>
        </div>

        <Badge
          variant="outline"
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium shrink-0 ${
            connectedPhones > 0
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
              : connectionState === 'listening'
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30'
                : 'bg-muted text-muted-foreground border-border'
          }`}
        >
          {connectedPhones > 0 ? (
            <>
              <Wifi className="h-3 w-3" />
              <span>{connectedPhones} {connectedPhones === 1 ? 'phone' : 'phones'} live</span>
            </>
          ) : connectionState === 'listening' ? (
            <>
              <QrCode className="h-3 w-3" />
              <span>Ready to pair</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3 w-3" />
              <span>P2P offline</span>
            </>
          )}
        </Badge>
      </div>

      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
        {/* QR Code Box */}
        <div className="rounded-xl border bg-white p-2.5 shadow-xs shrink-0">
          {qrSvg ? (
            <div
              className="leading-none"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
              aria-label="Phone pairing QR code"
            />
          ) : (
            <div className="h-[156px] w-[156px] flex items-center justify-center text-xs text-muted-foreground">
              Generating QR…
            </div>
          )}
        </div>

        {/* Instructions & Actions */}
        <div className="flex-1 space-y-3 text-xs w-full min-w-0">
          <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground">
            <li>Scan this QR code with your phone camera (no app store or account needed).</li>
            <li>Optional: tap <strong>Add to Home Screen</strong> so it works like a native 1-tap app and appears in your Share Sheet.</li>
            <li>Log cash, snap paper receipts, or share emails — they queue offline and flow straight into <strong>Transactions → Needs Review</strong> automatically.</li>
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" size="sm" variant="secondary" className="h-7 text-xs gap-1.5" onClick={() => void handleCopyUrl()}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Pairing Link'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5"
              onClick={() => window.open(pairingUrl, '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Preview Mobile UI
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs gap-1.5 text-muted-foreground" onClick={handleRegenerate}>
              <RefreshCw className="h-3.5 w-3.5" />
              Reset QR
            </Button>
          </div>
        </div>
      </div>

      {/* Smart Localhost Companion URL Helper */}
      {runningOnLocalhost && (
        <div className="rounded-lg border bg-muted/40 p-3 space-y-2 text-xs">
          <div className="flex items-start gap-2">
            <AlertCircle
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                pairingPointsToLocalhost
                  ? 'text-amber-500'
                  : pairingPointsToLanHttp
                    ? 'text-sky-500'
                    : 'text-emerald-500'
              }`}
            />
            <div className="space-y-1 flex-1 min-w-0">
              <p className="font-medium text-foreground">
                {pairingPointsToLocalhost
                  ? 'Running on localhost — set your Wi-Fi IP or HTTPS GitHub Pages URL'
                  : pairingPointsToLanHttp
                    ? 'Local Wi-Fi pairing ready (same Wi-Fi network)'
                    : 'Local Mac HTTPS P2P Bridge active (works on 5G too!)'}
              </p>
              <p className="text-muted-foreground text-[11px]">
                {pairingPointsToLanHttp
                  ? 'Your phone can scan this QR code right now while on the same Wi-Fi. When you later publish to GitHub Pages, paste your HTTPS URL below to unlock 5G sync, 1-tap Paste, and PWA Share Sheet.'
                  : 'Phones cannot open localhost directly. Use your local Wi-Fi URL for home testing, or your deployed HTTPS GitHub Pages URL for full 5G & PWA support.'}
              </p>
            </div>
          </div>
          <div className="grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="companion-base-url" className="text-[11px]">Phone Companion URL</Label>
              {detectedLanUrl && companionBaseUrl !== detectedLanUrl && (
                <button
                  type="button"
                  onClick={() => handleSaveBaseUrl(detectedLanUrl)}
                  className="text-[11px] text-primary hover:underline"
                >
                  Use local Wi-Fi ({detectedLanUrl})
                </button>
              )}
            </div>
            <Input
              id="companion-base-url"
              value={companionBaseUrl}
              onChange={(e) => handleSaveBaseUrl(e.target.value)}
              placeholder={detectedLanUrl ?? 'https://your-username.github.io/budget-tracker/'}
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>
      )}
    </div>
  );
}
