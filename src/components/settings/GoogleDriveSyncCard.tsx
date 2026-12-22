import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  Smartphone,
  Unlink,
} from 'lucide-react';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface GoogleDriveSyncCardProps {
  sync: SyncCoordinatorState;
  recommendedForBrowser?: boolean;
  isSafari?: boolean;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function GoogleDriveSyncCard({
  sync,
  recommendedForBrowser = false,
  isSafari = false,
}: GoogleDriveSyncCardProps) {
  const {
    gdriveStatus,
    gdriveClientId,
    gdriveEmail,
    gdriveLastSyncAt,
    isSyncing,
    connectGoogleDrive,
    disconnectGoogleDrive,
    syncNow,
  } = sync;

  const [connecting, setConnecting] = useState(false);

  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const apkDownloadHref = `${baseUrl.replace(/\/+$/, '')}/companion/budget-tracker-companion.apk`;

  const hasClientId = Boolean(gdriveClientId?.trim());

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await connectGoogleDrive();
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
      ? `Connected · ${gdriveEmail || 'Google Drive'}`
      : gdriveStatus === 'needs_reconnect'
        ? gdriveEmail
          ? `Paused · ${gdriveEmail}`
          : 'Session expired'
        : 'Not connected';

  return (
    <div className="rounded-3xl bg-[#E8F4FD] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-foreground">
              Google Drive
            </h4>
            {recommendedForBrowser && gdriveStatus !== 'connected' && (
              <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                {isSafari ? 'Recommended for Safari' : 'Recommended for this browser'}
              </span>
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                statusPillClass,
              )}
            >
              {gdriveStatus === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" />}
              {gdriveStatus === 'needs_reconnect' && <AlertCircle className="h-3.5 w-3.5" />}
              <span>{statusLabel}</span>
            </span>
          </div>
          <p className="text-sm leading-relaxed text-foreground/75">
            {gdriveStatus === 'needs_reconnect'
              ? 'Your Google Drive account is still linked, just waiting for you to sign in again so syncing can continue.'
              : recommendedForBrowser
                ? 'Works in Safari with one-click sign-in. Your data stays privately inside your own Google Drive.'
                : 'Best if you use Safari, an Android phone, or a Windows PC. Your data stays privately inside your own Google Drive.'}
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
                {isSyncing ? 'Syncing…' : 'Sync now'}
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
              disabled={connecting || !hasClientId}
              onClick={() => void handleConnect()}
            >
              {connecting
                ? 'Signing in…'
                : gdriveStatus === 'needs_reconnect'
                  ? 'Sign in again'
                  : 'Sign in with Google'}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-foreground/75 tabular-nums">
          {gdriveStatus === 'connected'
            ? `Last synced at ${formatSyncTime(gdriveLastSyncAt)}.`
            : hasClientId
              ? 'Budget Tracker only accesses its own folder in your Google Drive.'
              : 'Google Drive sign-in is not configured in this build yet.'}
        </div>

        <a
          href={apkDownloadHref}
          download="budget-tracker-companion.apk"
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-white/90 transition-colors"
        >
          <Smartphone className="h-3.5 w-3.5 text-sky-800" />
          <span>Get Android app</span>
          <Download className="h-3 w-3 text-foreground/70" />
        </a>
      </div>
    </div>
  );
}
