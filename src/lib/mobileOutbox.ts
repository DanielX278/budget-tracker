/**
 * Offline-first mobile capture outbox backed by IndexedDB (with localStorage fallback).
 * Stores cash notes, shared email/receipt text, and compressed receipt photos on the phone
 * until the paired desktop Budget Tracker acknowledges receipt over WebRTC P2P.
 */

import type { Currency, TransactionType } from './types';

export interface CaptureManualValues {
  amount: number;
  currency: Currency;
  description: string;
  type: TransactionType;
  accountHint?: string;
}

export interface PhoneCaptureItem {
  id: string;
  createdAt: string; // ISO timestamp
  kind: 'text' | 'image' | 'share' | 'file' | 'audio';
  text?: string;
  imageBase64?: string; // Raw base64 (without data:image/...;base64, prefix)
  imageMimeType?: string; // e.g. 'image/jpeg'
  fileBase64?: string; // Raw base64 for PDF or audio attachments
  fileMimeType?: string; // e.g. 'application/pdf', 'audio/webm', 'audio/mp4'
  fileName?: string;
  accountHint?: string; // Optional 1-tap account chip name (e.g. 'Cash', 'Revolut')
  status: 'pending' | 'synced' | 'failed' | 'pending_update';
  syncedAt?: string;
  previewSummary?: string;
  // Structured confirmation returned by desktop after ingesting / updating
  syncedTransactionId?: string;
  loggedAmount?: number;
  loggedCurrency?: Currency;
  loggedDescription?: string;
  loggedType?: TransactionType;
  loggedAccountName?: string;
  usedOcrFallback?: boolean;
  wasDuplicate?: boolean;
  forceLog?: boolean;
  /** When true, user explicitly approved uploading this pre-reconciliation capture as reconciled history (no cash impact). */
  importAsReconciled?: boolean;
  /** True when desktop confirmed this capture was logged as reconciled history (no cash impact). */
  loggedReconciled?: boolean;
  failureReason?: string;
  // Explicit user-edited values (used before sync, after failed OCR, or when editing a synced item)
  manualOverride?: CaptureManualValues;
  pendingPatch?: CaptureManualValues;
}

const OUTBOX_DB_NAME = 'budgetTrackerMobileOutbox';
const OUTBOX_STORE = 'captures';
const FALLBACK_LS_KEY = 'budgetTracker_mobileOutboxFallback';

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openOutboxDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(OUTBOX_STORE)) {
        req.result.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readFallback(): PhoneCaptureItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PhoneCaptureItem[]) : [];
  } catch {
    return [];
  }
}

function writeFallback(items: PhoneCaptureItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(items));
  } catch {
    // Storage quota exceeded — ignore
  }
}

export function generateCaptureId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function listOutboxItems(): Promise<PhoneCaptureItem[]> {
  if (!hasIndexedDB()) {
    return readFallback().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  try {
    const db = await openOutboxDB();
    return await new Promise<PhoneCaptureItem[]>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const req = tx.objectStore(OUTBOX_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as PhoneCaptureItem[]) || [];
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readFallback().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export async function enqueueOutboxItem(
  input: Omit<PhoneCaptureItem, 'id' | 'createdAt' | 'status'> & { id?: string; createdAt?: string },
): Promise<PhoneCaptureItem> {
  const item: PhoneCaptureItem = {
    ...input,
    id: input.id ?? generateCaptureId(),
    createdAt: input.createdAt ?? new Date().toISOString(),
    status: 'pending',
  };

  if (!hasIndexedDB()) {
    const list = readFallback();
    list.unshift(item);
    writeFallback(list);
    return item;
  }

  try {
    const db = await openOutboxDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      const req = tx.objectStore(OUTBOX_STORE).put(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = readFallback();
    list.unshift(item);
    writeFallback(list);
  }
  return item;
}

export interface OutboxSyncAckDetails {
  summary?: string;
  transactionId?: string;
  amount?: number;
  currency?: Currency;
  description?: string;
  txType?: TransactionType;
  accountName?: string;
  usedOcrFallback?: boolean;
  wasDuplicate?: boolean;
  reconciled?: boolean;
}

async function putOutboxItem(updated: PhoneCaptureItem, allItems: PhoneCaptureItem[]): Promise<void> {
  if (!hasIndexedDB()) {
    writeFallback(allItems.map(i => (i.id === updated.id ? updated : i)));
    return;
  }

  try {
    const db = await openOutboxDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      const req = tx.objectStore(OUTBOX_STORE).put(updated);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    writeFallback(allItems.map(i => (i.id === updated.id ? updated : i)));
  }
}

export async function markOutboxItemSynced(
  id: string,
  summaryOrDetails?: string | OutboxSyncAckDetails,
): Promise<void> {
  const items = await listOutboxItems();
  const target = items.find(i => i.id === id);
  if (!target) return;

  const details: OutboxSyncAckDetails =
    typeof summaryOrDetails === 'string'
      ? { summary: summaryOrDetails }
      : (summaryOrDetails ?? {});

  const updated: PhoneCaptureItem = {
    ...target,
    status: 'synced',
    syncedAt: new Date().toISOString(),
    // Drop heavy binary bytes once desktop confirmed receipt to keep mobile storage tiny
    imageBase64: undefined,
    fileBase64: undefined,
    previewSummary: details.summary || target.previewSummary,
    syncedTransactionId: details.wasDuplicate ? undefined : (details.transactionId ?? target.syncedTransactionId),
    loggedAmount: details.amount ?? target.loggedAmount,
    loggedCurrency: details.currency ?? target.loggedCurrency,
    loggedDescription: details.description ?? target.loggedDescription,
    loggedType: details.txType ?? target.loggedType,
    loggedAccountName: details.accountName ?? target.loggedAccountName,
    usedOcrFallback: details.usedOcrFallback ?? target.usedOcrFallback,
    wasDuplicate: details.wasDuplicate ?? false,
    loggedReconciled: details.reconciled ?? target.loggedReconciled,
    forceLog: undefined,
    importAsReconciled: details.wasDuplicate ? target.importAsReconciled : undefined,
    failureReason: undefined,
    pendingPatch: undefined,
    manualOverride: undefined,
  };

  await putOutboxItem(updated, items);
}

export async function markOutboxItemFailed(
  id: string,
  reason: string,
  summary?: string,
): Promise<void> {
  const items = await listOutboxItems();
  const target = items.find(i => i.id === id);
  if (!target) return;

  // Keep imageBase64 / text intact so the user can view the receipt photo and edit/enter the amount
  const updated: PhoneCaptureItem = {
    ...target,
    status: 'failed',
    failureReason: reason,
    previewSummary: summary || target.previewSummary,
  };

  await putOutboxItem(updated, items);
}

export async function updateOutboxItem(
  id: string,
  patch: Partial<PhoneCaptureItem>,
): Promise<PhoneCaptureItem | null> {
  const items = await listOutboxItems();
  const target = items.find(i => i.id === id);
  if (!target) return null;

  const updated: PhoneCaptureItem = {
    ...target,
    ...patch,
    id: target.id,
  };
  await putOutboxItem(updated, items);
  return updated;
}

export async function deleteOutboxItem(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    writeFallback(readFallback().filter(i => i.id !== id));
    return;
  }
  try {
    const db = await openOutboxDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      const req = tx.objectStore(OUTBOX_STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    writeFallback(readFallback().filter(i => i.id !== id));
  }
}

export async function clearSyncedOutboxItems(): Promise<void> {
  const items = await listOutboxItems();
  const synced = items.filter(i => i.status === 'synced');
  await Promise.all(synced.map(i => deleteOutboxItem(i.id)));
}

/**
 * Compresses a receipt photo or screenshot in the browser into a ~100–200 KB JPEG
 * suitable for fast WebRTC P2P transfer and Gemini Vision parsing.
 */
export async function compressReceiptImage(
  file: Blob,
  maxDimension = 1280,
  quality = 0.75,
): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode image'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = compressedUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl;
  return { base64, mimeType: 'image/jpeg' };
}

// ─── Service Worker POST Web Share Target Staging Consumer ───────────

const SHARE_STAGING_DB = 'budgetTrackerShareStaging';
const SHARE_STAGING_STORE = 'shares';

export interface StagedSharePayload {
  id: string;
  createdAt: string;
  title?: string;
  text?: string;
  url?: string;
  images?: Array<{ name: string; type: string; bytes: ArrayBuffer }>;
  files?: Array<{ name: string; type: string; bytes: ArrayBuffer }>;
}

export async function consumeStagedSharePayloads(): Promise<StagedSharePayload[]> {
  if (!hasIndexedDB()) return [];
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(SHARE_STAGING_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(SHARE_STAGING_STORE)) {
          req.result.createObjectStore(SHARE_STAGING_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    const records = await new Promise<StagedSharePayload[]>((resolve, reject) => {
      const tx = db.transaction(SHARE_STAGING_STORE, 'readonly');
      const req = tx.objectStore(SHARE_STAGING_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StagedSharePayload[]) || []);
      req.onerror = () => reject(req.error);
    });

    if (records.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(SHARE_STAGING_STORE, 'readwrite');
        const req = tx.objectStore(SHARE_STAGING_STORE).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    }

    return records;
  } catch {
    return [];
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

/**
 * Converts a pending mobile capture into a File ready for OS Share Sheet / Save to Files
 * (so a user can drop it directly into `iCloud Drive/BudgetTracker/inbox/` if desktop is offline).
 */
export function buildInboxFileFromOutboxItem(item: PhoneCaptureItem): File {
  const stamp = item.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  if (item.kind === 'image' && item.imageBase64) {
    const binary = atob(item.imageBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], `receipt_${stamp}.jpg`, { type: item.imageMimeType || 'image/jpeg' });
  }

  if ((item.kind === 'file' || item.kind === 'audio') && item.fileBase64) {
    const binary = atob(item.fileBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const fallbackExt = item.fileMimeType?.includes('pdf')
      ? 'pdf'
      : item.fileMimeType?.includes('mp4')
        ? 'm4a'
        : item.kind === 'audio'
          ? 'webm'
          : 'bin';
    const name = item.fileName || `capture_${stamp}.${fallbackExt}`;
    return new File([bytes], name, { type: item.fileMimeType || 'application/octet-stream' });
  }

  const payload = JSON.stringify(
    {
      source: item.kind === 'share' ? 'email' : 'phone',
      text: item.text ?? '',
      card: item.accountHint ?? undefined,
      date: item.createdAt,
    },
    null,
    2,
  );
  return new File([payload], `capture_${stamp}.json`, { type: 'application/json' });
}
