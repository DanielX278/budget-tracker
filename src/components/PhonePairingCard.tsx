import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  QrCode,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  getOrCreateDesktopPairing,
  buildCapturePairingUrl,
  getCompanionBaseUrl,
  isLocalhostOrigin,
  type PairingConfig,
  type SyncConnectionState,
} from '@/lib/phoneSync';

interface PhonePairingCardProps {
  connectionState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void; // kept for API compatibility
  compact?: boolean;
}

export function PhonePairingCard({
  connectionState,
  connectedPhones,
  compact = false,
}: PhonePairingCardProps) {
  const [pairing] = useState<PairingConfig>(() => getOrCreateDesktopPairing());
  const [companionBaseUrl, setBaseUrlState] = useState<string>(() => getCompanionBaseUrl());
  const [, setDetectedLanUrl] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');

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

  return (
    <div className="rounded-3xl bg-card p-5 space-y-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-primary" />
            Pair your phone
          </h3>
          <Badge
            variant="secondary"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium shrink-0 border-0 ${
              connectedPhones > 0
                ? 'bg-emerald-100/90 text-emerald-800'
                : connectionState === 'listening'
                  ? 'bg-sky-100/90 text-sky-800'
                  : 'bg-white/80 text-foreground/75'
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
                <span>Offline</span>
              </>
            )}
          </Badge>
        </div>
        <p className="text-sm leading-relaxed text-foreground/75 max-w-[52ch]">
          Scan once to open Quick Capture for cash, receipt photos, screenshots and shared emails. No account needed.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
        <div className="rounded-2xl bg-white p-3 shadow-xs shrink-0">
          {qrSvg ? (
            <div
              className="leading-none"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
              aria-label="Phone pairing QR code"
            />
          ) : (
            <div className="h-[156px] w-[156px] flex items-center justify-center text-xs text-foreground/75">
              Generating QR…
            </div>
          )}
        </div>

        <ol className="flex-1 min-w-0 w-full list-decimal pl-5 space-y-2 text-sm leading-relaxed text-foreground/80 marker:text-foreground/60 marker:tabular-nums">
          <li>Scan the QR code with your phone camera.</li>
          <li>Optional: tap <strong className="text-foreground">Add to Home Screen</strong> to use it like an app.</li>
          <li>Download the shortcuts for your smartphone (iPhone or Android).</li>
        </ol>
      </div>
    </div>
  );
}
