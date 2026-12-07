/**
 * 100% client-side offline OCR fallback for receipt photos & screenshots.
 * Lazy-loads `tesseract.js` ONLY when Gemini Vision is unavailable, offline, or fails,
 * so it adds 0 KB to the initial bundle.
 */
import { identifyAccountForTransaction } from './account-matcher';
import {
  parseEmailReceipt,
  parseTaskPayload,
  type ParsedNotificationResult,
} from './notificationParser';
import type { Account, Currency } from './types';

let cachedWorkerPromise: Promise<import('tesseract.js').Worker> | null = null;

async function getOcrWorker(): Promise<import('tesseract.js').Worker> {
  if (!cachedWorkerPromise) {
    cachedWorkerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker('eng');
    })();
  }
  return cachedWorkerPromise;
}

/**
 * Normalizes noisy OCR receipt text and extracts transaction details using the
 * deterministic receipt/notification parsers. Exported as a pure function for unit testing.
 */
export function parseOcrReceiptText(
  ocrText: string,
  options: {
    defaultCurrency: Currency;
    accounts: Account[];
    accountHint?: string;
    noteText?: string;
  },
): ParsedNotificationResult | null {
  const cleaned = ocrText
    .replace(/\r\n/g, '\n')
    // Common OCR misreads near currency/numbers (e.g. "CHF 12, 50" or "12 . 50" -> "12.50")
    .replace(/(\d)\s*[.,]\s*(\d{2})(?!\d)/g, '$1.$2')
    .replace(/[|]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (!cleaned) return null;

  const lines = cleaned
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  // Use the first plausible non-numeric header line as a merchant hint if available
  const headerMerchant = lines.find(
    l =>
      l.length >= 2 &&
      l.length <= 45 &&
      /[A-Za-zÀ-ÿ]{2,}/.test(l) &&
      !/^(?:receipt|invoice|tax|vat|mwst|tva|iva|date|time|tel|phone|www\.|http|\d)/i.test(l),
  );

  const combinedBody = options.noteText?.trim()
    ? `${cleaned}\n${options.noteText.trim()}`
    : cleaned;

  let parsed = parseEmailReceipt(
    {
      subject: headerMerchant,
      body: combinedBody,
      requireReceiptKeyword: false,
    },
    {
      defaultCurrency: options.defaultCurrency,
      accounts: options.accounts,
    },
  );

  if (!parsed) {
    parsed = parseTaskPayload(combinedBody, {
      defaultCurrency: options.defaultCurrency,
      accounts: options.accounts,
    });
  }

  if (!parsed || parsed.amount <= 0) return null;

  // Apply explicit mobile account chip override if provided
  if (options.accountHint?.trim()) {
    const matched = identifyAccountForTransaction({ description: options.accountHint }, options.accounts);
    if (matched) {
      parsed = {
        ...parsed,
        matchedAccount: matched,
        accountHint: options.accountHint.trim(),
      };
    }
  }

  // Prefer the clean receipt header merchant over a generic fallback description
  if (
    headerMerchant &&
    (!parsed.description || /^(?:receipt|purchase|expense|payment|transaction)$/i.test(parsed.description.trim()))
  ) {
    parsed = {
      ...parsed,
      description: headerMerchant.slice(0, 60),
    };
  }

  return parsed;
}

/**
 * Runs local in-browser OCR on a base64 receipt photo / screenshot and parses the result.
 */
export async function parseReceiptImageWithOcr(
  imageBase64: string,
  mimeType: string,
  options: {
    defaultCurrency: Currency;
    accounts: Account[];
    accountHint?: string;
    noteText?: string;
  },
): Promise<ParsedNotificationResult | null> {
  try {
    const worker = await getOcrWorker();
    const dataUrl = imageBase64.startsWith('data:')
      ? imageBase64
      : `data:${mimeType || 'image/jpeg'};base64,${imageBase64}`;
    const result = await worker.recognize(dataUrl);
    const rawText = result?.data?.text ?? '';
    return parseOcrReceiptText(rawText, options);
  } catch (err) {
    console.warn('Local OCR fallback failed:', err);
    return null;
  }
}
