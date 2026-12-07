import { useState, useRef, type ChangeEvent } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '@/contexts/DataContext';
import { exportDatabaseBytes } from '@/lib/database';
import { createBackupBundle, buildTransactionsCsv, triggerFileDownload } from '@/lib/backup';
import type { SyncCoordinatorState } from '@/lib/syncCoordinator';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { InfoInlineCode, InfoLiveStatus } from '@/components/info/InfoPrimitives';

interface DataBackupsSettingsTabProps {
  persisted: boolean | null;
  sync?: SyncCoordinatorState;
  onGoToSyncTab: () => void;
  onCloseModal: () => void;
}

export function DataBackupsSettingsTab({
  persisted,
  sync,
  onGoToSyncTab,
  onCloseModal,
}: DataBackupsSettingsTabProps) {
  const { accounts, transactions, projects, restoreFromBackup, resetAllLocalData } = useData();
  const [includeSecretsInBackup, setIncludeSecretsInBackup] = useState(false);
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
      {/* 1. Local Storage & Vault Status */}
      <section className="rounded-2xl bg-teal-500/[0.08] dark:bg-teal-400/[0.09] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[17px] font-semibold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            Local Storage Status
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
          Your SQLite database lives privately inside this browser at{' '}
          <InfoInlineCode>{currentOrigin || 'this URL'}</InfoInlineCode>.
          {sync && sync.vaultSupported && sync.vaultStatus !== 'connected' && (
            <>
              {' '}
              <button
                type="button"
                onClick={onGoToSyncTab}
                className="font-medium text-teal-700 dark:text-teal-300 underline underline-offset-4 cursor-pointer"
              >
                Connect a synced folder
              </button>{' '}
              for automatic disk backups.
            </>
          )}
        </p>
      </section>

      {/* 2. Export & Backup */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-[17px] font-semibold text-foreground">Export &amp; backup</h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Download a copy anytime—always back up before clearing browser data or switching computers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button type="button" onClick={handleExportJsonBackup} className="gap-2">
            <Download className="h-4 w-4" />
            Full Backup (.json)
          </Button>
          <Button type="button" variant="secondary" onClick={handleExportSqlite} className="gap-2">
            <Database className="h-4 w-4" />
            SQLite (.sqlite)
          </Button>
          <Button type="button" variant="secondary" onClick={handleExportCsv} className="gap-2">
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
            Include Todoist &amp; Gemini API keys in JSON backup (keep file private if enabled)
          </Label>
        </div>
      </section>

      {/* 3. Restore Backup */}
      <section className="pt-6 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-lg">
          <h3 className="text-[17px] font-semibold text-foreground">Restore from backup</h3>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Import a previously exported <InfoInlineCode>.json</InfoInlineCode> file. Replaces your current browser data.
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
          className="gap-2 shrink-0"
        >
          <Upload className="h-4 w-4" />
          {restoring ? 'Restoring…' : 'Import Backup (.json)'}
        </Button>
      </section>

      {/* 4. Danger Zone */}
      <section className="rounded-2xl bg-rose-500/[0.08] dark:bg-rose-500/[0.11] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-lg">
          <h3 className="text-[16px] font-semibold text-destructive">Reset local data</h3>
          <p className="text-[14.5px] leading-relaxed text-foreground/75">
            Permanently wipe all accounts, transactions, projects, and settings stored in this browser.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {confirmReset && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmReset(false)}
              className="gap-1.5"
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
            className="gap-1.5"
          >
            <Trash2 className="h-4 w-4" />
            {confirmReset ? 'Confirm Wipe' : 'Reset Data'}
          </Button>
        </div>
      </section>
    </div>
  );
}
