import { toast } from 'sonner';
import type { Account, Currency, Project, ProjectItem, RecurringTransaction, Transaction } from './types';
import type { ParsedNotificationResult } from './notificationParser';
import type { PhoneCaptureItem } from './mobileOutbox';
import { ingestCapture, type CaptureDedupeStore } from './capturePipeline';

export interface AutoImportOptions {
  addTransaction: (tx: Omit<Transaction, 'id'>) => string | void;
  accounts: Account[];
  updateAccount: (account: Account) => void;
  categoryNames?: string[];
  defaultCurrency?: Currency;
  recurringTransactions?: RecurringTransaction[];
  transactions?: Transaction[];
  projects?: Project[];
  projectItems?: ProjectItem[];
  useProjectCategories?: boolean;
  dedupeStore?: CaptureDedupeStore;
}

/**
 * Parses a manually triggered receipt payload (from `#import=`, PWA Share Target,
 * desktop bookmarklet, or Paste/Drop `.eml`), categorizes it, updates any matched
 * account balance, and auto-adds the transaction locally via the unified pipeline.
 */
export async function autoImportLocalReceipt(
  rawInput: string,
  options: AutoImportOptions,
): Promise<ParsedNotificationResult | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    toast.error('No receipt text found to import.');
    return null;
  }

  const result = await ingestCapture(
    {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      channel: 'local_receipt',
      kind: 'email',
      rawText: trimmed,
      transactionSource: 'email',
      alwaysNeedsReview: true,
      toastPrefix: 'Imported receipt',
      skipIdempotency: true,
    },
    options,
  );

  if (result.status !== 'imported' || !result.parsed) {
    toast.error('Could not detect an amount in that receipt. Try selecting just the total or pasting the full email.');
    return null;
  }

  return result.parsed;
}

/**
 * Parses a receipt photo or payment screenshot via Gemini Vision first,
 * automatically falling back to local in-browser Tesseract.js OCR when
 * Gemini is unconfigured, offline, or unable to parse the image.
 */
export async function autoImportReceiptImage(
  imageBase64: string,
  mimeType: string,
  options: AutoImportOptions & {
    accountHint?: string;
    noteText?: string;
    source?: 'email' | 'phone' | 'folder';
    captureId?: string;
    skipIdempotency?: boolean;
    silentToast?: boolean;
  },
): Promise<{ parsed: ParsedNotificationResult; summary: string } | null> {
  const channel =
    options.source === 'phone'
      ? 'p2p'
      : options.source === 'folder'
        ? 'folder'
        : 'local_receipt';

  const result = await ingestCapture(
    {
      id: options.captureId ?? `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      channel,
      kind: 'image',
      imageBase64,
      imageMimeType: mimeType,
      accountHint: options.accountHint,
      noteText: options.noteText,
      transactionSource: options.source ?? 'email',
      alwaysNeedsReview: true,
      skipIdempotency: options.skipIdempotency ?? (channel === 'local_receipt'),
      silentToast: options.silentToast,
    },
    options,
  );

  if (result.status !== 'imported' || !result.parsed || !result.summary) {
    return null;
  }

  return { parsed: result.parsed, summary: result.summary };
}

/**
 * Ingests a capture item synced over WebRTC P2P from a paired smartphone.
 */
export async function autoImportPhoneCapture(
  item: PhoneCaptureItem,
  options: AutoImportOptions,
): Promise<{ summary?: string; duplicate?: boolean }> {
  if (item.kind === 'image' && item.imageBase64) {
    const res = await ingestCapture(
      {
        id: `p2p:${item.id}`,
        channel: 'p2p',
        kind: 'image',
        imageBase64: item.imageBase64,
        imageMimeType: item.imageMimeType || 'image/jpeg',
        accountHint: item.accountHint,
        noteText: item.text,
        createdAt: item.createdAt,
        transactionSource: 'phone',
        alwaysNeedsReview: true,
      },
      options,
    );
    if (res.status === 'duplicate') {
      return { summary: res.summary ?? 'Duplicate receipt skipped', duplicate: true };
    }
    return { summary: res.summary ?? 'Receipt photo (unparsed)' };
  }

  if ((item.kind === 'file' || item.kind === 'audio') && item.fileBase64) {
    const res = await ingestCapture(
      {
        id: `p2p:${item.id}`,
        channel: 'p2p',
        kind: item.kind,
        fileBase64: item.fileBase64,
        fileMimeType: item.fileMimeType,
        fileName: item.fileName,
        accountHint: item.accountHint,
        noteText: item.text,
        createdAt: item.createdAt,
        transactionSource: 'phone',
        alwaysNeedsReview: true,
      },
      options,
    );
    if (res.status === 'duplicate') {
      return { summary: res.summary ?? 'Duplicate skipped', duplicate: true };
    }
    return {
      summary:
        res.summary ??
        (item.kind === 'audio' ? 'Voice note (unparsed)' : `${item.fileName || 'Attachment'} (unparsed)`),
    };
  }

  const rawText = (item.text || '').trim();
  if (!rawText) {
    return { summary: 'Empty capture' };
  }

  const res = await ingestCapture(
    {
      id: `p2p:${item.id}`,
      channel: 'p2p',
      kind: item.kind === 'share' ? 'email' : 'text',
      rawText,
      accountHint: item.accountHint,
      createdAt: item.createdAt,
      transactionSource: item.kind === 'share' ? 'email' : 'phone',
      alwaysNeedsReview: true,
      toastPrefix: 'Synced from phone',
    },
    options,
  );

  if (res.status === 'duplicate') {
    return { summary: res.summary ?? 'Duplicate skipped', duplicate: true };
  }

  if (res.status !== 'imported') {
    toast.warning(`Phone capture "${rawText.slice(0, 40)}" could not be parsed (no amount detected).`);
    return { summary: `Unparsed: ${rawText.slice(0, 32)}` };
  }

  return { summary: res.summary };
}
