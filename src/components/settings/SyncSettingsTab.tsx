import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { CATEGORIES } from '@/lib/categorizer';
import { fetchTodoistInbox } from '@/lib/todoistInboxSync';
import {
  PROCESSED_RETENTION_DAYS,
  getProcessedAutoCleanupEnabled,
  setProcessedAutoCleanupEnabled,
} from '@/lib/vaultFolderSync';
import type { PairingConfig, SyncConnectionState } from '@/lib/phoneSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { SpaciousQrCaptureBlock } from '@/components/info/InfoActionWidgets';
import { GoogleDriveSyncCard } from './GoogleDriveSyncCard';
import { PhonePairingQrCard } from './PhonePairingQrCard';
import type { PersistedSettingsForm } from './settingsTypes';

interface SyncSettingsTabProps {
  form: PersistedSettingsForm;
  onUpdateField: <K extends keyof PersistedSettingsForm>(key: K, value: PersistedSettingsForm[K]) => void;
  phoneSyncState: SyncConnectionState;
  connectedPhones: number;
  onPairingRegenerated?: (next: PairingConfig) => void;
  sync?: SyncCoordinatorState;
  onOpenPhoneGuide?: () => void;
}

export function SyncSettingsTab({
  form,
  onUpdateField,
  phoneSyncState,
  connectedPhones,
  onPairingRegenerated,
  sync,
  onOpenPhoneGuide,
}: SyncSettingsTabProps) {
  const {
    baseCurrency,
    accounts,
    transactions,
    projects,
    projectItems,
    categories,
    recurringTransactions,
    projectCategoriesEnabled,
    addTransaction,
    updateAccount,
  } = useData();

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [autoCleanupProcessed, setAutoCleanupProcessed] = useState<boolean>(() =>
    getProcessedAutoCleanupEnabled(),
  );

  const categoryNames = categories.length > 0 ? categories.map((c) => c.name) : CATEGORIES;

  const isVaultUnsupported = sync?.vaultStatus === 'unsupported';
  const isSafari =
    typeof navigator !== 'undefined' &&
    /safari/i.test(navigator.userAgent) &&
    !/chrome|chromium|crios|edg|opr|fxios|firefox/i.test(navigator.userAgent);

  const handleTodoistSyncNow = () => {
    void fetchTodoistInbox(
      addTransaction,
      accounts,
      updateAccount,
      true,
      form.todoistToken,
      form.todoistInboxId,
      form.aiToken,
      form.aiModel,
      categoryNames,
      baseCurrency,
      recurringTransactions,
      transactions,
      projects,
      projectItems,
      projectCategoriesEnabled,
    );
  };

  return (
    <div className="space-y-8">
      {/* Step 1: Connect your computer */}
      {sync && (
        <section className="space-y-4">
          <div className="space-y-1">
            <h3 className="text-[17px] font-semibold text-foreground">
              1. Choose how your computer syncs
            </h3>
            <p className="text-[14.5px] leading-relaxed text-muted-foreground">
              Pick one option below. Your financial data stays strictly in your own folder or Drive.
            </p>
          </div>

          {/* When browser doesn't support local folder picking (e.g. Safari), lead with Google Drive */}
          {isVaultUnsupported && (
            <GoogleDriveSyncCard
              sync={sync}
              recommendedForBrowser
              isSafari={isSafari}
            />
          )}

          {/* Synced Folder (iCloud Drive on Mac + iPhone) */}
          <div className="rounded-3xl bg-[#F4F3EF] p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-[17px] font-semibold text-foreground">
                    Synced Folder (iCloud Drive)
                  </h4>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                      sync.vaultStatus === 'connected'
                        ? 'bg-[#E7F8F0] text-emerald-800'
                        : sync.vaultStatus === 'needs_permission'
                          ? 'bg-[#FEF5E4] text-amber-800'
                          : 'bg-white text-foreground/75',
                    )}
                  >
                    {sync.vaultStatus === 'connected' && <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>
                      {sync.vaultStatus === 'connected'
                        ? sync.vaultFolderName || 'Connected'
                        : sync.vaultStatus === 'needs_permission'
                          ? 'Reconnect folder'
                          : sync.vaultStatus === 'unsupported'
                            ? 'Use Chrome or Edge'
                            : 'Not connected'}
                    </span>
                  </span>
                </div>
                <p className="text-[14.5px] leading-relaxed text-foreground/75">
                  {isVaultUnsupported
                    ? 'Safari does not allow web apps to pick local iCloud Drive folders. Use Google Drive above, or open Budget Tracker in Chrome or Edge to sync a local folder.'
                    : <>Best for Mac and iPhone. Pick your <strong className="font-semibold text-foreground">Budget Tracker</strong> folder in iCloud Drive—no sign-in needed.</>}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {sync.vaultStatus === 'connected' ? (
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
                ) : sync.vaultStatus === 'needs_permission' ? (
                  <Button
                    type="button"
                    size="sm"
                    className="rounded-full h-9 px-4 gap-1.5"
                    onClick={() => void sync.reconnectVault()}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Reconnect folder
                  </Button>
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
          </div>

          {/* Option B: Google Drive (1-tap Sign-In) */}
          {!isVaultUnsupported && <GoogleDriveSyncCard sync={sync} />}
        </section>
      )}

      {/* Step 2: Pair your phone */}
      {sync && (
        <section className="space-y-3 pt-6 border-t border-border/60">
          <div className="space-y-1">
            <h3 className="text-[17px] font-semibold text-foreground">
              2. Pair your phone
            </h3>
            <p className="text-[14.5px] leading-relaxed text-muted-foreground">
              Scan this code once from the Budget Tracker app on your phone to link it to this computer.
            </p>
          </div>
          <PhonePairingQrCard sync={sync} />
        </section>
      )}

      {/* Collapsed Advanced & Legacy Sync */}
      <section className="pt-6 border-t border-border/60 space-y-4">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
        >
          <div className="space-y-0.5">
            <p className="text-[15.5px] font-semibold text-foreground">
              Advanced &amp; legacy sync options
            </p>
            <p className="text-[13.5px] text-muted-foreground">
              Automatic receipt cleanup, browser-only Quick Capture QR, and Todoist inbox.
            </p>
          </div>
          <ChevronDown
            className={cn(
              'h-5 w-5 text-muted-foreground transition-transform shrink-0',
              advancedOpen && 'rotate-180',
            )}
          />
        </button>

        {advancedOpen && (
          <div className="space-y-6 pt-2">
            {sync && (
              <div className="flex items-start justify-between gap-6 rounded-2xl bg-[#F4F3EF] p-4 sm:p-5">
                <div className="space-y-0.5 max-w-xl">
                  <Label
                    htmlFor="settings-processed-auto-cleanup"
                    className="text-[14.5px] font-semibold text-foreground cursor-pointer"
                  >
                    Auto-delete processed files after {PROCESSED_RETENTION_DAYS} days
                  </Label>
                  <p className="text-[13.5px] leading-relaxed text-muted-foreground">
                    Remove archived receipts once they are {PROCESSED_RETENTION_DAYS} days old. Turn off to keep all receipts indefinitely.
                  </p>
                </div>
                <Switch
                  id="settings-processed-auto-cleanup"
                  size="default"
                  checked={autoCleanupProcessed}
                  onCheckedChange={(next) => {
                    setAutoCleanupProcessed(next);
                    setProcessedAutoCleanupEnabled(next);
                    toast.success(
                      next
                        ? `Processed files will auto-delete after ${PROCESSED_RETENTION_DAYS} days`
                        : 'Processed files will be kept indefinitely',
                    );
                  }}
                  className="mt-0.5"
                />
              </div>
            )}

            {/* Legacy Live QR (browser PWA) */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-foreground">
                Browser Quick Capture (Live QR)
              </h4>
              <SpaciousQrCaptureBlock
                connectionState={phoneSyncState}
                connectedPhones={connectedPhones}
                onPairingRegenerated={onPairingRegenerated}
              />
            </div>

            {/* Todoist Bridge */}
            <div className="rounded-2xl bg-[#F4F3EF] p-5 space-y-4">
              <div className="space-y-0.5">
                <h4 className="text-sm font-semibold text-foreground">Todoist inbox (optional)</h4>
                <p className="text-xs text-muted-foreground">
                  Only needed if you route older automations through Todoist.
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="settings-todoist-token" className="text-xs font-semibold">
                    Todoist API Token
                  </Label>
                  <a
                    href="https://app.todoist.com/app/settings/integrations/developer"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline underline-offset-4"
                  >
                    Get token in Todoist
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <Input
                  id="settings-todoist-token"
                  type="password"
                  value={form.todoistToken}
                  onChange={(e) => onUpdateField('todoistToken', e.target.value)}
                  placeholder="Paste your Todoist API token"
                  className="h-10 bg-white border-0 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="settings-todoist-inbox" className="text-xs font-semibold">
                    Sync Inbox Project ID
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="settings-todoist-inbox"
                      value={form.todoistInboxId}
                      onChange={(e) => onUpdateField('todoistInboxId', e.target.value)}
                      placeholder="e.g. 6CrfcRgwQ9HHVXj8"
                      className="h-10 bg-white border-0 rounded-xl flex-1"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleTodoistSyncNow}
                      className="gap-1.5 h-10 shrink-0 rounded-full bg-white hover:bg-white/90"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Sync
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="settings-todoist-wishlist" className="text-xs font-semibold">
                    Wishlist Project ID (optional)
                  </Label>
                  <Input
                    id="settings-todoist-wishlist"
                    value={form.todoistProjectId}
                    onChange={(e) => onUpdateField('todoistProjectId', e.target.value)}
                    placeholder="e.g. 23000678"
                    className="h-10 bg-white border-0 rounded-xl"
                  />
                </div>
              </div>
            </div>

            {onOpenPhoneGuide && (
              <button
                type="button"
                onClick={onOpenPhoneGuide}
                className="group w-full text-left rounded-2xl bg-[#E8F4FD] hover:bg-[#DCEEFB] px-5 py-4 flex items-center justify-between gap-4 transition-colors cursor-pointer"
              >
                <div className="space-y-0.5">
                  <p className="text-[14.5px] font-semibold text-foreground">
                    Open the full Phone Sync guide
                  </p>
                  <p className="text-xs text-foreground/75">
                    Detailed steps and legacy automation files in Help &amp; Setup.
                  </p>
                </div>
                <ArrowRight className="h-5 w-5 text-sky-800 group-hover:translate-x-1 transition-transform shrink-0" />
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
