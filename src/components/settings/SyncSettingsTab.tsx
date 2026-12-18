import { useState } from 'react';
import { ArrowRight, ChevronDown, ExternalLink, RefreshCw } from 'lucide-react';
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
import {
  SpaciousQrCaptureBlock,
  SpaciousVaultBlock,
} from '@/components/info/InfoActionWidgets';
import { GoogleDriveSyncCard } from './GoogleDriveSyncCard';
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

  const hasTodoistValues = Boolean(form.todoistToken.trim() || form.todoistInboxId.trim());
  const [todoistOpen, setTodoistOpen] = useState(hasTodoistValues);
  const [autoCleanupProcessed, setAutoCleanupProcessed] = useState<boolean>(() =>
    getProcessedAutoCleanupEnabled(),
  );

  const categoryNames = categories.length > 0 ? categories.map((c) => c.name) : CATEGORIES;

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
      {/* 0. Direct Google Drive Bridge & Android Companion */}
      {sync && (
        <section className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-[17px] font-semibold text-foreground">
              Google Drive &amp; Android Companion
            </h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Connect your Google Drive once so the Android app logs bank notifications, Google Wallet payments, receipts, and shared PDFs straight into your inbox.
            </p>
          </div>
          <GoogleDriveSyncCard sync={sync} />
        </section>
      )}

      {/* 1. Synced Disk Folder */}
      {sync && (
        <section className="space-y-3 pt-6 border-t border-border/60">
          <div className="space-y-1">
            <h3 className="text-[17px] font-semibold text-foreground">Synced Vault Folder</h3>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Auto-save your database to disk and import phone captures automatically—even while your laptop is closed.
            </p>
          </div>
          <SpaciousVaultBlock
            sync={sync}
            tintClass="bg-sky-500/[0.08] dark:bg-sky-400/[0.09]"
          />
          <div className="flex items-start justify-between gap-6 pt-2">
            <div className="space-y-0.5 max-w-xl">
              <Label
                htmlFor="settings-processed-auto-cleanup"
                className="text-[15px] font-medium text-foreground cursor-pointer"
              >
                Auto-delete processed files after {PROCESSED_RETENTION_DAYS} days
              </Label>
              <p className="text-[14px] leading-relaxed text-muted-foreground">
                Automatically remove archived files from <code className="font-mono text-xs">processed/</code> once they are {PROCESSED_RETENTION_DAYS} days old. Turn off to keep all receipts indefinitely.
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
        </section>
      )}

      {/* 2. Live QR Phone Pairing */}
      <section className="space-y-3 pt-6 border-t border-border/60">
        <div className="space-y-1">
          <h3 className="text-[17px] font-semibold text-foreground">Quick Capture (QR Pairing)</h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Pair any iPhone or Android in seconds for cash, paper receipts, and screenshots—no account needed.
          </p>
        </div>
        <SpaciousQrCaptureBlock
          connectionState={phoneSyncState}
          connectedPhones={connectedPhones}
          onPairingRegenerated={onPairingRegenerated}
        />
      </section>

      {/* 3. Optional Todoist Bridge Credentials (tucked cleanly unless needed) */}
      <section className="pt-6 border-t border-border/60 space-y-4">
        <button
          type="button"
          onClick={() => setTodoistOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
        >
          <div className="space-y-0.5">
            <p className="text-[16px] font-semibold text-foreground flex items-center gap-2">
              Todoist Bridge credentials
              <span className="text-xs font-medium text-muted-foreground">
                {hasTodoistValues ? '· Configured' : '· Optional fallback'}
              </span>
            </p>
            <p className="text-[14.5px] text-muted-foreground">
              Only needed if you route Shortcuts or MacroDroid through Todoist (e.g. Safari or Firefox).
            </p>
          </div>
          <ChevronDown
            className={cn(
              'h-5 w-5 text-muted-foreground transition-transform shrink-0',
              todoistOpen && 'rotate-180',
            )}
          />
        </button>

        {todoistOpen && (
          <div className="rounded-2xl bg-muted/40 p-5 sm:p-6 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="settings-todoist-token" className="text-sm font-medium">
                  Todoist API Token
                </Label>
                <a
                  href="https://app.todoist.com/app/settings/integrations/developer"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4"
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
                className="h-10 bg-background"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="settings-todoist-inbox" className="text-sm font-medium">
                    Sync Inbox Project ID
                  </Label>
                  <a
                    href="https://app.todoist.com/app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-4"
                  >
                    Open Todoist
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex gap-2">
                  <Input
                    id="settings-todoist-inbox"
                    value={form.todoistInboxId}
                    onChange={(e) => onUpdateField('todoistInboxId', e.target.value)}
                    placeholder="e.g. 6CrfcRgwQ9HHVXj8"
                    className="h-10 bg-background flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleTodoistSyncNow}
                    className="gap-1.5 h-10 shrink-0"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Sync
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Open your project in Todoist Web and copy the ID at the end of its URL.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="settings-todoist-wishlist" className="text-sm font-medium">
                  Wishlist Project ID (optional)
                </Label>
                <Input
                  id="settings-todoist-wishlist"
                  value={form.todoistProjectId}
                  onChange={(e) => onUpdateField('todoistProjectId', e.target.value)}
                  placeholder="e.g. 23000678"
                  className="h-10 bg-background"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Direct Link to Phone Sync Guide in Info */}
      {onOpenPhoneGuide && (
        <button
          type="button"
          onClick={onOpenPhoneGuide}
          className="group w-full text-left rounded-2xl bg-sky-500/[0.08] hover:bg-sky-500/[0.13] dark:bg-sky-400/[0.09] dark:hover:bg-sky-400/[0.14] px-6 py-4 flex items-center justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="space-y-0.5">
            <p className="text-[15.5px] font-semibold text-foreground">
              Need Apple Pay, Siri, or Android MacroDroid setup steps?
            </p>
            <p className="text-sm text-foreground/70">
              Open the Phone Sync guide in Help &amp; Setup for copyable templates and .macro files.
            </p>
          </div>
          <ArrowRight className="h-5 w-5 text-sky-700 dark:text-sky-300 group-hover:translate-x-1 transition-transform shrink-0" />
        </button>
      )}
    </div>
  );
}
