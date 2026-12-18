/**
 * Unified Capture Ingestion Pipeline & Cross-Source Idempotency.
 *
 * Every external capture channel (Synced Vault Folder, Todoist HTTP Bridge,
 * WebRTC P2P Quick Capture, URL `#import=`, PWA Share Target, and Desktop
 * Receipt Drop/Paste) flows through `ingestCapture()` so parsing, cross-source
 * deduplication, recurring/future/project matching, and categorization behave
 * identically everywhere.
 */
import { toast } from 'sonner';
import type {
  Account,
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from './types';
import { categorizeTransaction } from './categorizer';
import { formatCurrency, getBaseCurrency } from './currency-service';
import { identifyAccountForTransaction } from './account-matcher';
import { findMatchingRecurringRule } from './recurring-matcher';
import { findBestFutureMatch, findBestRecurringOccurrenceMatch } from './future-matcher';
import { findBestProjectItemMatch, findBestProjectSuggestion } from './project-matcher';
import {
  parseEmailReceipt,
  parseTaskPayload,
  parseTaskWithAIFallback,
  type ParsedNotificationResult,
} from './notificationParser';
import { parseReceiptImageWithAI, parseReceiptMediaWithAI } from './receiptVision';
import { parseReceiptImageWithOcr } from './receiptOcr';
export interface IngestedCaptureRow {
  id: string;
  source: string;
  contentHash: string;
  amount: number;
  currency: string;
  date: string;
  merchantNorm: string;
  transactionId: string | null;
  ingestedAt: string;
}

export type CaptureChannel = 'folder' | 'gdrive' | 'todoist' | 'p2p' | 'local_receipt' | 'url_import';

export interface CompanionCaptureEnvelopeJson {
  capture_envelope: 1;
  id?: string;
  vaultId?: string;
  createdAt?: string;
  kind: 'text' | 'notification' | 'image' | 'file' | 'audio';
  accountHint?: string;
  noteText?: string;
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
  notification?: {
    source_os?: string;
    app?: string;
    title?: string;
    notification?: string;
    big_text?: string;
    card?: string;
    date?: string;
  };
}

/**
 * Unwraps a `capture_envelope: 1` JSON payload produced by the Android companion
 * (or compatible inbox writers) into a `CaptureEnvelope` ready for `ingestCapture()`.
 * Returns `null` if `rawText` is not a companion envelope JSON.
 */
export function resolveCompanionEnvelope(
  rawText: string,
  defaults: {
    id: string;
    channel: CaptureChannel;
    createdAt: string;
    alwaysNeedsReview?: boolean;
    silentToast?: boolean;
  },
): CaptureEnvelope | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  let parsed: Partial<CompanionCaptureEnvelopeJson>;
  try {
    parsed = JSON.parse(trimmed) as Partial<CompanionCaptureEnvelopeJson>;
  } catch {
    return null;
  }
  if (parsed.capture_envelope !== 1 || !parsed.kind) return null;

  const id = parsed.id?.trim() || defaults.id;
  const createdAt = parsed.createdAt?.trim() || defaults.createdAt;
  const accountHint = parsed.accountHint?.trim() || undefined;
  const noteText = parsed.noteText?.trim() || undefined;
  const alwaysNeedsReview = defaults.alwaysNeedsReview ?? true;
  const silentToast = defaults.silentToast ?? true;

  if (parsed.kind === 'notification' && parsed.notification) {
    const payload = {
      source_os: parsed.notification.source_os || 'android',
      ...parsed.notification,
      ...(accountHint && !parsed.notification.card ? { card: accountHint } : {}),
    };
    return {
      id,
      channel: defaults.channel,
      kind: 'json',
      rawText: JSON.stringify(payload),
      accountHint,
      createdAt,
      transactionSource: 'phone',
      alwaysNeedsReview,
      silentToast,
    };
  }

  if (parsed.kind === 'image' && parsed.imageBase64) {
    return {
      id,
      channel: defaults.channel,
      kind: 'image',
      imageBase64: parsed.imageBase64,
      imageMimeType: parsed.imageMimeType || 'image/jpeg',
      noteText: noteText ?? parsed.text?.trim() ?? undefined,
      accountHint,
      createdAt,
      transactionSource: 'phone',
      alwaysNeedsReview,
      silentToast,
    };
  }

  if ((parsed.kind === 'file' || parsed.kind === 'audio') && parsed.fileBase64) {
    return {
      id,
      channel: defaults.channel,
      kind: parsed.kind,
      fileBase64: parsed.fileBase64,
      fileMimeType:
        parsed.fileMimeType ||
        (parsed.kind === 'audio' ? 'audio/mp4' : 'application/pdf'),
      fileName: parsed.fileName?.trim() || undefined,
      noteText: noteText ?? parsed.text?.trim() ?? undefined,
      accountHint,
      createdAt,
      transactionSource: 'phone',
      alwaysNeedsReview,
      silentToast,
    };
  }

  const textBody = noteText || parsed.text?.trim() || '';
  if (!textBody) return null;
  return {
    id,
    channel: defaults.channel,
    kind: 'text',
    rawText: textBody,
    accountHint,
    createdAt,
    transactionSource: 'phone',
    alwaysNeedsReview,
    silentToast,
  };
}

export interface CaptureEnvelope {
  id: string;
  channel: CaptureChannel;
  kind: 'text' | 'json' | 'email' | 'image' | 'file' | 'audio';
  rawText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  fileBase64?: string;
  fileMimeType?: string;
  fileName?: string;
  accountHint?: string;
  noteText?: string;
  /** ISO timestamp from the source (file mtime, Todoist added_at, outbox createdAt) */
  createdAt?: string;
  /** Optional fallback date candidates (e.g. Todoist due date or filename date) */
  dateCandidates?: Array<string | null | undefined>;
  /** Optional fallback timestamp candidates */
  timestampCandidates?: Array<string | null | undefined>;
  /** When true, filtered promo email JSON skips Gemini fallback (used for automated email feeds) */
  strictEmailFilter?: boolean;
  /** Explicit AI credentials/model overrides */
  aiToken?: string;
  aiModel?: string;
  /** Override transaction `source` column */
  transactionSource?: Transaction['source'];
  /** When true, always flag needsReview=true; when false, only flag on match/email/uncategorized */
  alwaysNeedsReview?: boolean;
  /** Custom toast prefix */
  toastPrefix?: string;
  /** Suppress per-item toast (useful for batch imports) */
  silentToast?: boolean;
  /** Skip exact/hash idempotency check (e.g. explicit manual re-import in ReceiptImportDialog) */
  skipIdempotency?: boolean;
  /** Window in minutes for cross-source fuzzy dedupe (default 15) */
  fuzzyWindowMinutes?: number;
  /** When true, insert transaction as already reconciled so account balances and currentCash are untouched. */
  reconciled?: boolean;
}

export interface CaptureDedupeStore {
  hasById(id: string): boolean;
  hasByHash(hash: string): boolean;
  listCandidates(date: string, currency: string): IngestedCaptureRow[];
  listRecent(limit?: number): IngestedCaptureRow[];
  record(row: IngestedCaptureRow): void;
}

export interface CapturePipelineOptions {
  addTransaction: (tx: Omit<Transaction, 'id'>) => string | void;
  accounts: Account[];
  updateAccount?: (account: Account) => void;
  categoryNames?: string[];
  defaultCurrency?: Currency;
  recurringTransactions?: RecurringTransaction[];
  transactions?: Transaction[];
  projects?: Project[];
  projectItems?: ProjectItem[];
  useProjectCategories?: boolean;
  dedupeStore?: CaptureDedupeStore;
}

export interface IngestCaptureResult {
  status: 'imported' | 'duplicate' | 'unparseable';
  duplicateReason?: 'id' | 'hash' | 'fuzzy';
  parsed?: ParsedNotificationResult;
  summary?: string;
  transactionId?: string;
  usedOcrFallback?: boolean;
  reason?: string;
}

// ─── Pure Normalization & Hashing Helpers ────────────────────────────

const CARD_TAIL_NOISE = /\b(?:card|mastercard|visa|amex|apple\s+pay|google\s+wallet|revolut)\b|[•*]{2,}\s*\d{4}/gi;

export function normalizeMerchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(CARD_TAIL_NOISE, ' ')
    .replace(/[^a-z0-9à-ÿ]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic synchronous 64-bit hex hash (dual FNV-1a 32-bit) that works
 * identically in browsers, Service Workers, and Node unit tests.
 */
export function computeCaptureContentHash(
  envelope: Pick<CaptureEnvelope, 'kind' | 'rawText' | 'imageBase64' | 'fileBase64' | 'fileMimeType' | 'accountHint'>,
): string {
  const payload =
    envelope.kind === 'image'
      ? `img:${(envelope.imageBase64 ?? '').slice(0, 4096)}:${(envelope.imageBase64 ?? '').length}:${(envelope.rawText ?? '').trim()}`
      : envelope.kind === 'file' || envelope.kind === 'audio'
        ? `${envelope.kind}:${envelope.fileMimeType ?? ''}:${(envelope.fileBase64 ?? '').slice(0, 4096)}:${(envelope.fileBase64 ?? '').length}:${(envelope.rawText ?? '').trim()}`
        : `txt:${(envelope.rawText ?? '').trim().replace(/\s+/g, ' ')}`;
  const full = `${payload}|${(envelope.accountHint ?? '').trim().toLowerCase()}`;

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < full.length; i++) {
    const c = full.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function isFuzzyDuplicateCandidate(
  existing: Pick<IngestedCaptureRow, 'date' | 'amount' | 'currency' | 'merchantNorm' | 'ingestedAt'>,
  incoming: Pick<IngestedCaptureRow, 'date' | 'amount' | 'currency' | 'merchantNorm' | 'ingestedAt'>,
  windowMinutes = 15,
): boolean {
  if (existing.currency.toUpperCase() !== incoming.currency.toUpperCase()) return false;
  if (Math.abs(existing.amount - incoming.amount) > 0.01) return false;

  const sameMerchant =
    existing.merchantNorm === incoming.merchantNorm ||
    (existing.merchantNorm.length >= 4 &&
      incoming.merchantNorm.length >= 4 &&
      (existing.merchantNorm.includes(incoming.merchantNorm) ||
        incoming.merchantNorm.includes(existing.merchantNorm)));

  // Same date + matching/overlapping merchant name + identical amount/currency
  if (existing.date === incoming.date && sameMerchant) {
    return true;
  }

  // Tight timestamp window (e.g., Apple Pay tap + email receipt arriving within 15 minutes for exact same amount)
  const t1 = Date.parse(existing.ingestedAt);
  const t2 = Date.parse(incoming.ingestedAt);
  if (Number.isFinite(t1) && Number.isFinite(t2)) {
    const diffMinutes = Math.abs(t1 - t2) / 60_000;
    if (diffMinutes <= windowMinutes) {
      // If both merchants exist and share at least one meaningful word or same date
      const words1 = new Set(existing.merchantNorm.split(' ').filter(w => w.length >= 3));
      const words2 = incoming.merchantNorm.split(' ').filter(w => w.length >= 3);
      const sharesWord = words2.some(w => words1.has(w));
      if (sameMerchant || sharesWord || existing.date === incoming.date) {
        return true;
      }
    }
  }

  return false;
}

// ─── Default Dedupe Store (SQLite when initialized, else ephemeral) ──

export function createInMemoryDedupeStore(initialRows: IngestedCaptureRow[] = []): CaptureDedupeStore {
  const rows: IngestedCaptureRow[] = [...initialRows];
  return {
    hasById(id: string) {
      return rows.some(r => r.id === id);
    },
    hasByHash(hash: string) {
      return rows.some(r => r.contentHash === hash);
    },
    listCandidates(date: string, currency: string) {
      return rows.filter(r => r.date === date && r.currency === currency);
    },
    listRecent(limit = 200) {
      return rows.slice(0, limit);
    },
    record(row: IngestedCaptureRow) {
      const idx = rows.findIndex(r => r.id === row.id);
      if (idx >= 0) {
        rows[idx] = row;
      } else {
        rows.unshift(row);
      }
    },
  };
}

let registeredDefaultStore: CaptureDedupeStore | null = null;

export function registerDefaultDedupeStore(store: CaptureDedupeStore | null): void {
  registeredDefaultStore = store;
}

export function getDefaultDedupeStore(): CaptureDedupeStore | null {
  return registeredDefaultStore;
}

// ─── Date & Timestamp Resolution ─────────────────────────────────────

function formatLocalDate(dateObj: Date): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateCandidate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dateObj = new Date(trimmed);
  if (!Number.isNaN(dateObj.getTime())) {
    return formatLocalDate(dateObj);
  }
  return null;
}

function parseTimestampCandidate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || !/\d{1,2}:\d{2}/.test(trimmed)) return null;
  const dateObj = new Date(trimmed);
  if (!Number.isNaN(dateObj.getTime())) {
    return dateObj.toISOString();
  }
  return null;
}

function resolveAiCredentials(envelope: CaptureEnvelope): { aiToken?: string; aiModel?: string } {
  const hasLS = typeof localStorage !== 'undefined';
  const aiToken =
    envelope.aiToken !== undefined
      ? envelope.aiToken
      : hasLS
        ? localStorage.getItem('budgetTracker_aiToken') || undefined
        : undefined;
  const aiModel =
    envelope.aiModel !== undefined
      ? envelope.aiModel
      : hasLS
        ? localStorage.getItem('budgetTracker_aiModel') || undefined
        : undefined;
  return { aiToken, aiModel };
}

// ─── Core Unified Pipeline ───────────────────────────────────────────

export async function ingestCapture(
  envelope: CaptureEnvelope,
  options: CapturePipelineOptions,
): Promise<IngestCaptureResult> {
  const dedupeStore = options.dedupeStore ?? getDefaultDedupeStore();
  const contentHash = computeCaptureContentHash(envelope);

  // 1. Exact ID & Content-Hash Idempotency
  if (!envelope.skipIdempotency && dedupeStore) {
    if (dedupeStore.hasById(envelope.id)) {
      return { status: 'duplicate', duplicateReason: 'id' };
    }
    if (dedupeStore.hasByHash(contentHash)) {
      return { status: 'duplicate', duplicateReason: 'hash' };
    }
  }

  const baseCurrency = options.defaultCurrency ?? getBaseCurrency();
  const { aiToken, aiModel } = resolveAiCredentials(envelope);

  // 2. Parse Payload (Image vs Text/JSON/Email)
  let parsed: ParsedNotificationResult | null = null;
  let usedOcrFallback = false;

  if (envelope.kind === 'image') {
    if (!envelope.imageBase64) {
      return { status: 'unparseable', reason: 'Empty image payload' };
    }
    parsed = await parseReceiptImageWithAI(
      envelope.imageBase64,
      envelope.imageMimeType || 'image/jpeg',
      {
        defaultCurrency: baseCurrency,
        accounts: options.accounts,
        accountHint: envelope.accountHint,
        noteText: envelope.noteText ?? envelope.rawText,
        aiToken,
        aiModel,
      },
    );

    if (!parsed || parsed.amount <= 0) {
      usedOcrFallback = true;
      const ocrToastId = envelope.silentToast
        ? undefined
        : toast.loading('Reading receipt locally with offline OCR…');
      try {
        parsed = await parseReceiptImageWithOcr(
          envelope.imageBase64,
          envelope.imageMimeType || 'image/jpeg',
          {
            defaultCurrency: baseCurrency,
            accounts: options.accounts,
            accountHint: envelope.accountHint,
            noteText: envelope.noteText ?? envelope.rawText,
          },
        );
      } finally {
        if (ocrToastId !== undefined) toast.dismiss(ocrToastId);
      }
    }

    if (!parsed || parsed.amount <= 0) {
      const fallbackNote = (envelope.noteText ?? envelope.rawText ?? '').trim();
      if (fallbackNote) {
        parsed = parseTaskPayload(fallbackNote, {
          defaultCurrency: baseCurrency,
          accounts: options.accounts,
        });
      }
    }

    if (!parsed || parsed.amount <= 0) {
      if (!envelope.silentToast) {
        toast.error('Could not read a total from that receipt image (tried AI Vision & local OCR). Try cropping closer to the total.');
      }
      return { status: 'unparseable', reason: 'No amount detected in receipt image' };
    }
  } else if (envelope.kind === 'file' || envelope.kind === 'audio') {
    const fallbackNote = (envelope.noteText ?? envelope.rawText ?? '').trim();
    if (envelope.fileBase64 && aiToken) {
      parsed = await parseReceiptMediaWithAI(
        envelope.fileBase64,
        envelope.fileMimeType || (envelope.kind === 'audio' ? 'audio/webm' : 'application/pdf'),
        {
          defaultCurrency: baseCurrency,
          accounts: options.accounts,
          accountHint: envelope.accountHint,
          noteText: fallbackNote || undefined,
          aiToken,
          aiModel,
        },
      );
    }

    if ((!parsed || parsed.amount <= 0) && fallbackNote) {
      parsed = parseTaskPayload(fallbackNote, {
        defaultCurrency: baseCurrency,
        accounts: options.accounts,
      });
    }

    if ((!parsed || parsed.amount <= 0) && envelope.fileBase64 && !aiToken) {
      parsed = await parseReceiptMediaWithAI(
        envelope.fileBase64,
        envelope.fileMimeType || (envelope.kind === 'audio' ? 'audio/webm' : 'application/pdf'),
        {
          defaultCurrency: baseCurrency,
          accounts: options.accounts,
          accountHint: envelope.accountHint,
          noteText: fallbackNote || undefined,
          aiToken,
          aiModel,
        },
      );
    }

    if (!parsed || parsed.amount <= 0) {
      if (!envelope.silentToast) {
        toast.error(
          envelope.kind === 'audio'
            ? 'Could not transcribe a transaction from that voice memo. Make sure a Gemini API key is configured in Settings.'
            : 'Could not extract a total from that PDF attachment. Make sure a Gemini API key is configured in Settings.',
        );
      }
      return { status: 'unparseable', reason: `No amount detected in ${envelope.kind}` };
    }
  } else {
    const trimmed = (envelope.rawText ?? '').trim();
    if (!trimmed) {
      return { status: 'unparseable', reason: 'Empty text payload' };
    }

    // Handle explicit JSON email payload when manual/local import doesn't require promo filtering
    if (!envelope.strictEmailFilter && trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as {
          source?: string;
          from?: string;
          subject?: string;
          body?: string;
          date?: string;
        };
        if (
          obj.source === 'email' ||
          obj.source === 'screen' ||
          obj.subject !== undefined ||
          obj.from !== undefined ||
          obj.body !== undefined
        ) {
          parsed = parseEmailReceipt(
            {
              from: obj.from,
              subject: obj.subject,
              body: obj.body ?? '',
              date: obj.date,
              requireReceiptKeyword: false,
            },
            { defaultCurrency: baseCurrency, accounts: options.accounts },
          );
        }
      } catch {
        // Fall through to general parsers
      }
    }

    if (!parsed && envelope.kind === 'email' && !envelope.strictEmailFilter) {
      parsed = parseEmailReceipt(
        { body: trimmed, requireReceiptKeyword: false },
        { defaultCurrency: baseCurrency, accounts: options.accounts },
      );
    }

    if (!parsed) {
      parsed = parseTaskPayload(trimmed, {
        defaultCurrency: baseCurrency,
        accounts: options.accounts,
      });
    }

    if (!parsed && !envelope.strictEmailFilter) {
      parsed = parseEmailReceipt(
        { body: trimmed, requireReceiptKeyword: false },
        { defaultCurrency: baseCurrency, accounts: options.accounts },
      );
    }

    if (!parsed) {
      // Respect strictEmailFilter: don't run Gemini on filtered promotional emails
      let isFilteredEmail = false;
      if (envelope.strictEmailFilter) {
        try {
          const maybeJson = JSON.parse(trimmed) as { source?: string };
          if (maybeJson?.source?.toLowerCase() === 'email') isFilteredEmail = true;
        } catch {
          // not JSON
        }
      }
      if (!isFilteredEmail) {
        parsed = await parseTaskWithAIFallback(trimmed.slice(0, 2500), {
          defaultCurrency: baseCurrency,
          accounts: options.accounts,
          aiToken,
          aiModel,
        });
      }
    }

    if (!parsed || parsed.amount <= 0) {
      return { status: 'unparseable', reason: 'No amount detected in capture' };
    }
  }

  // 3. Resolve Date & Timestamp
  const todayStr = formatLocalDate(new Date());
  const isMediaCapture = envelope.kind === 'image' || envelope.kind === 'file' || envelope.kind === 'audio';
  const parsedDateCandidate = (() => {
    const resolved = parseDateCandidate(parsed.date);
    // Physical receipt photos/PDFs/voice notes cannot be dated in the future (guards against DD/MM vs MM/DD swaps)
    if (resolved && isMediaCapture && resolved > todayStr) {
      return null;
    }
    return resolved;
  })();
  const dateCandidates = [
    parsedDateCandidate,
    ...(envelope.dateCandidates ?? []),
    envelope.createdAt,
  ];
  let txDate = todayStr;
  for (const cand of dateCandidates) {
    const resolved = parseDateCandidate(cand);
    if (resolved) {
      txDate = resolved;
      break;
    }
  }

  const timestampCandidates = [
    parsed.timestamp,
    parsed.date,
    ...(envelope.timestampCandidates ?? []),
    envelope.createdAt,
  ];
  let txTimestamp = new Date().toISOString();
  for (const cand of timestampCandidates) {
    const resolvedTs = parseTimestampCandidate(cand);
    if (resolvedTs) {
      txTimestamp = resolvedTs;
      break;
    }
  }

  // 4. Cross-Source Fuzzy Deduplication
  const merchantNorm = normalizeMerchantKey(parsed.description);
  const windowMinutes = envelope.fuzzyWindowMinutes ?? 15;
  if (!envelope.skipIdempotency && dedupeStore) {
    const incomingCheck = {
      date: txDate,
      amount: parsed.amount,
      currency: parsed.currency,
      merchantNorm,
      ingestedAt: txTimestamp,
    };
    const dateCandidatesRows = dedupeStore.listCandidates(txDate, parsed.currency);
    const recentRows = dedupeStore.listRecent(50);
    const seenIds = new Set<string>();
    const combinedRows: IngestedCaptureRow[] = [];
    for (const r of [...dateCandidatesRows, ...recentRows]) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        combinedRows.push(r);
      }
    }

    const existingTxIds = options.transactions
      ? new Set(options.transactions.map(t => t.id))
      : null;

    const fuzzyMatch = combinedRows.find(existing => {
      // Ignore orphaned dedupe rows whose linked transaction was already deleted
      if (existingTxIds && existing.transactionId && !existingTxIds.has(existing.transactionId)) {
        return false;
      }
      return isFuzzyDuplicateCandidate(existing, incomingCheck, windowMinutes);
    });
    if (fuzzyMatch) {
      // Record this capture ID too so future polls skip it immediately without re-parsing
      dedupeStore.record({
        id: envelope.id,
        source: envelope.channel,
        contentHash,
        amount: parsed.amount,
        currency: parsed.currency,
        date: txDate,
        merchantNorm,
        transactionId: fuzzyMatch.transactionId,
        ingestedAt: txTimestamp,
      });
      if (!envelope.silentToast) {
        toast.info(
          `Skipped duplicate: ${parsed.description} (${formatCurrency(parsed.amount, parsed.currency)})`,
        );
      }
      return {
        status: 'duplicate',
        duplicateReason: 'fuzzy',
        parsed,
        summary: `${parsed.description} (duplicate skipped)`,
      };
    }
  }

  // 5. Account Matching
  let identifiedAccountId: string | undefined;
  if (envelope.accountHint?.trim()) {
    const explicitMatch = identifyAccountForTransaction(
      { description: envelope.accountHint },
      options.accounts,
    );
    if (explicitMatch) {
      identifiedAccountId = explicitMatch.id;
    }
  }
  if (!identifiedAccountId && parsed.matchedAccount) {
    identifiedAccountId = parsed.matchedAccount.id;
  } else if (!identifiedAccountId && parsed.accountHint && parsed.format === 'ios_json' && !envelope.silentToast) {
    toast.warning(`Card matching '${parsed.accountHint}' found, but no account matches it in Accounts.`);
  }

  // 6. Recurring, Categorization, Future & Project Matching
  const matchedRecurring =
    options.recurringTransactions && options.recurringTransactions.length > 0
      ? findMatchingRecurringRule(
          {
            description: parsed.description,
            amount: parsed.amount,
            currency: parsed.currency,
            type: parsed.type,
          },
          options.recurringTransactions,
        )
      : null;

  let category: string | undefined = matchedRecurring?.category;
  if (!category && parsed.type === 'expense') {
    const cat = await categorizeTransaction(parsed.description, aiToken, aiModel, options.categoryNames);
    if (cat && cat !== 'Other') category = cat;
  }

  const isEmailSource =
    envelope.kind === 'email' || parsed.format === 'email_json' || parsed.format === 'email_text';
  const finalDescription = matchedRecurring ? matchedRecurring.description : parsed.description;
  const originalDescription =
    matchedRecurring &&
    matchedRecurring.description.trim().toLowerCase() !== parsed.description.trim().toLowerCase()
      ? parsed.description
      : undefined;

  const matchedFuture =
    !matchedRecurring && options.transactions && options.transactions.length > 0
      ? findBestFutureMatch(
          {
            description: parsed.description,
            amount: parsed.amount,
            currency: parsed.currency,
            type: parsed.type,
            date: txDate,
            category,
          },
          options.transactions,
        )
      : null;

  const matchedRecurringOccurrence =
    !matchedRecurring && !matchedFuture && options.recurringTransactions && options.recurringTransactions.length > 0
      ? findBestRecurringOccurrenceMatch(
          {
            description: parsed.description,
            amount: parsed.amount,
            currency: parsed.currency,
            type: parsed.type,
            date: txDate,
            category,
          },
          options.recurringTransactions,
          options.transactions ?? [],
        )
      : null;

  const useProjectCategories = options.useProjectCategories ?? true;
  const hasProjectContext = Boolean(options.projects && options.projects.length > 0 && options.projectItems);
  const matchedProjectItem =
    !matchedRecurring && !matchedFuture && !matchedRecurringOccurrence && hasProjectContext
      ? findBestProjectItemMatch(
          {
            description: finalDescription,
            originalDescription,
            amount: parsed.amount,
            currency: parsed.currency,
            type: parsed.type,
            date: txDate,
            category,
          },
          options.projects!,
          options.projectItems!,
          { useProjectCategories },
        )
      : null;

  const matchedProject =
    !matchedRecurring && !matchedFuture && !matchedRecurringOccurrence && !matchedProjectItem && hasProjectContext
      ? findBestProjectSuggestion(
          {
            description: finalDescription,
            originalDescription,
            amount: parsed.amount,
            currency: parsed.currency,
            type: parsed.type,
            date: txDate,
            category,
          },
          options.projects!,
          options.projectItems!,
          options.transactions ?? [],
          { useProjectCategories },
        )
      : null;

  const autoProjectId = matchedRecurring?.projectId ?? matchedProject?.project.id;
  const autoEstimateId = matchedRecurring?.estimateBudgetId ?? matchedProject?.recommendedEstimate?.id;

  const resolvedSource: Transaction['source'] =
    envelope.transactionSource ??
    (isEmailSource
      ? 'email'
      : envelope.channel === 'todoist'
        ? 'todoist'
        : envelope.channel === 'folder'
          ? 'folder'
          : envelope.channel === 'p2p'
            ? 'phone'
            : 'email');

  const needsReview =
    envelope.alwaysNeedsReview !== undefined
      ? envelope.alwaysNeedsReview
      : Boolean(
          matchedRecurring ||
            matchedFuture ||
            matchedRecurringOccurrence ||
            matchedProjectItem ||
            matchedProject ||
            isEmailSource ||
            !category,
        );

  const txId = options.addTransaction({
    date: txDate,
    description: finalDescription,
    originalDescription,
    amount: parsed.amount,
    currency: parsed.currency,
    type: parsed.type,
    paid: true,
    reconciled: envelope.reconciled ? true : undefined,
    source: resolvedSource,
    needsReview,
    createdAt: txTimestamp,
    category,
    projectId: autoProjectId,
    estimateBudgetId: autoEstimateId,
    accountId: identifiedAccountId ?? matchedRecurring?.accountId,
    recurringId: matchedRecurring?.id,
  });

  // 7. Record Idempotency Row
  if (dedupeStore) {
    dedupeStore.record({
      id: envelope.id,
      source: envelope.channel,
      contentHash,
      amount: parsed.amount,
      currency: parsed.currency,
      date: txDate,
      merchantNorm,
      transactionId: typeof txId === 'string' ? txId : null,
      ingestedAt: txTimestamp,
    });
  }

  const formattedAmt = formatCurrency(parsed.amount, parsed.currency);
  const catSuffix = category ? ` · ${category}` : '';
  const matchSuffix = matchedRecurring
    ? ` · Matched recurring`
    : matchedFuture
      ? ` · Matches unpaid "${matchedFuture.transaction.description}"`
      : matchedRecurringOccurrence
        ? ` · Matches recurring "${matchedRecurringOccurrence.recurring.description}"`
        : matchedProjectItem
          ? ` · Matches planned "${matchedProjectItem.project.name} > ${matchedProjectItem.item.description}"`
          : matchedProject
            ? ` · Auto-assigned to ${matchedProject.project.name}${matchedProject.recommendedEstimate ? ` > ${matchedProject.recommendedEstimate.description}` : ''}`
            : '';

  const summary = `${finalDescription} (${formattedAmt}${catSuffix})`;

  if (!envelope.silentToast) {
    const basePrefix =
      envelope.toastPrefix ??
      (envelope.kind === 'image'
        ? envelope.channel === 'p2p'
          ? 'Synced receipt photo'
          : 'Imported receipt photo'
        : envelope.kind === 'file'
          ? 'Synced PDF receipt'
          : envelope.kind === 'audio'
            ? 'Synced voice note'
            : envelope.channel === 'p2p'
              ? 'Synced from phone'
              : envelope.channel === 'folder'
                ? 'Synced from Inbox folder'
                : 'Imported receipt');
    const prefix = usedOcrFallback ? `${basePrefix} (OCR)` : basePrefix;
    toast.success(`${prefix}: ${finalDescription} (${formattedAmt}${catSuffix}${matchSuffix})`);
  }

  return {
    status: 'imported',
    parsed,
    summary,
    transactionId: typeof txId === 'string' ? txId : undefined,
    usedOcrFallback,
  };
}
