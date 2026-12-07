import {
  FolderSync,
  FolderOpen,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Unlink,
  Download,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';

interface VaultFolderCardProps {
  sync: SyncCoordinatorState;
  compact?: boolean;
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function VaultFolderCard({ sync, compact = false }: VaultFolderCardProps) {
  const {
    vaultSupported,
    vaultStatus,
    vaultFolderName,
    vaultLastSavedAt,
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
    <div className="rounded-xl border bg-card p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <FolderSync className="h-4 w-4 text-primary" />
              Synced Vault &amp; Inbox Folder
            </h3>
            <Badge variant="secondary" className="text-[10px] font-medium">
              Primary · $0 Zero-Account
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Bind one folder (e.g. <strong>iCloud Drive/BudgetTracker</strong>, <strong>OneDrive</strong>, <strong>Google Drive</strong>, or <strong>Syncthing</strong>) to auto-save <code>vault/budget.sqlite</code> on disk and automatically ingest phone captures from <code>inbox/</code>.
          </p>
        </div>

        <Badge
          variant="outline"
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium shrink-0 ${
            vaultStatus === 'connected'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
              : vaultStatus === 'needs_permission'
                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
                : 'bg-muted text-muted-foreground border-border'
          }`}
        >
          {vaultStatus === 'connected' ? (
            <>
              <CheckCircle2 className="h-3 w-3" />
              <span>{vaultFolderName || 'Connected'}</span>
            </>
          ) : vaultStatus === 'needs_permission' ? (
            <>
              <AlertTriangle className="h-3 w-3" />
              <span>Needs reconnect</span>
            </>
          ) : vaultStatus === 'unsupported' ? (
            <>
              <HardDrive className="h-3 w-3" />
              <span>Chrome / Edge only</span>
            </>
          ) : (
            <>
              <FolderOpen className="h-3 w-3" />
              <span>Not connected</span>
            </>
          )}
        </Badge>
      </div>

      {!vaultSupported ? (
        <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground leading-relaxed">
          Your current browser does not expose the desktop File System Access API (available in <strong>Chrome, Edge, Brave, and Arc</strong> on macOS &amp; Windows). Your database stays safe in local IndexedDB, and you can use <strong>WebRTC P2P Pairing</strong> or the <strong>Todoist HTTP Bridge</strong> below in any browser including Safari and Firefox.
        </div>
      ) : (
        <>
          {pendingDiskVault && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs">
              <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Existing vault database detected in &ldquo;{pendingDiskVault.folderName}/vault/budget.sqlite&rdquo;
                  </p>
                  <p className="text-[11px] opacity-90">
                    Last updated on disk: {new Date(pendingDiskVault.diskUpdatedAt).toLocaleString()}. Choose whether to load it into this browser or overwrite it with your current browser data.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs gap-1.5"
                  onClick={() => void restoreFromDiskVault()}
                >
                  <Download className="h-3.5 w-3.5" />
                  Load From Disk Vault
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => void overwriteDiskVault()}
                >
                  Keep Current Browser DB
                </Button>
              </div>
            </div>
          )}

          {vaultStatus === 'connected' ? (
            <div className="space-y-2.5">
              <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="font-medium text-foreground">
                    Folder: <code className="font-mono">{vaultFolderName}/</code>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Auto-saved to <code>vault/budget.sqlite</code> ({formatShortTime(vaultLastSavedAt)}) · Watching <code>inbox/</code> every 60s
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs gap-1.5"
                    disabled={isSyncing}
                    onClick={() => void syncNow(true)}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Syncing…' : 'Sync Now'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs gap-1 text-muted-foreground hover:text-destructive"
                    onClick={() => void disconnectVault()}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Disconnect
                  </Button>
                </div>
              </div>
              {!compact && (
                <p className="text-[11px] text-muted-foreground">
                  Drop JSON/JSONL captures (Apple Pay, Siri, MacroDroid), <code>.eml</code> files, or receipt photos into <code>{vaultFolderName}/inbox/</code> — they import automatically into <strong>Needs Review</strong> and archive into <code>processed/</code>.
                </p>
              )}
            </div>
          ) : vaultStatus === 'needs_permission' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs">
              <p className="text-muted-foreground">
                Browser restarted — click once to re-grant access to <strong className="text-foreground">{vaultFolderName}/</strong>.
              </p>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" className="h-7 text-xs gap-1.5" onClick={() => void reconnectVault()}>
                  <FolderOpen className="h-3.5 w-3.5" />
                  Reconnect Folder
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void disconnectVault()}>
                  Forget
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
              <div className="text-xs text-muted-foreground space-y-0.5">
                <p>Creates <code>vault/</code>, <code>inbox/</code>, <code>processed/</code>, and <code>failed/</code> inside your chosen folder.</p>
                {!compact && (
                  <p className="text-[11px]">
                    Tip: Pick a folder inside <strong>iCloud Drive</strong> (Mac + iPhone, or iCloud for Windows), <strong>OneDrive</strong>, <strong>Google Drive</strong>, or <strong>Syncthing</strong>.
                  </p>
                )}
              </div>
              <Button type="button" size="sm" className="h-8 text-xs gap-1.5 shrink-0" onClick={() => void connectVault()}>
                <FolderOpen className="h-3.5 w-3.5" />
                Connect Vault Folder
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
