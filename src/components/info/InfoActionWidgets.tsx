import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Settings2,
  Unlink,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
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
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { InfoLiveStatus } from './InfoPrimitives';

interface SpaciousQrCaptureBlockProps {
  connectionState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
}

export function SpaciousQrCaptureBlock({
  connectionState,
  connectedPhones,
  onPairingRegenerated,
}: SpaciousQrCaptureBlockProps) {
  const [pairing, setPairing] = useState<PairingConfig>(() => getOrCreateDesktopPairing());
  const [companionBaseUrl, setBaseUrlState] = useState<string>(() => getCompanionBaseUrl());
  const [detectedLanUrl, setDetectedLanUrl] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [showUrlEditor, setShowUrlEditor] = useState(false);

  const runningOnLocalhost = isLocalhostOrigin();

  useEffect(() => {
    if (!runningOnLocalhost) return;
    let active = true;
    void fetch('/__lan-url')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { url?: string | null } | null) => {
        if (!active || !data?.url) return;
        setDetectedLanUrl(data.url);
        setBaseUrlState((prev) => (isLocalhostOrigin(prev) ? data.url! : prev));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [runningOnLocalhost]);

  const pairingUrl = buildCapturePairingUrl(companionBaseUrl, pairing);
  const pairingPointsToLocalhost = isLocalhostOrigin(companionBaseUrl);

  useEffect(() => {
    let active = true;
    void QRCode.toString(pairingUrl, {
      type: 'svg',
      margin: 1,
      width: 176,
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
  }, [pairingUrl]);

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
    toast.success('Generated a new QR code (previous phones unpaired)');
  };

  const handleSaveBaseUrl = (nextUrl: string) => {
    setBaseUrlState(nextUrl);
    setCompanionBaseUrl(nextUrl);
  };

  return (
    <div className="rounded-2xl bg-sky-500/[0.07] dark:bg-sky-400/[0.08] p-6 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-8">
        {/* Crisp QR Code */}
        <div className="rounded-2xl bg-white p-3 shadow-sm shrink-0">
          {qrSvg ? (
            <div
              className="leading-none"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
              aria-label="Phone pairing QR code"
            />
          ) : (
            <div className="h-[176px] w-[176px] flex items-center justify-center text-sm text-muted-foreground">
              Loading QR…
            </div>
          )}
        </div>

        {/* Clean Large-Type Instructions */}
        <div className="flex-1 space-y-4 w-full min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InfoLiveStatus
              tone={connectedPhones > 0 ? 'emerald' : connectionState === 'listening' ? 'neutral' : 'amber'}
            >
              {connectedPhones > 0
                ? `${connectedPhones} ${connectedPhones === 1 ? 'phone' : 'phones'} connected`
                : connectionState === 'listening'
                  ? 'Ready to scan'
                  : 'Waiting for connection'}
            </InfoLiveStatus>
          </div>

          <ol className="space-y-2.5 text-base leading-[1.6] text-foreground/85">
            <li>
              <strong className="font-semibold text-foreground">1. Scan once</strong> with your phone camera.
            </li>
            <li>
              <strong className="font-semibold text-foreground">2. Add to Home Screen</strong> for a 1-tap capture icon.
            </li>
            <li>
              <strong className="font-semibold text-foreground">3. Log cash or snap receipts</strong> — they sync automatically whenever both devices are open.
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" size="sm" onClick={() => void handleCopyUrl()} className="gap-1.5">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied Link' : 'Copy Pairing Link'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => window.open(pairingUrl, '_blank', 'noopener,noreferrer')}
              className="gap-1.5"
            >
              <ExternalLink className="h-4 w-4" />
              Preview Mobile
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleRegenerate}
              className="gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset QR
            </Button>
          </div>
        </div>
      </div>

      {/* Optional Localhost URL Tweaker (quietly tucked unless needed) */}
      {runningOnLocalhost && (
        <div className="pt-3 border-t border-sky-500/15 space-y-3">
          <button
            type="button"
            onClick={() => setShowUrlEditor((v) => !v)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4 cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
            {pairingPointsToLocalhost
              ? 'Running on localhost — set your Wi-Fi or HTTPS URL so your phone can connect'
              : showUrlEditor
                ? 'Hide phone companion URL'
                : 'Adjust phone companion URL (local Wi-Fi / HTTPS)'}
          </button>

          {(showUrlEditor || pairingPointsToLocalhost) && (
            <div className="space-y-2 max-w-lg">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="info-companion-url" className="text-sm font-medium">
                  Phone Companion URL
                </Label>
                {detectedLanUrl && companionBaseUrl !== detectedLanUrl && (
                  <button
                    type="button"
                    onClick={() => handleSaveBaseUrl(detectedLanUrl)}
                    className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                  >
                    Use Wi-Fi ({detectedLanUrl})
                  </button>
                )}
              </div>
              <Input
                id="info-companion-url"
                value={companionBaseUrl}
                onChange={(e) => handleSaveBaseUrl(e.target.value)}
                placeholder={detectedLanUrl ?? 'https://your-username.github.io/budget-tracker/'}
                className="font-mono text-sm bg-background"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface SpaciousVaultBlockProps {
  sync: SyncCoordinatorState;
  tintClass?: string;
}

export function SpaciousVaultBlock({
  sync,
  tintClass = 'bg-teal-500/[0.08] dark:bg-teal-400/[0.09]',
}: SpaciousVaultBlockProps) {
  const {
    vaultSupported,
    vaultStatus,
    vaultFolderName,
    isSyncing,
    pendingDiskVault,
    connectVault,
    reconnectVault,
    disconnectVault,
    restoreFromDiskVault,
    overwriteDiskVault,
    syncNow,
  } = sync;

  return (
    <div className={cn('rounded-2xl p-6 sm:p-7 space-y-4', tintClass)}>
      {!vaultSupported ? (
        <div className="space-y-2">
          <InfoLiveStatus tone="neutral">Chrome, Edge, Brave, or Arc required for local folders</InfoLiveStatus>
          <p className="text-base leading-[1.68] text-foreground/80">
            Your browser doesn&apos;t support direct folder syncing yet. Your budget stays safely saved in this browser, and you can export backups anytime or use QR Quick Capture.
          </p>
        </div>
      ) : (
        <>
          {pendingDiskVault && (
            <div className="rounded-xl bg-amber-500/15 p-4 space-y-3">
              <p className="text-[15px] font-semibold text-foreground">
                Existing database found in {pendingDiskVault.folderName}
              </p>
              <p className="text-sm leading-relaxed text-foreground/80">
                Updated on disk {new Date(pendingDiskVault.diskUpdatedAt).toLocaleString()}. Load it into this browser or keep your current browser data?
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" className="gap-1.5" onClick={() => void restoreFromDiskVault()}>
                  <Download className="h-4 w-4" />
                  Load From Disk
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => void overwriteDiskVault()}>
                  Keep Browser Data
                </Button>
              </div>
            </div>
          )}

          {vaultStatus === 'connected' ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <InfoLiveStatus tone="emerald">
                  Connected to <strong className="font-semibold text-foreground">{vaultFolderName}/</strong>
                </InfoLiveStatus>
                <p className="text-base leading-relaxed text-foreground/75">
                  Every edit auto-saves to disk and phone captures import automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={isSyncing}
                  onClick={() => void syncNow(true)}
                  className="gap-1.5"
                >
                  <RefreshCw className={cn('h-4 w-4', isSyncing && 'animate-spin')} />
                  {isSyncing ? 'Syncing…' : 'Sync Now'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void disconnectVault()}
                  className="gap-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Unlink className="h-4 w-4" />
                  Disconnect
                </Button>
              </div>
            </div>
          ) : vaultStatus === 'needs_permission' ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <InfoLiveStatus tone="amber">Reconnect {vaultFolderName}/</InfoLiveStatus>
                <p className="text-base leading-relaxed text-foreground/75">
                  Click once to re-allow folder access after restarting your browser.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button type="button" size="sm" onClick={() => void reconnectVault()} className="gap-1.5">
                  <FolderOpen className="h-4 w-4" />
                  Reconnect Folder
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => void disconnectVault()}>
                  Forget
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5 max-w-lg">
                <p className="text-[17px] font-semibold text-foreground">
                  Connect a synced folder
                </p>
                <p className="text-base leading-[1.6] text-foreground/75">
                  Pick a folder in iCloud Drive, OneDrive, Google Drive, or Syncthing. Budget Tracker auto-saves your database and watches its inbox for phone captures.
                </p>
              </div>
              <Button type="button" onClick={() => void connectVault()} className="gap-2 shrink-0">
                <FolderOpen className="h-4 w-4" />
                Connect Folder
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
