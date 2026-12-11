/**
 * Unified Desktop Sync Coordinator hook.
 *
 * Orchestrates:
 * 1. Unified Vault + Inbox Folder (File System Access API auto-save + inbox scan)
 * 2. Todoist HTTP Bridge (periodic + focus polling, not just once at startup)
 * 3. Manual "Sync Now" trigger with clean toast feedback
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import type { Account, Currency, Project, ProjectItem, RecurringTransaction, Transaction } from './types';
import { exportDatabaseBytes, onDBPersisted } from './database';
import { fetchTodoistInbox } from './todoistInboxSync';
import {
  isVaultFolderSupported,
  loadStoredVaultHandle,
  clearStoredVaultHandle,
  queryVaultPermission,
  requestVaultPermission,
  pickVaultFolderDetailed,
  type VaultCloudHint,
  writeVaultSnapshot,
  readVaultSnapshot,
  scanVaultInbox,
  getLastVaultSavedAt,
  type FsDirectoryHandle,
  type VaultConnectionStatus,
} from './vaultFolderSync';

export interface SyncCoordinatorParams {
  loading: boolean;
  addTransaction: (tx: Omit<Transaction, 'id'>) => string;
  accounts: Account[];
  updateAccount: (account: Account) => void;
  categoryNames: string[];
  baseCurrency: Currency;
  recurringTransactions: RecurringTransaction[];
  transactions: Transaction[];
  projects: Project[];
  projectItems: ProjectItem[];
  useProjectCategories: boolean;
  restoreFromSqliteBytes: (bytes: Uint8Array) => Promise<void>;
}

export interface PendingDiskVaultPrompt {
  folderName: string;
  diskUpdatedAt: string;
  sqliteBytes: Uint8Array;
}

export interface SyncCoordinatorState {
  vaultSupported: boolean;
  vaultStatus: VaultConnectionStatus;
  vaultFolderName: string | null;
  vaultCloudHint: (VaultCloudHint & { pickedName: string }) | null;
  vaultLastSavedAt: string | null;
  lastSyncAt: string | null;
  isSyncing: boolean;
  pendingDiskVault: PendingDiskVaultPrompt | null;
  connectVault: () => Promise<void>;
  reconnectVault: () => Promise<void>;
  disconnectVault: () => Promise<void>;
  restoreFromDiskVault: () => Promise<void>;
  overwriteDiskVault: () => Promise<void>;
  syncNow: (manual?: boolean) => Promise<void>;
}

const POLL_INTERVAL_MS = 60_000;
const AUTO_SAVE_DEBOUNCE_MS = 800;

export function useSyncCoordinator(params: SyncCoordinatorParams): SyncCoordinatorState {
  const vaultSupported = isVaultFolderSupported();
  const [vaultStatus, setVaultStatus] = useState<VaultConnectionStatus>(
    vaultSupported ? 'disconnected' : 'unsupported',
  );
  const [vaultFolderName, setVaultFolderName] = useState<string | null>(null);
  const [vaultCloudHint, setVaultCloudHint] = useState<(VaultCloudHint & { pickedName: string }) | null>(null);
  const [vaultLastSavedAt, setVaultLastSavedAt] = useState<string | null>(() => getLastVaultSavedAt());
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingDiskVault, setPendingDiskVault] = useState<PendingDiskVaultPrompt | null>(null);

  const handleRef = useRef<FsDirectoryHandle | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextAutoSaveRef = useRef(false);
  const paramsRef = useRef(params);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const flushVaultSave = useCallback(async (explicitBytes?: Uint8Array) => {
    const handle = handleRef.current;
    if (!handle) return;
    const bytes = explicitBytes ?? exportDatabaseBytes();
    if (!bytes) return;
    try {
      const savedAt = await writeVaultSnapshot(handle, bytes, {
        accounts: paramsRef.current.accounts,
        baseCurrency: paramsRef.current.baseCurrency,
      });
      setVaultLastSavedAt(savedAt);
    } catch (err) {
      console.warn('Vault auto-save failed:', err);
    }
  }, []);

  const scheduleVaultSave = useCallback((bytes?: Uint8Array) => {
    if (!handleRef.current) return;
    if (suppressNextAutoSaveRef.current) {
      suppressNextAutoSaveRef.current = false;
      return;
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushVaultSave(bytes);
    }, AUTO_SAVE_DEBOUNCE_MS);
  }, [flushVaultSave]);

  const runInboxSync = useCallback(async (manual = false) => {
    const cur = paramsRef.current;
    if (cur.loading) return;

    setIsSyncing(true);
    let folderImported = 0;
    let folderDuplicates = 0;
    let folderFailed = 0;
    let ranAnyAdapter = false;

    try {
      // 1. Scan Vault Inbox Folder (if connected)
      const handle = handleRef.current;
      if (handle && vaultStatus === 'connected') {
        ranAnyAdapter = true;
        const folderRes = await scanVaultInbox(handle, {
          addTransaction: cur.addTransaction,
          accounts: cur.accounts,
          updateAccount: cur.updateAccount,
          categoryNames: cur.categoryNames,
          defaultCurrency: cur.baseCurrency,
          recurringTransactions: cur.recurringTransactions,
          transactions: cur.transactions,
          projects: cur.projects,
          projectItems: cur.projectItems,
          useProjectCategories: cur.useProjectCategories,
        });
        folderImported = folderRes.importedCount;
        folderDuplicates = folderRes.duplicateCount;
        folderFailed = folderRes.failedCount;
      }

      // 2. Poll Todoist HTTP Bridge (if configured)
      const hasTodoist =
        typeof localStorage !== 'undefined' &&
        Boolean(localStorage.getItem('budgetTracker_todoistToken')?.trim()) &&
        Boolean(localStorage.getItem('budgetTracker_todoistInboxId')?.trim());

      if (hasTodoist) {
        ranAnyAdapter = true;
        await fetchTodoistInbox(
          cur.addTransaction,
          cur.accounts,
          cur.updateAccount,
          manual && !handle,
          undefined,
          undefined,
          undefined,
          undefined,
          cur.categoryNames,
          cur.baseCurrency,
          cur.recurringTransactions,
          cur.transactions,
          cur.projects,
          cur.projectItems,
          cur.useProjectCategories,
        );
      }

      if (folderImported > 0) {
        toast.success(
          `Imported ${folderImported} capture${folderImported > 1 ? 's' : ''} from Inbox folder${
            folderDuplicates > 0 ? ` (${folderDuplicates} duplicate${folderDuplicates > 1 ? 's' : ''} skipped)` : ''
          }`,
        );
      } else if (manual && folderFailed > 0) {
        toast.warning(
          `${folderFailed} inbox file${folderFailed > 1 ? 's' : ''} could not be parsed (moved to failed/).`,
        );
      } else if (manual && handle && !hasTodoist) {
        toast.info(
          folderDuplicates > 0
            ? `Inbox checked (${folderDuplicates} duplicate${folderDuplicates > 1 ? 's' : ''} skipped).`
            : 'Inbox folder is up to date.',
        );
      } else if (manual && !ranAnyAdapter) {
        toast.info('Connect a Vault Folder or Todoist Bridge in Settings → Sync & AI to sync async captures.');
      }

      if (ranAnyAdapter) {
        setLastSyncAt(new Date().toISOString());
      }
    } finally {
      setIsSyncing(false);
    }
  }, [vaultStatus]);

  // Restore saved vault handle on initial mount
  useEffect(() => {
    if (!vaultSupported || params.loading) return;
    let active = true;

    void loadStoredVaultHandle().then(async (handle) => {
      if (!active || !handle) return;
      handleRef.current = handle;
      setVaultFolderName(handle.name);
      const perm = await queryVaultPermission(handle);
      if (!active) return;

      if (perm === 'granted') {
        setVaultStatus('connected');
        // Check if disk vault is newer than local last-saved timestamp (e.g. edited on another machine)
        const existing = await readVaultSnapshot(handle);
        const localSaved = getLastVaultSavedAt();
        if (
          active &&
          existing &&
          existing.meta?.updatedAt &&
          (!localSaved || existing.meta.updatedAt > localSaved)
        ) {
          setPendingDiskVault({
            folderName: handle.name,
            diskUpdatedAt: existing.meta.updatedAt,
            sqliteBytes: existing.sqliteBytes,
          });
        }
      } else {
        setVaultStatus('needs_permission');
      }
    });

    return () => {
      active = false;
    };
  }, [vaultSupported, params.loading]);

  // Subscribe to SQLite persists for automatic debounced writes to `vault/budget.sqlite`
  useEffect(() => {
    if (vaultStatus !== 'connected') return;
    const unsubscribe = onDBPersisted((bytes) => {
      scheduleVaultSave(bytes);
    });
    return () => {
      unsubscribe();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [vaultStatus, scheduleVaultSave]);

  // Run initial sync on load, window focus, and periodic 60s poll when tab is visible
  const initialSyncDoneRef = useRef(false);
  useEffect(() => {
    if (params.loading) return;

    if (!initialSyncDoneRef.current) {
      initialSyncDoneRef.current = true;
      void runInboxSync(false);
    } else if (vaultStatus === 'connected') {
      // Newly connected / reconnected vault → scan immediately
      void runInboxSync(false);
    }

    const onFocusOrVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runInboxSync(false);
      }
    };

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runInboxSync(false);
      }
    }, POLL_INTERVAL_MS);

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [params.loading, vaultStatus, runInboxSync]);

  const connectVault = useCallback(async () => {
    if (!vaultSupported) {
      toast.error('Direct folder sync requires Chrome, Edge, Brave, or Arc on desktop.');
      return;
    }
    try {
      const picked = await pickVaultFolderDetailed();
      if (!picked) return;
      const { handle } = picked;
      setVaultCloudHint({ ...picked.cloud, pickedName: picked.pickedName });
      handleRef.current = handle;
      setVaultFolderName(handle.name);

      // Check whether this folder already contains an existing `vault/budget.sqlite`
      const existing = await readVaultSnapshot(handle);
      if (existing) {
        setVaultStatus('connected');
        setPendingDiskVault({
          folderName: handle.name,
          diskUpdatedAt: existing.meta?.updatedAt ?? new Date(existing.lastModified).toISOString(),
          sqliteBytes: existing.sqliteBytes,
        });
        toast.info(`Connected "${handle.name}" — existing vault database found on disk.`);
      } else {
        setVaultStatus('connected');
        await flushVaultSave();
        toast.success(`Vault connected to "${handle.name}" (vault/ & inbox/ ready).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not connect Vault folder');
    }
  }, [vaultSupported, flushVaultSave]);

  const reconnectVault = useCallback(async () => {
    const handle = handleRef.current ?? (await loadStoredVaultHandle());
    if (!handle) {
      await connectVault();
      return;
    }
    const granted = await requestVaultPermission(handle);
    if (!granted) {
      toast.error('Folder permission was not granted.');
      return;
    }
    handleRef.current = handle;
    setVaultFolderName(handle.name);
    setVaultStatus('connected');

    const existing = await readVaultSnapshot(handle);
    const localSaved = getLastVaultSavedAt();
    if (existing && existing.meta?.updatedAt && (!localSaved || existing.meta.updatedAt > localSaved)) {
      setPendingDiskVault({
        folderName: handle.name,
        diskUpdatedAt: existing.meta.updatedAt,
        sqliteBytes: existing.sqliteBytes,
      });
    } else {
      await flushVaultSave();
    }
    toast.success(`Reconnected Vault folder "${handle.name}"`);
  }, [connectVault, flushVaultSave]);

  const disconnectVault = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    handleRef.current = null;
    setVaultFolderName(null);
    setVaultCloudHint(null);
    setPendingDiskVault(null);
    setVaultStatus(vaultSupported ? 'disconnected' : 'unsupported');
    await clearStoredVaultHandle();
    toast.info('Vault folder disconnected (local browser database kept intact).');
  }, [vaultSupported]);

  const restoreFromDiskVault = useCallback(async () => {
    if (!pendingDiskVault) return;
    suppressNextAutoSaveRef.current = true;
    await paramsRef.current.restoreFromSqliteBytes(pendingDiskVault.sqliteBytes);
    setVaultLastSavedAt(pendingDiskVault.diskUpdatedAt);
    setPendingDiskVault(null);
    toast.success(`Restored budget database from "${pendingDiskVault.folderName}/vault/budget.sqlite"`);
  }, [pendingDiskVault]);

  const overwriteDiskVault = useCallback(async () => {
    setPendingDiskVault(null);
    await flushVaultSave();
    toast.success('Updated disk vault with current browser database.');
  }, [flushVaultSave]);

  return {
    vaultSupported,
    vaultStatus,
    vaultFolderName,
    vaultCloudHint,
    vaultLastSavedAt,
    lastSyncAt,
    isSyncing,
    pendingDiskVault,
    connectVault,
    reconnectVault,
    disconnectVault,
    restoreFromDiskVault,
    overwriteDiskVault,
    syncNow: runInboxSync,
  };
}
