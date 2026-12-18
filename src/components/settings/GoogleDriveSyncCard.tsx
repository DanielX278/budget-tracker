import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  RefreshCw,
  Smartphone,
  Unlink,
} from 'lucide-react';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface GoogleDriveSyncCardProps {
  sync: SyncCoordinatorState;
}

const GITHUB_RELEASES_URL =
  'https://github.com/danielx278/budget-tracker/releases/latest';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function GoogleDriveSyncCard({ sync }: GoogleDriveSyncCardProps) {
  const {
    gdriveStatus,
    gdriveClientId,
    gdriveEmail,
    gdriveLastSyncAt,
    isSyncing,
    setGdriveClientId,
    connectGoogleDrive,
    disconnectGoogleDrive,
    syncNow,
  } = sync;

  const [clientIdDraft, setClientIdDraft] = useState(gdriveClientId);
  const [setupOpen, setSetupOpen] = useState(!gdriveClientId);
  const [connecting, setConnecting] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://danielx278.github.io';
  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const apkDownloadHref = `${baseUrl.replace(/\/+$/, '')}/companion/budget-tracker-companion.apk`;

  const handleConnect = async () => {
    const trimmed = clientIdDraft.trim();
    if (trimmed !== gdriveClientId) {
      setGdriveClientId(trimmed);
    }
    setConnecting(true);
    try {
      await connectGoogleDrive();
      setSetupOpen(false);
    } finally {
      setConnecting(false);
    }
  };

  const statusPillClass =
    gdriveStatus === 'connected'
      ? 'bg-[#E7F8F0] text-emerald-800'
      : gdriveStatus === 'needs_reconnect'
        ? 'bg-[#FEF5E4] text-amber-800'
        : 'bg-white/85 text-foreground/75';

  const statusLabel =
    gdriveStatus === 'connected'
      ? gdriveEmail || 'Connected'
      : gdriveStatus === 'needs_reconnect'
        ? 'Session expired'
        : gdriveStatus === 'unconfigured'
          ? 'Client ID needed'
          : 'Not connected';

  return (
    <div className="rounded-3xl bg-[#E8F4FD] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[17px] font-semibold text-foreground">
              Google Drive Bridge &amp; Android Companion
            </h4>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                statusPillClass,
              )}
            >
              {gdriveStatus === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" />}
              <span>{statusLabel}</span>
            </span>
          </div>
          <p className="text-[15px] leading-relaxed text-foreground/75">
            Syncs <code className="font-mono text-xs">Budget Tracker/vault/meta.json</code> and pulls captures from{' '}
            <code className="font-mono text-xs">inbox/</code> directly in your own Google Drive—even when your phone or laptop is offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {gdriveStatus === 'connected' ? (
            <>
              <Button
                type="button"
                size="sm"
                className="rounded-full h-9 px-4 gap-1.5"
                disabled={isSyncing}
                onClick={() => void syncNow(true)}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
                {isSyncing ? 'Syncing…' : 'Sync Now'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="rounded-full h-9 px-3.5 bg-white/85 hover:bg-white text-foreground gap-1.5"
                onClick={disconnectGoogleDrive}
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              className="rounded-full h-9 px-4 gap-1.5"
              disabled={connecting || !clientIdDraft.trim()}
              onClick={() => void handleConnect()}
            >
              {connecting
                ? 'Connecting…'
                : gdriveStatus === 'needs_reconnect'
                  ? 'Reconnect Google Drive'
                  : 'Connect Google Drive'}
            </Button>
          )}
        </div>
      </div>

      {/* Sync freshness + APK download strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-foreground/75 tabular-nums">
          {gdriveStatus === 'connected'
            ? `Last Drive sync: ${formatSyncTime(gdriveLastSyncAt)} · Checks inbox every 60s`
            : 'Scoped to drive.file (only accesses the Budget Tracker folder created by this app).'}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={apkDownloadHref}
            download="budget-tracker-companion.apk"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-white/90 transition-colors"
          >
            <Smartphone className="h-3.5 w-3.5 text-sky-800" />
            <span>Download Android APK</span>
            <Download className="h-3 w-3 text-foreground/70" />
          </a>
          <a
            href={GITHUB_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sky-800 hover:underline underline-offset-4"
          >
            <span>Releases</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Collapsible OAuth Client ID configuration */}
      <div className="pt-2 border-t border-black/[0.06] space-y-3">
        <button
          type="button"
          onClick={() => setSetupOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold text-foreground/80 hover:text-foreground cursor-pointer"
        >
          <span>
            {gdriveClientId ? 'Google OAuth Client ID (configured)' : 'Configure Google OAuth Client ID (one-time)'}
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 text-foreground/70 transition-transform',
              setupOpen && 'rotate-180',
            )}
          />
        </button>

        {setupOpen && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="settings-gdrive-client-id" className="text-xs font-semibold text-foreground">
                  Web OAuth Client ID
                </Label>
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 hover:underline underline-offset-4"
                >
                  Open Google Cloud Console
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <Input
                id="settings-gdrive-client-id"
                value={clientIdDraft}
                onChange={(e) => {
                  setClientIdDraft(e.target.value);
                  setGdriveClientId(e.target.value);
                }}
                placeholder="1234567890-xxxxxxxx.apps.googleusercontent.com"
                className="h-10 bg-white border-0 rounded-xl font-mono text-xs"
              />
            </div>

            <ol className="text-xs leading-relaxed text-foreground/75 space-y-1 list-decimal pl-4">
              <li>
                In Google Cloud Console, enable <strong>Google Drive API</strong> and add your email as a Test User under OAuth Consent Screen.
              </li>
              <li>
                Create a <strong>Web application</strong> OAuth Client ID with Authorized JavaScript origin{' '}
                <code className="font-mono text-foreground">{currentOrigin}</code> and paste it above.
              </li>
              <li>
                In the same project, create an <strong>Android</strong> OAuth Client ID using package{' '}
                <code className="font-mono text-foreground">com.budgettracker.companion</code> and the SHA-1 shown inside the Android app&apos;s Settings screen.
              </li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
