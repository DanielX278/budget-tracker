import { toast } from 'sonner';
import type { Account, Currency, Project, ProjectItem, RecurringTransaction, Transaction, TransactionType } from './types';
import type { ParsedNotificationResult } from './notificationParser';
import type { PhoneCaptureItem } from './mobileOutbox';
import { ingestCapture, type CaptureDedupeStore, type IngestCaptureResult } from './capturePipeline';
import { identifyAccountForTransaction } from './account-matcher';

export interface PhoneCaptureImportResult {
  status: 'imported' | 'duplicate' | 'unparseable';
  summary?: string;
  duplicate?: boolean;
  transactionId?: string;
  amount?: number;
  currency?: Currency;
  description?: string;
  txType?: TransactionType;
  accountName?: string;
  usedOcrFallback?: boolean;
  reconciled?: boolean;
  reason?: string;
}

function buildPhoneAckResult(
  res: IngestCaptureResult,
  accounts: Account[],
  accountHint?: string,
  fallbackSummary?: string,
  reconciled?: boolean,
): PhoneCaptureImportResult {
  if (res.status === 'duplicate') {
    return {
      status: 'duplicate',
      summary: res.summary ?? 'Duplicate skipped',
      duplicate: true,
      transactionId: res.transactionId,
      amount: res.parsed?.amount,
      currency: res.parsed?.currency,
      description: res.parsed?.description,
      txType: res.parsed?.type,
      usedOcrFallback: res.usedOcrFallback,
    };
  }
  if (res.status !== 'imported' || !res.parsed) {
    return {
      status: 'unparseable',
      summary: fallbackSummary,
      reason: res.reason ?? 'Could not detect an amount',
      usedOcrFallback: res.usedOcrFallback,
    };
  }
  const explicitAccount = accountHint?.trim()
    ? identifyAccountForTransaction({ description: accountHint }, accounts)
    : undefined;
  const resolvedAccount = explicitAccount ?? res.parsed.matchedAccount;
  return {
    status: 'imported',
    summary: res.summary,
    transactionId: res.transactionId,
    amount: res.parsed.amount,
    currency: res.parsed.currency,
    description: res.parsed.description,
    txType: res.parsed.type,
    accountName: resolvedAccount?.name ?? accountHint,
    usedOcrFallback: res.usedOcrFallback,
    reconciled: reconciled ? true : undefined,
  };
}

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
): Promise<PhoneCaptureImportResult> {
  const reconciled = Boolean(item.importAsReconciled);
  const reconciledToastPrefix = reconciled ? 'Synced past capture (reconciled, no cash impact)' : undefined;

  // If the user explicitly edited/entered values on mobile (e.g. after a failed OCR or before sync),
  // ingest those exact values directly without re-running OCR/AI guessing.
  if (item.manualOverride && Number.isFinite(item.manualOverride.amount) && item.manualOverride.amount > 0) {
    const ov = item.manualOverride;
    const typePrefix = ov.type === 'revenue' ? 'rev' : ov.type === 'investment' ? 'inv' : 'exp';
    const desc = ov.description.trim() || 'Phone expense';
    const shorthand = `${typePrefix} ${ov.amount} ${ov.currency} ${desc}`;
    const res = await ingestCapture(
      {
        id: `p2p:${item.id}`,
        channel: 'p2p',
        kind: 'text',
        rawText: shorthand,
        accountHint: ov.accountHint ?? item.accountHint,
        createdAt: item.createdAt,
        transactionSource: 'phone',
        alwaysNeedsReview: true,
        toastPrefix: reconciledToastPrefix ?? 'Synced from phone',
        skipIdempotency: Boolean(item.forceLog),
        reconciled,
      },
      options,
    );
    return buildPhoneAckResult(res, options.accounts, ov.accountHint ?? item.accountHint, `Unparsed: ${desc}`, reconciled);
  }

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
        toastPrefix: reconciledToastPrefix,
        skipIdempotency: Boolean(item.forceLog),
        reconciled,
      },
      options,
    );
    return buildPhoneAckResult(res, options.accounts, item.accountHint, 'Receipt photo (unparsed)', reconciled);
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
        toastPrefix: reconciledToastPrefix,
        skipIdempotency: Boolean(item.forceLog),
        reconciled,
      },
      options,
    );
    return buildPhoneAckResult(
      res,
      options.accounts,
      item.accountHint,
      item.kind === 'audio' ? 'Voice note (unparsed)' : `${item.fileName || 'Attachment'} (unparsed)`,
      reconciled,
    );
  }

  const rawText = (item.text || '').trim();
  if (!rawText) {
    return { status: 'unparseable', summary: 'Empty capture', reason: 'Empty capture' };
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
      toastPrefix: reconciledToastPrefix ?? 'Synced from phone',
      skipIdempotency: Boolean(item.forceLog),
      reconciled,
    },
    options,
  );

  if (res.status === 'unparseable') {
    toast.warning(`Phone capture "${rawText.slice(0, 40)}" could not be parsed (no amount detected).`);
  }

  return buildPhoneAckResult(res, options.accounts, item.accountHint, `Unparsed: ${rawText.slice(0, 32)}`, reconciled);
}
