import { useState, useRef, type ChangeEvent } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { exportDatabaseBytes } from '@/lib/database';
import { createBackupBundle, buildTransactionsCsv, triggerFileDownload } from '@/lib/backup';
import {
  PROCESSED_RETENTION_DAYS,
  getProcessedAutoCleanupEnabled,
  setProcessedAutoCleanupEnabled,
} from '@/lib/vaultFolderSync';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { InfoInlineCode, InfoLiveStatus } from '@/components/info/InfoPrimitives';

interface DataBackupsSettingsTabProps {
  persisted: boolean | null;
  sync?: SyncCoordinatorState;
  onGoToPhoneTab: () => void;
  onOpenOnboarding: () => void;
  onCloseModal: () => void;
  onSaved: () => void;
}

export function DataBackupsSettingsTab({
  persisted,
  sync,
  onGoToPhoneTab,
  onOpenOnboarding,
  onCloseModal,
  onSaved,
}: DataBackupsSettingsTabProps) {
  const { accounts, transactions, projects, restoreFromBackup, resetAllLocalData } = useData();
  const [includeSecretsInBackup, setIncludeSecretsInBackup] = useState(false);
  const [autoCleanupProcessed, setAutoCleanupProcessed] = useState<boolean>(() =>
    getProcessedAutoCleanupEnabled(),
  );
  const [restoring, setRestoring] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleExportJsonBackup = () => {
    try {
      const bundle = createBackupBundle({ includeSecrets: includeSecretsInBackup });
      const dateStr = new Date().toISOString().split('T')[0];
      triggerFileDownload(
        `budget-tracker-backup-${dateStr}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json',
      );
      toast.success('Full backup downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export backup');
    }
  };

  const handleExportSqlite = () => {
    const bytes = exportDatabaseBytes();
    if (!bytes) {
      toast.error('Database not ready');
      return;
    }
    const dateStr = new Date().toISOString().split('T')[0];
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    triggerFileDownload(`budget-tracker-${dateStr}.sqlite`, copy.buffer, 'application/x-sqlite3');
    toast.success('SQLite database downloaded');
  };

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(transactions, accounts, projects);
    const dateStr = new Date().toISOString().split('T')[0];
    triggerFileDownload(`budget-tracker-transactions-${dateStr}.csv`, csv, 'text/csv;charset=utf-8');
    toast.success(`Exported ${transactions.length} transactions to CSV`);
  };

  const handleBackupFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      await restoreFromBackup(text);
      toast.success('Backup restored successfully');
      onCloseModal();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to restore backup');
    } finally {
      setRestoring(false);
    }
  };

  const handleResetAll = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    try {
      await resetAllLocalData();
      setConfirmReset(false);
      onCloseModal();
      toast.success('All local data cleared');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Local Storage Status */}
      <section className="rounded-3xl bg-[#E6FAF6] p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground inline-flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
            Local storage status
          </h3>
          <InfoLiveStatus
            tone={sync?.vaultStatus === 'connected' || persisted ? 'emerald' : 'amber'}
          >
            {sync?.vaultStatus === 'connected'
              ? `Auto-saving to ${sync.vaultFolderName ?? 'Vault'}/`
              : persisted === null
                ? 'Checking…'
                : persisted
                  ? 'Persistent browser storage'
                  : 'Standard browser storage'}
          </InfoLiveStatus>
        </div>
        <p className="text-[15px] leading-relaxed text-foreground/75">
          Your database is stored privately inside this browser at{' '}
          <InfoInlineCode>{currentOrigin || 'this URL'}</InfoInlineCode>.
          {sync && sync.vaultSupported && sync.vaultStatus !== 'connected' && (
            <>
              {' '}
              <button
                type="button"
                onClick={onGoToPhoneTab}
                className="font-semibold text-teal-800 underline underline-offset-4 cursor-pointer"
              >
                Connect a synced folder
              </button>{' '}
              to keep automatic copies on your computer.
            </>
          )}
        </p>
      </section>

      {/* 2. Export & Backup */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground tracking-[-0.015em]">
            Export &amp; backup
          </h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Save a copy before clearing your browser data or switching computers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button type="button" onClick={handleExportJsonBackup} className="rounded-full gap-2">
            <Download className="h-4 w-4" />
            Full Backup (.json)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={handleExportSqlite}
            className="rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] gap-2"
          >
            <Database className="h-4 w-4" />
            SQLite (.sqlite)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={handleExportCsv}
            className="rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] gap-2"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Spreadsheet (.csv)
          </Button>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <Switch
            id="settings-include-secrets"
            size="default"
            checked={includeSecretsInBackup}
            onCheckedChange={setIncludeSecretsInBackup}
          />
          <Label
            htmlFor="settings-include-secrets"
            className="text-sm text-muted-foreground cursor-pointer leading-snug"
          >
            Include Gemini API key in JSON backup
          </Label>
        </div>
      </section>

      {/* 3. Restore Backup */}
      <section className="pt-6 border-t border-border/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-lg">
          <h3 className="text-base font-semibold text-foreground">Restore from backup</h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Load a saved <InfoInlineCode>.json</InfoInlineCode> backup file. This replaces the data currently in this browser.
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleBackupFileSelected}
          className="hidden"
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={restoring}
          className="rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] gap-2 shrink-0"
        >
          <Upload className="h-4 w-4" />
          {restoring ? 'Restoring…' : 'Import Backup (.json)'}
        </Button>
      </section>

      {/* 4. Processed Receipt Cleanup */}
      <section className="pt-6 border-t border-border/45">
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1 max-w-xl">
            <Label
              htmlFor="settings-processed-auto-cleanup"
              className="text-base font-semibold text-foreground cursor-pointer"
            >
              Auto-delete processed receipts after {PROCESSED_RETENTION_DAYS} days
            </Label>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Automatically clear out old receipt files after {PROCESSED_RETENTION_DAYS} days once they&apos;ve been imported. Turn this off if you want to keep every file.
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
                  ? `Processed receipts will auto-delete after ${PROCESSED_RETENTION_DAYS} days`
                  : 'Processed receipts will be kept indefinitely',
              );
              onSaved();
            }}
            className="mt-1 shrink-0"
          />
        </div>
      </section>

      {/* 5. Setup Studio & Sample Data */}
      <section className="rounded-3xl bg-[#E7F8F0] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h3 className="text-base font-semibold text-foreground">Setup studio &amp; sample data</h3>
          <p className="text-sm leading-relaxed text-foreground/75">
            Open the guided setup again anytime to add starter accounts or explore with sample data.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={onOpenOnboarding}
          className="gap-2 shrink-0 rounded-full bg-white hover:bg-white/90 text-foreground"
        >
          <PlayCircle className="h-4 w-4 text-emerald-700" />
          <span>Open Setup Studio</span>
        </Button>
      </section>

      {/* 6. Danger Zone */}
      <section className="rounded-3xl bg-[#FFEBEF] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-lg">
          <h3 className="text-base font-semibold text-rose-800">Reset local data</h3>
          <p className="text-sm leading-relaxed text-foreground/75">
            Permanently remove all accounts, transactions, projects, and settings stored in this browser.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {confirmReset && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmReset(false)}
              className="rounded-full gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void handleResetAll()}
            className="rounded-full gap-1.5"
          >
            <Trash2 className="h-4 w-4" />
            {confirmReset ? 'Confirm Wipe' : 'Reset Data'}
          </Button>
        </div>
      </section>
    </div>
  );
}
