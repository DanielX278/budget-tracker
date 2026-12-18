/**
 * Unified Vault + Inbox Folder Engine powered by the File System Access API.
 *
 * Lets desktop Chrome/Edge/Brave/Arc users bind a single local or cloud-synced
 * folder (e.g. `iCloud Drive/BudgetTracker/`, `OneDrive/BudgetTracker/`,
 * `Google Drive/BudgetTracker/`, or `Syncthing/BudgetTracker/`) that handles:
 *
 * 1. `vault/budget.sqlite` + `vault/meta.json` — automatic local disk persistence
 *    mirroring IndexedDB so browser cache clears can never lose data.
 * 2. `inbox/` → `processed/` (or `failed/`) — zero-account async ingestion of
 *    JSON, JSONL (Apple Shortcuts Append to Text File), `.eml`, `.txt`, and
 *    receipt photos/screenshots dropped by phone automations.
 */
import type { Account, Currency } from './types';
import { blobToBase64, compressReceiptImage } from './mobileOutbox';
import {
  ingestCapture,
  resolveCompanionEnvelope,
  type CapturePipelineOptions,
} from './capturePipeline';
import { buildDesktopMetadata } from './phoneSync';
import {
  extractEnvelopeVaultId,
  getDesktopLabel,
  getOrCreateVaultId,
} from './pairingQr';

// ─── Minimal File System Access API Types (for strict TS builds) ─────

export type FsPermissionState = 'granted' | 'denied' | 'prompt';

export interface FsWritableFileStream {
  write(data: Blob | BufferSource | string): Promise<void>;
  close(): Promise<void>;
}

export interface FsFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FsWritableFileStream>;
}

export interface FsDirectoryHandle {
  readonly kind: 'directory';
  readonly name: string;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  entries(): AsyncIterableIterator<[string, FsFileHandle | FsDirectoryHandle]>;
}

interface WindowWithPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<FsDirectoryHandle>;
}

export interface VaultMeta {
  schemaVersion: number;
  vaultId?: string;
  desktopLabel?: string;
  updatedAt: string;
  baseCurrency: Currency;
  visibleTotalInBase?: number;
  lastReconciliationAt?: string;
  accounts: Array<{
    id: string;
    name: string;
    currency: Currency;
    balance?: number;
    balanceInBase?: number;
    excludeFromProjection?: boolean;
  }>;
}

export function buildVaultMeta(options: {
  accounts: Account[];
  baseCurrency: Currency;
  currentCashInBase?: number;
  lastReconciliationAt?: string | null;
  vaultId?: string;
  desktopLabel?: string;
}): VaultMeta {
  const desktopMeta = buildDesktopMetadata(
    options.accounts,
    options.baseCurrency,
    options.currentCashInBase,
    options.lastReconciliationAt,
  );
  return {
    schemaVersion: 2,
    vaultId: options.vaultId ?? getOrCreateVaultId(),
    desktopLabel: options.desktopLabel ?? getDesktopLabel(),
    updatedAt: desktopMeta.updatedAt ?? new Date().toISOString(),
    baseCurrency: desktopMeta.baseCurrency,
    visibleTotalInBase: desktopMeta.visibleTotalInBase,
    ...(desktopMeta.lastReconciliationAt
      ? { lastReconciliationAt: desktopMeta.lastReconciliationAt }
      : {}),
    accounts: desktopMeta.accounts,
  };
}

export type VaultConnectionStatus = 'unsupported' | 'disconnected' | 'needs_permission' | 'connected';

export interface VaultInboxScanResult {
  scannedFiles: number;
  importedCount: number;
  duplicateCount: number;
  failedCount: number;
  prunedProcessedCount: number;
}

export const PROCESSED_RETENTION_DAYS = 5;
const PROCESSED_RETENTION_MS = PROCESSED_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const ARCHIVED_STAMP_REGEX = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})_/;

/**
 * Extracts the UTC archival timestamp (ms) from filenames produced by
 * `archiveInboxFile()` (`YYYY-MM-DDTHH-MM-SS_<original>`), or `null` if absent.
 */
export function parseArchivedTimestampMs(filename: string): number | null {
  const match = ARCHIVED_STAMP_REGEX.exec(filename.trim());
  if (!match) return null;
  const parsed = Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

export type InboxFileKind = 'json' | 'jsonl' | 'email' | 'text' | 'image' | 'pdf' | 'ignore';

// ─── Pure File Classification & Splitting Helpers (Unit Tested) ──────

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);

export function classifyInboxFilename(filename: string): InboxFileKind {
  const trimmed = filename.trim();
  if (!trimmed) return 'ignore';
  const lower = trimmed.toLowerCase();
  // Ignore hidden OS metadata, readme files, iCloud evicted stubs, and partial sync temp files
  if (
    trimmed.startsWith('.') ||
    trimmed.startsWith('~') ||
    lower === 'desktop.ini' ||
    lower === 'thumbs.db' ||
    lower === 'readme.txt' ||
    lower === 'readme.md' ||
    /\.(?:tmp|part|crdownload|icloud|syncthing|error\.txt)$/i.test(trimmed)
  ) {
    return 'ignore';
  }

  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx < 0) return 'ignore';
  const ext = trimmed.slice(dotIdx + 1).toLowerCase();

  if (ext === 'json') return 'json';
  if (ext === 'jsonl' || ext === 'ndjson') return 'jsonl';
  if (ext === 'eml') return 'email';
  if (ext === 'txt') return 'text';
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  return 'ignore';
}

export interface SplitInboxEntry {
  entryIndex: number;
  kind: 'json' | 'email' | 'text';
  rawText: string;
}

/**
 * Splits a single inbox text/JSON/JSONL/EML file into one or more capture entries.
 * Supports:
 * - Single JSON object (`{...}`)
 * - JSON array of capture objects (`[{...}, {...}]`)
 * - JSON Lines (`.jsonl` or multi-line JSON objects appended by Apple Shortcuts "Append to Text File")
 * - `.eml` email files
 * - Plain text notes
 */
export function splitInboxTextEntries(
  fileKind: Exclude<InboxFileKind, 'image' | 'pdf' | 'ignore'>,
  rawContent: string,
): SplitInboxEntry[] {
  const trimmed = rawContent.trim();
  if (!trimmed) return [];

  if (fileKind === 'email') {
    return [{ entryIndex: 0, kind: 'email', rawText: trimmed }];
  }

  if (fileKind === 'json') {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .filter(item => item !== null && item !== undefined)
          .map((item, idx) => ({
            entryIndex: idx,
            kind: 'json' as const,
            rawText: typeof item === 'string' ? item : JSON.stringify(item),
          }));
      }
      return [{ entryIndex: 0, kind: 'json', rawText: trimmed }];
    } catch {
      // Fallback: file may have multiple appended JSON objects (e.g. Apple Shortcuts appended to a .json file)
      const lines = trimmed
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      if (lines.length > 1 && lines.every(l => l.startsWith('{') && l.endsWith('}'))) {
        return lines.map((line, idx) => ({ entryIndex: idx, kind: 'json', rawText: line }));
      }
      return [{ entryIndex: 0, kind: 'text', rawText: trimmed }];
    }
  }

  if (fileKind === 'jsonl') {
    const rawLines = trimmed
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    // Coalesce multi-line JSON objects (e.g. MacroDroid notifications with embedded newlines)
    const coalesced: string[] = [];
    for (const line of rawLines) {
      const prev = coalesced[coalesced.length - 1];
      if (prev && prev.startsWith('{') && !prev.endsWith('}') && !line.startsWith('{')) {
        coalesced[coalesced.length - 1] = `${prev} ${line}`;
      } else {
        coalesced.push(line);
      }
    }
    return coalesced.map((line, idx) => ({
      entryIndex: idx,
      kind: line.startsWith('{') ? ('json' as const) : ('text' as const),
      rawText: line,
    }));
  }

  // Plain `.txt`: single JSON object saved by Apple Shortcuts "Save File" (e.g. Text.txt)
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      JSON.parse(trimmed);
      return [{ entryIndex: 0, kind: 'json', rawText: trimmed }];
    } catch {
      // Fall through to multi-line JSONL / shorthand / plain text handling
    }
  }

  // Plain `.txt`: if every non-empty line is a JSON object (Apple Shortcuts "Append to Text File"), split per line
  const nonEmptyLines = trimmed
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (nonEmptyLines.length > 1 && nonEmptyLines.every(l => l.startsWith('{') && l.endsWith('}'))) {
    return nonEmptyLines.map((line, idx) => ({
      entryIndex: idx,
      kind: 'json',
      rawText: line,
    }));
  }

  // Also support multi-line shorthand notes (e.g. one "exp 12.50 coffee" per line)
  if (
    nonEmptyLines.length > 1 &&
    nonEmptyLines.every(l => /^(?:exp|expense|rev|revenue|inv|investment)\s+\d/i.test(l))
  ) {
    return nonEmptyLines.map((line, idx) => ({
      entryIndex: idx,
      kind: 'text',
      rawText: line,
    }));
  }

  return [{ entryIndex: 0, kind: 'text', rawText: trimmed }];
}

// ─── Handle Persistence in IndexedDB ─────────────────────────────────

const HANDLE_DB_NAME = 'budgetTrackerVaultHandleDB';
const HANDLE_STORE_NAME = 'handles';
const HANDLE_KEY = 'vaultDirectory';
const LOCAL_META_UPDATED_KEY = 'budgetTracker_vaultLastSavedAt';
const PROCESSED_AUTO_CLEANUP_KEY = 'budgetTracker_processedAutoCleanup';

export function getProcessedAutoCleanupEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    const raw = localStorage.getItem(PROCESSED_AUTO_CLEANUP_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

export function setProcessedAutoCleanupEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PROCESSED_AUTO_CLEANUP_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function isVaultFolderSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as WindowWithPicker).showDirectoryPicker === 'function';
}

function openHandleDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        req.result.createObjectStore(HANDLE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveStoredVaultHandle(handle: FsDirectoryHandle): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openHandleDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
    const req = tx.objectStore(HANDLE_STORE_NAME).put(handle, HANDLE_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadStoredVaultHandle(): Promise<FsDirectoryHandle | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openHandleDB();
    return await new Promise<FsDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(HANDLE_STORE_NAME).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FsDirectoryHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearStoredVaultHandle(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openHandleDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      const req = tx.objectStore(HANDLE_STORE_NAME).delete(HANDLE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export function getLastVaultSavedAt(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(LOCAL_META_UPDATED_KEY);
}

function setLastVaultSavedAt(iso: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_META_UPDATED_KEY, iso);
  } catch {
    // ignore
  }
}

// ─── Permission & Directory Provisioning ─────────────────────────────

export async function queryVaultPermission(handle: FsDirectoryHandle): Promise<FsPermissionState> {
  if (typeof handle.queryPermission !== 'function') return 'granted';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function requestVaultPermission(handle: FsDirectoryHandle): Promise<boolean> {
  if (typeof handle.requestPermission !== 'function') return true;
  try {
    const res = await handle.requestPermission({ mode: 'readwrite' });
    return res === 'granted';
  } catch {
    return false;
  }
}

export async function ensureVaultSubdirectories(root: FsDirectoryHandle): Promise<{
  vaultDir: FsDirectoryHandle;
  inboxDir: FsDirectoryHandle;
  processedDir: FsDirectoryHandle;
  failedDir: FsDirectoryHandle;
}> {
  const [vaultDir, inboxDir, processedDir, failedDir] = await Promise.all([
    root.getDirectoryHandle('vault', { create: true }),
    root.getDirectoryHandle('inbox', { create: true }),
    root.getDirectoryHandle('processed', { create: true }),
    root.getDirectoryHandle('failed', { create: true }),
  ]);
  return { vaultDir, inboxDir, processedDir, failedDir };
}

export const VAULT_ROOT_FOLDER_NAME = 'Budget Tracker';

export type VaultCloudProvider = 'icloud' | 'onedrive' | 'gdrive' | 'dropbox' | 'other-sync' | 'unknown';

export interface VaultCloudHint {
  provider: VaultCloudProvider;
  label: string | null;
  /** True only when the folder name itself identifies a synced location. */
  confident: boolean;
}

/**
 * Browsers never expose the real path of a picked folder, so the only signal
 * available is the folder name chosen by the user (e.g. "iCloud Drive",
 * "com~apple~CloudDocs", "OneDrive - Acme", "Google Drive", "Dropbox").
 */
export function detectCloudHintFromName(name: string): VaultCloudHint {
  const n = name.toLowerCase();
  if (/icloud|clouddocs|mobile documents/.test(n)) return { provider: 'icloud', label: 'iCloud Drive', confident: true };
  if (/onedrive/.test(n)) return { provider: 'onedrive', label: 'OneDrive', confident: true };
  if (/google ?drive|googledrive/.test(n)) return { provider: 'gdrive', label: 'Google Drive', confident: true };
  if (/dropbox/.test(n)) return { provider: 'dropbox', label: 'Dropbox', confident: true };
  if (/syncthing|proton|mega|nextcloud|owncloud|box sync/.test(n)) return { provider: 'other-sync', label: 'a sync service', confident: true };
  return { provider: 'unknown', label: null, confident: false };
}

export interface PickedVaultFolder {
  handle: FsDirectoryHandle;
  /** Name of the folder the user actually picked (parent of "Budget Tracker" when we created it). */
  pickedName: string;
  /** True when a new/child "Budget Tracker" folder was used instead of the picked folder itself. */
  createdRoot: boolean;
  cloud: VaultCloudHint;
}

async function hasChildDirectory(dir: FsDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getDirectoryHandle(name, { create: false });
    return true;
  } catch {
    return false;
  }
}

/**
 * The user picks the *location*; we create (or reuse) a "Budget Tracker" folder
 * inside it, with `inbox/` etc. beneath. If the picked folder is already named
 * "Budget Tracker" or already looks like a vault (has `vault/` or `inbox/`), it is used as-is.
 */
export async function pickVaultFolderDetailed(): Promise<PickedVaultFolder | null> {
  if (!isVaultFolderSupported()) return null;
  const picker = (window as WindowWithPicker).showDirectoryPicker!;
  try {
    const picked = await picker({
      id: 'budget-tracker-vault',
      mode: 'readwrite',
      startIn: 'documents',
    });
    const alreadyRoot =
      picked.name.trim().toLowerCase() === VAULT_ROOT_FOLDER_NAME.toLowerCase() ||
      (await hasChildDirectory(picked, 'vault')) ||
      (await hasChildDirectory(picked, 'inbox'));
    const handle = alreadyRoot
      ? picked
      : await picked.getDirectoryHandle(VAULT_ROOT_FOLDER_NAME, { create: true });
    await ensureVaultSubdirectories(handle);
    await saveStoredVaultHandle(handle);
    return {
      handle,
      pickedName: picked.name,
      createdRoot: !alreadyRoot,
      cloud: detectCloudHintFromName(picked.name),
    };
  } catch (err) {
    // User cancelled picker
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function pickVaultFolder(): Promise<FsDirectoryHandle | null> {
  const result = await pickVaultFolderDetailed();
  return result?.handle ?? null;
}

// ─── Vault SQLite Read / Write ───────────────────────────────────────

async function writeFileBytes(dir: FsDirectoryHandle, filename: string, data: Blob | BufferSource | string): Promise<void> {
  const fileHandle = await dir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(data);
  } finally {
    await writable.close();
  }
}

export async function writeVaultSnapshot(
  root: FsDirectoryHandle,
  sqliteBytes: Uint8Array,
  options: {
    accounts: Account[];
    baseCurrency: Currency;
    currentCashInBase?: number;
    lastReconciliationAt?: string | null;
  },
): Promise<string> {
  const { vaultDir } = await ensureVaultSubdirectories(root);
  const copy = new Uint8Array(sqliteBytes.byteLength);
  copy.set(sqliteBytes);

  const meta = buildVaultMeta(options);
  const nowIso = meta.updatedAt;

  await writeFileBytes(vaultDir, 'budget.sqlite', copy);
  await writeFileBytes(vaultDir, 'meta.json', JSON.stringify(meta, null, 2));
  setLastVaultSavedAt(nowIso);
  return nowIso;
}

export async function readVaultSnapshot(root: FsDirectoryHandle): Promise<{
  sqliteBytes: Uint8Array;
  meta: VaultMeta | null;
  lastModified: number;
} | null> {
  try {
    const vaultDir = await root.getDirectoryHandle('vault', { create: false });
    const dbHandle = await vaultDir.getFileHandle('budget.sqlite', { create: false });
    const dbFile = await dbHandle.getFile();
    if (dbFile.size < 16) return null;
    const buf = await dbFile.arrayBuffer();
    const sqliteBytes = new Uint8Array(buf);

    let meta: VaultMeta | null = null;
    try {
      const metaHandle = await vaultDir.getFileHandle('meta.json', { create: false });
      const metaFile = await metaHandle.getFile();
      meta = JSON.parse(await metaFile.text()) as VaultMeta;
    } catch {
      // meta.json is optional
    }

    return { sqliteBytes, meta, lastModified: dbFile.lastModified };
  } catch {
    return null;
  }
}

// ─── Inbox Folder Ingestion & Archival ───────────────────────────────

async function archiveInboxFile(
  inboxDir: FsDirectoryHandle,
  targetDir: FsDirectoryHandle,
  filename: string,
  file: File,
  errorReason?: string,
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const archivedName = `${stamp}_${filename}`;
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  await writeFileBytes(targetDir, archivedName, rawBytes);
  if (errorReason) {
    await writeFileBytes(
      targetDir,
      `${archivedName}.error.txt`,
      `Failed to import "${filename}" at ${new Date().toISOString()}\nReason: ${errorReason}\n`,
    );
  }
  await inboxDir.removeEntry(filename);
}

/**
 * Deletes files in `processed/` that have been archived for at least
 * `retentionMs` (default: 5 days). Prefers the UTC timestamp prefix added by
 * `archiveInboxFile()`, falling back to `file.lastModified`.
 */
export async function pruneExpiredProcessedFiles(
  processedDir: FsDirectoryHandle,
  options?: { nowMs?: number; retentionMs?: number },
): Promise<number> {
  const nowMs = options?.nowMs ?? Date.now();
  const retentionMs = options?.retentionMs ?? PROCESSED_RETENTION_MS;
  let prunedCount = 0;

  const entries: Array<{ name: string; handle: FsFileHandle }> = [];
  for await (const [name, entry] of processedDir.entries()) {
    if (entry.kind === 'file' && !name.startsWith('.')) {
      entries.push({ name, handle: entry });
    }
  }

  for (const { name, handle } of entries) {
    try {
      let archivedAtMs = parseArchivedTimestampMs(name);
      if (archivedAtMs === null) {
        const file = await handle.getFile();
        if (Number.isFinite(file.lastModified) && file.lastModified > 0) {
          archivedAtMs = file.lastModified;
        }
      }
      if (archivedAtMs !== null && nowMs - archivedAtMs >= retentionMs) {
        await processedDir.removeEntry(name);
        prunedCount++;
      }
    } catch {
      // Skip files that cannot be read or removed (e.g. transiently locked/evicted)
    }
  }

  return prunedCount;
}

let isScanningInbox = false;

/**
 * Scans `inbox/` inside the bound Vault folder, ingests every supported capture
 * file (JSON, JSONL, `.eml`, `.txt`, receipt images) through the unified
 * `ingestCapture()` pipeline, moves files to `processed/` or `failed/`, and
 * prunes files in `processed/` older than 5 days.
 */
export async function scanVaultInbox(
  root: FsDirectoryHandle,
  pipelineOptions: CapturePipelineOptions,
): Promise<VaultInboxScanResult> {
  if (isScanningInbox) {
    return { scannedFiles: 0, importedCount: 0, duplicateCount: 0, failedCount: 0, prunedProcessedCount: 0 };
  }

  isScanningInbox = true;
  let scannedFiles = 0;
  let importedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  let prunedProcessedCount = 0;

  try {
    const { inboxDir, processedDir, failedDir } = await ensureVaultSubdirectories(root);

    const fileEntries: Array<{ name: string; handle: FsFileHandle }> = [];
    for await (const [name, entry] of inboxDir.entries()) {
      if (entry.kind === 'file') {
        fileEntries.push({ name, handle: entry });
      }
    }

    // Deterministic oldest-first order by filename
    fileEntries.sort((a, b) => a.name.localeCompare(b.name));

    for (const { name, handle } of fileEntries) {
      const fileKind = classifyInboxFilename(name);
      if (fileKind === 'ignore') continue;

      let file: File;
      try {
        file = await handle.getFile();
      } catch {
        continue;
      }

      // Skip zero-byte files (may still be mid-write by iCloud/OneDrive/Syncthing)
      if (file.size === 0) continue;

      scannedFiles++;
      const fileMtimeIso = Number.isFinite(file.lastModified)
        ? new Date(file.lastModified).toISOString()
        : new Date().toISOString();

      try {
        if (fileKind === 'image') {
          const { base64, mimeType } = await compressReceiptImage(file);
          const res = await ingestCapture(
            {
              id: `folder:${name}:${file.size}:${file.lastModified}`,
              channel: 'folder',
              kind: 'image',
              imageBase64: base64,
              imageMimeType: mimeType,
              createdAt: fileMtimeIso,
              transactionSource: 'folder',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );

          if (res.status === 'imported') {
            importedCount++;
            await archiveInboxFile(inboxDir, processedDir, name, file);
          } else if (res.status === 'duplicate') {
            duplicateCount++;
            await archiveInboxFile(inboxDir, processedDir, name, file);
          } else {
            failedCount++;
            await archiveInboxFile(inboxDir, failedDir, name, file, res.reason ?? 'Could not parse receipt image');
          }
          continue;
        }

        if (fileKind === 'pdf') {
          const base64 = await blobToBase64(file);
          const res = await ingestCapture(
            {
              id: `folder:${name}:${file.size}:${file.lastModified}`,
              channel: 'folder',
              kind: 'file',
              fileBase64: base64,
              fileMimeType: file.type || 'application/pdf',
              fileName: name,
              createdAt: fileMtimeIso,
              transactionSource: 'folder',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );

          if (res.status === 'imported') {
            importedCount++;
            await archiveInboxFile(inboxDir, processedDir, name, file);
          } else if (res.status === 'duplicate') {
            duplicateCount++;
            await archiveInboxFile(inboxDir, processedDir, name, file);
          } else {
            failedCount++;
            await archiveInboxFile(inboxDir, failedDir, name, file, res.reason ?? 'Could not parse receipt PDF');
          }
          continue;
        }

        const rawContent = await file.text();
        const entries = splitInboxTextEntries(fileKind, rawContent);
        if (entries.length === 0) {
          failedCount++;
          await archiveInboxFile(inboxDir, failedDir, name, file, 'File was empty after trimming');
          continue;
        }

        // Skip captures explicitly addressed to a different paired desktop vault
        const localVaultId = getOrCreateVaultId();
        if (
          entries.length === 1 &&
          entries[0].kind === 'json'
        ) {
          const targetVaultId = extractEnvelopeVaultId(entries[0].rawText);
          if (targetVaultId && targetVaultId !== localVaultId) {
            continue;
          }
        }

        let fileImported = 0;
        let fileDuplicates = 0;
        let fileFailures = 0;
        const failureReasons: string[] = [];

        for (const entry of entries) {
          const entryId = `folder:${name}#${entry.entryIndex}:${file.size}:${file.lastModified}`;
          const companionEnv =
            entry.kind === 'json'
              ? resolveCompanionEnvelope(entry.rawText, {
                  id: entryId,
                  channel: 'folder',
                  createdAt: fileMtimeIso,
                  alwaysNeedsReview: true,
                  silentToast: true,
                })
              : null;
          const res = await ingestCapture(
            companionEnv ?? {
              id: entryId,
              channel: 'folder',
              kind: entry.kind,
              rawText: entry.rawText,
              createdAt: fileMtimeIso,
              transactionSource: entry.kind === 'email' ? 'email' : 'folder',
              alwaysNeedsReview: true,
              silentToast: true,
            },
            pipelineOptions,
          );

          if (res.status === 'imported') {
            fileImported++;
          } else if (res.status === 'duplicate') {
            fileDuplicates++;
          } else {
            fileFailures++;
            failureReasons.push(`Entry #${entry.entryIndex}: ${res.reason ?? 'Unparseable'}`);
          }
        }

        importedCount += fileImported;
        duplicateCount += fileDuplicates;

        if (fileImported > 0 || fileDuplicates > 0) {
          await archiveInboxFile(inboxDir, processedDir, name, file);
        } else {
          failedCount += Math.max(1, fileFailures);
          await archiveInboxFile(
            inboxDir,
            failedDir,
            name,
            file,
            failureReasons.join('; ') || 'No valid transactions found',
          );
        }
      } catch (err) {
        failedCount++;
        try {
          await archiveInboxFile(
            inboxDir,
            failedDir,
            name,
            file,
            err instanceof Error ? err.message : 'Unexpected ingestion error',
          );
        } catch {
          // If archiving itself failed (e.g. permission revoked), leave file intact
        }
      }
    }

    if (getProcessedAutoCleanupEnabled()) {
      try {
        prunedProcessedCount = await pruneExpiredProcessedFiles(processedDir);
      } catch {
        // Cleanup failure should never abort an inbox scan
      }
    }

    return { scannedFiles, importedCount, duplicateCount, failedCount, prunedProcessedCount };
  } finally {
    isScanningInbox = false;
  }
}
