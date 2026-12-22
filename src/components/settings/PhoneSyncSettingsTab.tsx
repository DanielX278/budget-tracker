import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { GoogleDriveSyncCard } from './GoogleDriveSyncCard';
import { PhonePairingQrCard } from './PhonePairingQrCard';

type SyncMethodChoice = 'icloud' | 'gdrive';

interface PhoneSyncSettingsTabProps {
  sync?: SyncCoordinatorState;
  onOpenPhoneGuide?: () => void;
}

function formatSyncTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function PhoneSyncSettingsTab({
  sync,
  onOpenPhoneGuide,
}: PhoneSyncSettingsTabProps) {
  const isVaultUnsupported = sync?.vaultStatus === 'unsupported';
  const isSafari =
    typeof navigator !== 'undefined' &&
    /safari/i.test(navigator.userAgent) &&
    !/chrome|chromium|crios|edg|opr|fxios|firefox/i.test(navigator.userAgent);

  const folderConnected = sync?.vaultStatus === 'connected';
  const folderPaused = sync?.vaultStatus === 'needs_permission';
  const gdriveConnected = sync?.gdriveStatus === 'connected';
  const gdrivePaused = sync?.gdriveStatus === 'needs_reconnect';

  const [choice, setChoice] = useState<SyncMethodChoice>(() => {
    if (isVaultUnsupported) return 'gdrive';
    if (!folderConnected && !folderPaused && (gdriveConnected || gdrivePaused)) {
      return 'gdrive';
    }
    return 'icloud';
  });

  const lastFolderTime = formatSyncTime(sync?.vaultLastSavedAt ?? null);
  const lastDriveTime = formatSyncTime(sync?.gdriveLastSyncAt ?? null);

  return (
    <div className="space-y-8">
      {/* Step 1: Current status + Either/Or selector */}
      {sync && (
        <section className="space-y-4">
          {/* Unmistakable top status banner */}
          {folderPaused ? (
            <div className="rounded-3xl bg-[#FEF5E4] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 max-w-lg">
                <AlertCircle className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    Your {sync.vaultFolderName || 'Budget Tracker'} folder is linked, but paused
                  </p>
                  <p className="text-xs leading-relaxed text-foreground/75">
                    Browsers pause local folder access whenever you reload or reopen the tab. Click Reconnect to resume syncing — your link is still saved.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                className="rounded-full h-9 px-4 gap-1.5 shrink-0"
                onClick={() => void sync.reconnectVault()}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Reconnect
              </Button>
            </div>
          ) : gdrivePaused ? (
            <div className="rounded-3xl bg-[#FEF5E4] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 max-w-lg">
                <AlertCircle className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    Google Drive{sync.gdriveEmail ? ` (${sync.gdriveEmail})` : ''} is linked, but your session expired
                  </p>
                  <p className="text-xs leading-relaxed text-foreground/75">
                    Sign in again to keep syncing between this computer and your phone.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                className="rounded-full h-9 px-4 shrink-0"
                onClick={() => void sync.connectGoogleDrive()}
              >
                Sign in again
              </Button>
            </div>
          ) : folderConnected || gdriveConnected ? (
            <div className="rounded-3xl bg-[#E7F8F0] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <p className="text-sm text-foreground">
                  <span className="font-semibold">
                    Syncing via{' '}
                    {folderConnected && gdriveConnected
                      ? 'iCloud Drive & Google Drive'
                      : folderConnected
                        ? sync.vaultFolderName || 'iCloud Drive'
                        : sync.gdriveEmail || 'Google Drive'}
                  </span>
                  {(folderConnected ? lastFolderTime : lastDriveTime) && (
                    <span className="text-foreground/75 tabular-nums">
                      {' '}· last saved at {folderConnected ? lastFolderTime : lastDriveTime}
                    </span>
                  )}
                  <span className="block text-xs text-foreground/75 mt-0.5">
                    You&apos;re all set — syncing with one method is all you need.
                  </span>
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#F4F3EF] px-5 py-3.5 text-sm text-foreground/75">
              Not syncing yet. Choose either iCloud Drive or Google Drive below — you only need one.
            </div>
          )}

          {/* Heading + Either/Or switcher */}
          <div className="space-y-3 pt-1">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
                1. Choose one sync method
              </h3>
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                Pick either iCloud Drive or Google Drive. Setting up just one is enough to sync your computer and phone.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Sync method"
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#F4F3EF] p-1"
            >
              {(
                [
                  {
                    id: 'icloud' as const,
                    label: 'iCloud Drive',
                    dot: folderConnected
                      ? 'bg-emerald-700'
                      : folderPaused
                        ? 'bg-amber-700'
                        : null,
                  },
                  {
                    id: 'gdrive' as const,
                    label: 'Google Drive',
                    dot: gdriveConnected
                      ? 'bg-emerald-700'
                      : gdrivePaused
                        ? 'bg-amber-700'
                        : null,
                  },
                ]
              ).map((option) => {
                const selected = choice === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setChoice(option.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'bg-white text-foreground shadow-[0_1px_4px_rgba(22,24,29,0.08)]'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {option.dot && (
                      <span
                        aria-hidden="true"
                        className={cn('h-2 w-2 rounded-full shrink-0', option.dot)}
                      />
                    )}
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Only the selected option's card is displayed */}
          {choice === 'icloud' ? (
            <div className="rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-semibold text-foreground">
                      iCloud Drive folder
                    </h4>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                        folderConnected
                          ? 'bg-[#E7F8F0] text-emerald-800'
                          : folderPaused
                            ? 'bg-[#FEF5E4] text-amber-800'
                            : 'bg-white text-foreground/75',
                      )}
                    >
                      {folderConnected && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {folderPaused && <AlertCircle className="h-3.5 w-3.5" />}
                      <span>
                        {folderConnected
                          ? `Connected · ${sync.vaultFolderName || 'Budget Tracker'}`
                          : folderPaused
                            ? `Paused · ${sync.vaultFolderName || 'Budget Tracker'}`
                            : sync.vaultStatus === 'unsupported'
                              ? 'Chrome or Edge required'
                              : 'Not connected'}
                      </span>
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed text-foreground/75">
                    {isVaultUnsupported
                      ? 'Safari doesn\'t let web apps pick local folders. Switch to Google Drive above, or open Budget Tracker in Chrome or Edge.'
                      : folderPaused
                        ? 'Your folder is still linked, just paused because the browser tab was reloaded. Click Reconnect to pick up right where you left off.'
                        : <>Best if you use a Mac and iPhone. Select your <strong className="font-semibold text-foreground">Budget Tracker</strong> folder in iCloud Drive — no sign-in required.</>}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {folderConnected ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full h-9 px-4 gap-1.5"
                        disabled={sync.isSyncing}
                        onClick={() => void sync.syncNow(true)}
                      >
                        <RefreshCw className={cn('h-3.5 w-3.5', sync.isSyncing && 'animate-spin')} />
                        {sync.isSyncing ? 'Syncing…' : 'Sync now'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="rounded-full h-9 px-3.5 bg-white hover:bg-white/90 text-foreground gap-1.5"
                        onClick={() => void sync.disconnectVault()}
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        Disconnect
                      </Button>
                    </>
                  ) : folderPaused ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full h-9 px-4 gap-1.5"
                        onClick={() => void sync.reconnectVault()}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Reconnect
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="rounded-full h-9 px-3.5 bg-white hover:bg-white/90 text-foreground gap-1.5"
                        onClick={() => void sync.disconnectVault()}
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        Unlink
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full h-9 px-4 gap-1.5"
                      disabled={sync.vaultStatus === 'unsupported'}
                      onClick={() => void sync.connectVault()}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Choose folder
                    </Button>
                  )}
                </div>
              </div>

              {folderConnected && lastFolderTime && (
                <p className="text-xs text-foreground/75 tabular-nums">
                  Last saved at {lastFolderTime}.
                </p>
              )}

              {sync.vaultStatus === 'disconnected' && (
                <p className="text-xs text-muted-foreground leading-relaxed pt-1 border-t border-border/45">
                  Folder links are remembered per browser — if you switched browsers or opened a different web address, link your folder again here.
                </p>
              )}
            </div>
          ) : (
            <GoogleDriveSyncCard
              sync={sync}
              recommendedForBrowser={isVaultUnsupported}
              isSafari={isSafari}
            />
          )}
        </section>
      )}

      {/* Step 2: Pair your phone */}
      {sync && (
        <section className="space-y-3 pt-6 border-t border-border/45">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
              2. Pair your phone
            </h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Scan this code once from your phone to connect it to this computer.
            </p>
          </div>
          <PhonePairingQrCard sync={sync} />
        </section>
      )}

      {/* Phone Sync Guide link */}
      {onOpenPhoneGuide && (
        <button
          type="button"
          onClick={onOpenPhoneGuide}
          className="group w-full text-left rounded-3xl bg-[#E8F4FD] hover:bg-[#DCEEFB] px-5 py-4 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <span className="text-sm font-semibold text-foreground">
            Need help setting up? Open the Phone Sync guide
          </span>
          <ArrowRight className="h-5 w-5 text-sky-800 group-hover:translate-x-1 transition-transform shrink-0" />
        </button>
      )}
    </div>
  );
}
