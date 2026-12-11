import { identifyAccountForTransaction } from './account-matcher';
import { getEffectiveAiModel, getEffectiveAiToken } from './categorizer';
import { parseEmlContent } from './receiptImport';
import type { Account, Currency, TransactionType } from './types';
import { SUPPORTED_CURRENCIES } from './types';

export interface ParsedNotificationResult {
  amount: number;
  currency: Currency;
  description: string;
  type: TransactionType;
  date?: string;
  timestamp?: string; // Full ISO timestamp when input includes time (hours/minutes)
  matchedAccount?: Account;
  accountHint?: string;
  format: 'ios_json' | 'android_json' | 'email_json' | 'email_text' | 'shorthand' | 'raw_text' | 'ai_extracted';
}

interface RawPayloadJson {
  // iOS shortcut fields
  amount?: string | number;
  merchant?: string;
  card?: string | number;
  date?: string;
  type?: string;
  currency?: string;
  // Email fields
  source?: string;
  from?: string;
  sender?: string;
  subject?: string;
  // Android MacroDroid / Tasker fields
  source_os?: string;
  app?: string;
  title?: string;
  notification?: string;
  big_text?: string;
  text?: string;
  body?: string;
}

const UNSUBSTITUTED_MACRODROID_TOKEN_REGEX = /^\[(?:not_text_big|not_title|notification|not_app_name|lv=[^\]]+)\]$/i;

function cleanMacroDroidField(value: unknown): string {
  if (value === undefined || value === null) return '';
  const trimmed = String(value).trim();
  if (!trimmed || UNSUBSTITUTED_MACRODROID_TOKEN_REGEX.test(trimmed)) return '';
  return trimmed;
}

function combineNotificationBody(primary: unknown, bigText: unknown): string {
  const main = cleanMacroDroidField(primary);
  const big = cleanMacroDroidField(bigText);
  if (!big) return main;
  if (!main) return big;
  if (big.toLowerCase().includes(main.toLowerCase())) return big;
  if (main.toLowerCase().includes(big.toLowerCase())) return main;
  return `${main} — ${big}`;
}

const SYMBOL_TO_CURRENCY: Array<[RegExp, Currency]> = [
  [/€/, 'EUR'],
  [/US\s*\$|\$/, 'USD'],
  [/£/, 'GBP'],
  [/¥/, 'JPY'],
  [/\bS?Fr(?:\.(?!\w)|\b)/i, 'CHF'],
  [/₹/, 'INR'],
  [/₩/, 'KRW'],
  [/₺/, 'TRY'],
  [/₪/, 'ILS'],
  [/R\$/, 'BRL'],
  [/zł/i, 'PLN'],
  [/Kč/i, 'CZK'],
];

const INCOME_KEYWORDS = [
  'received', 'credited', 'refund', 'refunded', 'cashback', 'deposit', 'deposited',
  'incoming', 'salary', 'accredito', 'ricevuto', 'rimborso', 'gutschrift', 'eingang',
  'reçu', 'remboursement', 'verso di te', 'sent you',
];

const INVESTMENT_KEYWORDS = [
  'invested', 'investment', 'bought shares', 'etf', 'stock purchase',
];

const RECEIPT_KEYWORDS = [
  'receipt', 'invoice', 'order', 'payment', 'charged', 'purchase', 'transaction',
  'total', 'paid', 'billed', 'subscription', 'renewal', 'expense', 'booking',
  'fattura', 'ricevuta', 'ordine', 'pagamento', 'addebito', 'acquisto',
  'quittung', 'rechnung', 'bestellung', 'zahlung', 'beleg',
  'reçu', 'facture', 'commande', 'paiement', 'recibo', 'factura',
  'refund', 'rimborso', 'erstattung', 'remboursement',
];

const STRONG_CONFIRMATION_KEYWORDS = [
  'receipt', 'invoice', 'total paid', 'amount paid', 'amount charged', 'you paid',
  'order confirmed', 'order confirmation', 'thank you for your order', 'payment received',
  'payment confirmation', 'has been charged', 'fattura', 'ricevuta', 'quittung', 'rechnung',
  'reçu', 'facture', 'recibo', 'factura',
];

const PROMO_DECOY_PATTERNS: RegExp[] = [
  /\b(?:save\s+up\s+to|up\s+to\s+\d+%\s+off|off\s+your\s+next|promo\s+code|discount\s+code|coupon\s+code|use\s+code|limited[\s-]+time\s+offer|flash\s+sale|win\s+up\s+to|refer\s+a\s+friend|earn\s+(?:up\s+to\s+)?[€$£])\b/i,
];

const GENERIC_EMAIL_DOMAINS = new Set([
  'gmail', 'googlemail', 'outlook', 'hotmail', 'live', 'msn', 'icloud', 'me', 'mac',
  'yahoo', 'proton', 'protonmail', 'pm', 'fastmail', 'gmx', 'web', 't-online', 'libero', 'virgilio',
]);

const GENERIC_SENDER_NOISE = /\b(?:no[\s-]?reply|noreply|do[\s-]?not[\s-]?reply|receipts?|billing|invoices?|orders?|payments?|notifications?|alerts?|support|help|info|team|hello|customerservice|customer\s+service|service|mail|email|confirmations?)\b/gi;

const SUPPORTED_CURRENCY_CODES_PATTERN = SUPPORTED_CURRENCIES.join('|');

const SWISS_FRANC_TOKEN = '\\bS?Fr(?:\\.(?!\\w)|\\b)';

const CURRENCY_AMOUNT_REGEX = new RegExp(
  `(?:(US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b)\\s*[-+]?\\s*(\\d{1,3}(?:[.,'\\s]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)|[-+]?\\s*(\\d{1,3}(?:[.,'\\s]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s*(US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|zł|Kč|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b))`,
  'gi',
);

const STRIP_AMOUNT_REGEX = new RegExp(
  `(?:(?:US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b)\\s*)?[-+]?\\d{1,3}(?:[.,']\\d{3})*(?:[.,]\\d{1,2})?(?:\\s*(?:US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|zł|Kč|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b))?`,
  'gi',
);

const TOTAL_LINE_REGEX = /\b(?:grand\s+total|total\s+paid|amount\s+paid|amount\s+charged|total\s+charged|order\s+total|payment\s+total|amount\s+due|total\s+due|charged\s+amount|you\s+paid|totale\s+pagato|importo\s+totale|da\s+pagare|importo|totale|gesamtbetrag|gesamtsumme|endbetrag|zu\s+zahlen|endsumme|summe|betrag|gesamt|montant\s+total|montant\s+pay[ée]|[àa]\s+payer|total\s+ttc|importe\s+total|total)\b/i;

const SUBTOTAL_LINE_REGEX = /\b(?:sub[\s-]?total|subtotale|zwischensumme|sous[\s-]?total)\b/i;

function extractCurrencyAmountMatches(
  text: string,
  fallbackCurrency: Currency,
): Array<{ amount: number; currency: Currency; detectedCurrency: boolean }> {
  const results: Array<{ amount: number; currency: Currency; detectedCurrency: boolean }> = [];
  const regex = new RegExp(CURRENCY_AMOUNT_REGEX.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const rawNum = (match[2] ?? match[3] ?? '').replace(/'/g, '');
    const rawCur = match[1] ?? match[4] ?? '';
    const amount = parseLocalizedNumber(rawNum);
    if (Number.isFinite(amount) && amount > 0 && amount < 10_000_000) {
      const cur = detectCurrencyInText(rawCur) ?? detectCurrencyInText(match[0]);
      results.push({
        amount,
        currency: cur ?? fallbackCurrency,
        detectedCurrency: Boolean(cur),
      });
    }
  }
  return results;
}

function extractTimestampIso(rawDate?: string): string | undefined {
  if (!rawDate) return undefined;
  const trimmed = rawDate.trim();
  // Only preserve a full timestamp when the input actually includes a time component (HH:MM)
  if (!/\d{1,2}:\d{2}/.test(trimmed)) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const y = parsed.getFullYear();
  if (y < 2000 || y > 2100) return undefined;
  return parsed.toISOString();
}

function extractEmailDateIso(rawDate?: string, text?: string): string | undefined {
  const tryParse = (candidate: string): string | undefined => {
    const trimmed = candidate.trim();
    if (!trimmed) return undefined;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const dmy = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]);
      const year = Number(dmy[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      if (y >= 2000 && y <= 2100) {
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    }
    return undefined;
  };

  if (rawDate) {
    const parsed = tryParse(rawDate);
    if (parsed) return parsed;
  }

  if (text) {
    const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch) return isoMatch[1];

    const labeledDate = text.match(/\b(?:date|data|datum|order\s+date|paid\s+on|charged\s+on)\s*[:-]\s*([A-Za-z0-9,./\-\s]{6,25})/i);
    if (labeledDate) {
      const parsed = tryParse(labeledDate[1].split('\n')[0]);
      if (parsed) return parsed;
    }
  }

  return undefined;
}

function extractMerchantFromEmail(from?: string, subject?: string, body?: string): string {
  // 1. Try display name in From header: `"Uber Receipts" <noreply@uber.com>` -> `Uber`
  if (from) {
    const displayPart = from.includes('<') ? from.split('<')[0] : (!from.includes('@') ? from : '');
    const cleanedDisplay = displayPart
      .replace(/["'<>]/g, '')
      .replace(GENERIC_SENDER_NOISE, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s\-–—:|.]+|[\s\-–—:|.]+$/g, '')
      .trim();
    if (cleanedDisplay.length >= 2) {
      return cleanedDisplay.slice(0, 50);
    }
  }

  // 2. Try subject patterns: "Your receipt from Figma", "Payment to Spotify", "Order confirmation - Amazon"
  if (subject) {
    const subjectPatterns: RegExp[] = [
      /\b(?:receipt|invoice|order|payment|purchase|bill|fattura|ricevuta|quittung|rechnung|reçu|facture)\s+(?:from|for|at|to|da|di|von|bei|de|chez)\s+(?:your\s+)?([A-Za-z0-9À-ÿ&'.\-\s]{2,45})/i,
      /\b(?:your|la\s+tua|ihre|votre)\s+([A-Za-z0-9À-ÿ&'.-]{2,30})\s+(?:receipt|invoice|order|fattura|ricevuta|rechnung|facture)\b/i,
      /^([A-Za-z0-9À-ÿ&'.-]{2,30})\s*[-–—:|]\s*(?:receipt|invoice|order|payment|confirmation|fattura|ricevuta|rechnung)/i,
    ];
    for (const pat of subjectPatterns) {
      const m = subject.match(pat);
      if (m && m[1]) {
        const cleaned = cleanMerchantCandidate(m[1])
          .replace(/\s+#\d+.*$/, '')
          .replace(/\s*\(.*?\)\s*$/, '')
          .trim();
        if (cleaned.length >= 2 && !/^\d+$/.test(cleaned)) {
          return cleaned.slice(0, 50);
        }
      }
    }
  }

  // 3. Try sender email domain: `noreply@stripe.com` -> `Stripe`
  if (from) {
    const emailMatch = from.match(/@([a-z0-9.-]+)/i);
    if (emailMatch) {
      const hostParts = emailMatch[1].toLowerCase().split('.').filter(Boolean);
      // Skip common subdomains like mail, email, em, notifications, mg
      const meaningful = hostParts.filter(p => !['mail', 'email', 'em', 'e', 'mg', 'notify', 'notifications', 'billing', 'receipts', 'noreply', 'com', 'org', 'net', 'io', 'co', 'ch', 'de', 'it', 'fr', 'uk', 'eu', 'app'].includes(p));
      const brand = meaningful[0];
      if (brand && brand.length >= 2 && !GENERIC_EMAIL_DOMAINS.has(brand)) {
        return brand.charAt(0).toUpperCase() + brand.slice(1);
      }
    }
  }

  // 4. Fallback to subject or notification extractor
  if (subject) {
    const cleanedSubject = cleanMerchantCandidate(
      subject
        .replace(GENERIC_SENDER_NOISE, ' ')
        .replace(STRIP_AMOUNT_REGEX, ' ')
        .replace(/\s{2,}/g, ' '),
    );
    if (cleanedSubject.length >= 2) {
      return cleanedSubject.slice(0, 50);
    }
  }

  return extractMerchantFromNotification(subject ?? '', body ?? '', 'Email');
}

export interface EmailReceiptInput {
  from?: string;
  subject?: string;
  body: string;
  date?: string;
  /** When true (e.g. automatic phone/email sync), requires a receipt/expense keyword and filters out promo decoys. */
  requireReceiptKeyword?: boolean;
}

/**
 * Parses an email receipt (from iOS Shortcuts, MacroDroid, bookmarklet, `#import=`, or `.eml` drop).
 * Anchors on "Total / Amount Paid" lines first so subtotals, taxes, and order IDs are not misread.
 */
export function parseEmailReceipt(
  input: EmailReceiptInput,
  options: { defaultCurrency: Currency; accounts: Account[] },
): ParsedNotificationResult | null {
  const { defaultCurrency, accounts } = options;

  // If raw body itself looks like a `.eml` or contains headers, parse those too
  const eml = parseEmlContent(input.body || '');
  const from = input.from?.trim() || eml.from;
  const subject = input.subject?.trim() || eml.subject;
  const body = eml.body || input.body || '';
  const combined = [from, subject, body].filter(Boolean).join('\n').trim();
  if (!combined) return null;

  const lower = combined.toLowerCase();

  if (input.requireReceiptKeyword) {
    const hasReceiptKeyword = RECEIPT_KEYWORDS.some(kw => lower.includes(kw));
    if (!hasReceiptKeyword) return null;

    const hasPromoDecoy = PROMO_DECOY_PATTERNS.some(pat => pat.test(combined));
    const hasStrongConfirmation = STRONG_CONFIRMATION_KEYWORDS.some(kw => lower.includes(kw));
    if (hasPromoDecoy && !hasStrongConfirmation) return null;
  }

  const { matchedAccount, accountHint } = matchAccountFromHints([from, subject, body], accounts);
  const fallbackCurrency = matchedAccount?.currency ?? defaultCurrency;

  // 1. Look for Total-anchored lines (prefer the LAST total line so Subtotal -> Tax -> Total picks Total)
  const lines = combined.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let chosen: { amount: number; currency: Currency; detectedCurrency: boolean } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (TOTAL_LINE_REGEX.test(line) && !SUBTOTAL_LINE_REGEX.test(line)) {
      const lineMatches = extractCurrencyAmountMatches(line, fallbackCurrency);
      if (lineMatches.length > 0) {
        chosen = lineMatches[lineMatches.length - 1];
      } else if (i + 1 < lines.length) {
        // Sometimes "Total" is on one line and "€14.50" is on the next line (common in HTML tables)
        const nextLineMatches = extractCurrencyAmountMatches(lines[i + 1], fallbackCurrency);
        if (nextLineMatches.length > 0) {
          chosen = nextLineMatches[0];
        }
      }
    }
  }

  // 2. Fallback: currency-tagged amount in subject first, then body
  if (!chosen && subject) {
    const subjectMatches = extractCurrencyAmountMatches(subject, fallbackCurrency);
    if (subjectMatches.length > 0) {
      chosen = subjectMatches[0];
    }
  }

  if (!chosen) {
    const allMatches = extractCurrencyAmountMatches(body, fallbackCurrency);
    if (allMatches.length > 0) {
      // Pick the largest currency-tagged amount as a sensible fallback when no explicit "Total" label exists
      chosen = allMatches.reduce((best, cur) => (cur.amount >= best.amount ? cur : best), allMatches[0]);
    }
  }

  // 3. Last resort for manual imports only: plain number on a Total line (or the line immediately after) without currency symbol
  if (!chosen && !input.requireReceiptKeyword) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (TOTAL_LINE_REGEX.test(line) && !SUBTOTAL_LINE_REGEX.test(line)) {
        const plain = line.match(/(\d+(?:[.,]\d{1,2}))/);
        if (plain) {
          const amount = parseLocalizedNumber(plain[1]);
          if (Number.isFinite(amount) && amount > 0) {
            chosen = { amount, currency: fallbackCurrency, detectedCurrency: false };
          }
        } else if (i + 1 < lines.length) {
          const nextPlain = lines[i + 1].match(/^\s*[-+]?\s*(\d+(?:[.,]\d{1,2}))\s*$/);
          if (nextPlain) {
            const amount = parseLocalizedNumber(nextPlain[1]);
            if (Number.isFinite(amount) && amount > 0) {
              chosen = { amount, currency: fallbackCurrency, detectedCurrency: false };
            }
          }
        }
      }
    }
  }

  if (!chosen || chosen.amount <= 0) return null;

  const merchant = extractMerchantFromEmail(from, subject, body);
  const parsedDate = extractEmailDateIso(input.date ?? eml.date, combined);
  const parsedTimestamp = extractTimestampIso(input.date ?? eml.date);

  return {
    amount: chosen.amount,
    currency: chosen.currency,
    description: merchant,
    type: detectTypeFromText(`${subject ?? ''} ${body.slice(0, 600)}`),
    date: parsedDate,
    timestamp: parsedTimestamp,
    matchedAccount,
    accountHint,
    format: 'email_text',
  };
}

function parseLocalizedNumber(raw: string): number {
  let s = raw.trim().replace(/\s+/g, '');
  if (!s) return NaN;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Single comma -> treat as decimal unless 3 digits follow and multiple commas exist
    const parts = s.split(',');
    if (parts.length > 2) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }

  const num = parseFloat(s);
  return Number.isFinite(num) ? num : NaN;
}

export function detectCurrencyInText(text: string): Currency | undefined {
  if (!text) return undefined;
  const upper = text.toUpperCase();

  // Prefer explicit 3-letter ISO currency codes with word boundaries
  for (const code of SUPPORTED_CURRENCIES) {
    const regex = new RegExp(`(^|[^A-Z])${code}([^A-Z]|$)`);
    if (regex.test(upper)) {
      return code;
    }
  }

  for (const [pattern, cur] of SYMBOL_TO_CURRENCY) {
    if (pattern.test(text)) {
      return cur;
    }
  }

  return undefined;
}

/**
 * Extracts the first transaction amount (ignoring trailing "balance is now ..." snippets).
 */
export function extractAmountAndCurrency(
  rawText: string,
  fallbackCurrency: Currency,
): { amount: number; currency: Currency; detectedCurrency: boolean } | null {
  if (!rawText) return null;

  // Strip trailing balance notices before extracting amount so we capture the payment, not remaining balance
  const primaryClause = rawText.split(/\b(?:balance\s+is|new\s+balance|available\s+balance|saldo|disponibile|guthaben|solde)\b/i)[0] ?? rawText;

  // Match currency+number or number+currency, or standalone decimal number
  const patterns: RegExp[] = [
    // Symbol/Code before number: "€ 14,50", "CHF 12.40", "$25.00"
    new RegExp(
      `(?:US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b)\\s*[-+]?\\s*(\\d{1,3}(?:[.,'\\s]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)`,
      'i',
    ),
    // Number before Symbol/Code: "14,50 €", "24.90 EUR", "12.40 CHF"
    new RegExp(
      `[-+]?\\s*(\\d{1,3}(?:[.,'\\s]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s*(?:US\\$|${SWISS_FRANC_TOKEN}|[€$£¥₹₩₺₪]|R\\$|zł|Kč|\\b(?:${SUPPORTED_CURRENCY_CODES_PATTERN})\\b)`,
      'i',
    ),
    // Plain number fallback
    /(\d+(?:[.,]\d{1,2})?)/,
  ];

  for (const pat of patterns) {
    const match = primaryClause.match(pat);
    if (match && match[1]) {
      const cleanedNum = match[1].replace(/'/g, '');
      const amount = parseLocalizedNumber(cleanedNum);
      if (Number.isFinite(amount) && amount > 0) {
        const cur = detectCurrencyInText(match[0]) ?? detectCurrencyInText(primaryClause);
        return {
          amount,
          currency: cur ?? fallbackCurrency,
          detectedCurrency: Boolean(cur),
        };
      }
    }
  }

  return null;
}

function detectTypeFromText(text: string, explicitType?: string): TransactionType {
  if (explicitType) {
    const t = explicitType.toLowerCase().trim();
    if (['revenue', 'rev', 'r', 'income', 'credit'].includes(t)) return 'revenue';
    if (['investment', 'inv', 'i'].includes(t)) return 'investment';
    if (['expense', 'exp', 'e', 'debit'].includes(t)) return 'expense';
  }
  const lower = text.toLowerCase();
  if (INVESTMENT_KEYWORDS.some(k => lower.includes(k))) return 'investment';
  if (INCOME_KEYWORDS.some(k => lower.includes(k))) return 'revenue';
  return 'expense';
}

function cleanMerchantCandidate(raw: string): string {
  return raw
    .replace(/\b(?:with|using|on|via|from)\s+(?:card|mastercard|visa|amex|google\s+wallet|apple\s+pay).*$/i, '')
    .replace(/\b(?:your\s+balance|balance\s+is|saldo).*$/i, '')
    .replace(/[•*]{2,}\s*\d{4}/g, '')
    .replace(/^[\s\-–—:|]+|[\s\-–—:|.]+$/g, '')
    .trim();
}

function extractMerchantFromNotification(title: string, body: string, app: string): string {
  const combined = `${title} ${body}`.trim();

  // Preposition patterns: "Paid €14.50 at Esselunga", "Hai speso 24,90 EUR presso Amazon", "Payment to Uber"
  const prepPatterns = [
    /\b(?:at|presso|bei|chez|en|to|from|da|merchant)\s+([A-Za-z0-9À-ÿ&'.,\-\s]{2,45})/i,
  ];
  for (const pat of prepPatterns) {
    const m = combined.match(pat);
    if (m && m[1]) {
      const cleaned = cleanMerchantCandidate(m[1]);
      if (cleaned && !/^\d+([.,]\d+)?$/.test(cleaned)) {
        return cleaned;
      }
    }
  }

  // If title is not purely an app name or generic payment verb, title itself is often the merchant (e.g. Google Wallet title = "Coop Pronto")
  const trimmedTitle = title.trim();
  const isGenericTitle =
    !trimmedTitle ||
    (app && trimmedTitle.toLowerCase() === app.trim().toLowerCase()) ||
    /^(?:paid|payment|purchase|transaction|spent|card|alert|notification|google\s+wallet|wallet)/i.test(trimmedTitle);

  if (!isGenericTitle) {
    const stripped = cleanMerchantCandidate(
      trimmedTitle.replace(STRIP_AMOUNT_REGEX, ' ').replace(/\s{2,}/g, ' '),
    );
    if (stripped.length >= 2) {
      return stripped;
    }
  }

  // Fallback: strip amounts and generic noise from body
  const bodyClean = cleanMerchantCandidate(
    body.replace(STRIP_AMOUNT_REGEX, ' ').replace(/\s{2,}/g, ' '),
  );
  if (bodyClean.length >= 2) {
    return bodyClean.slice(0, 60);
  }

  return app ? `${app} Transaction` : 'Mobile Notification';
}

function matchAccountFromHints(hints: Array<string | number | undefined>, accounts: Account[]): {
  matchedAccount?: Account;
  accountHint?: string;
} {
  for (const h of hints) {
    if (h === undefined || h === null) continue;
    const str = String(h).trim();
    if (!str) continue;
    const matched = identifyAccountForTransaction({ description: str }, accounts);
    if (matched) {
      return { matchedAccount: matched, accountHint: str };
    }
  }
  const firstNonEmpty = hints.find(h => h !== undefined && h !== null && String(h).trim() !== '');
  return {
    matchedAccount: undefined,
    accountHint: firstNonEmpty !== undefined ? String(firstNonEmpty).trim() : undefined,
  };
}

/**
 * Deterministically parses a Todoist task string from:
 * 1. iOS Apple Shortcuts JSON (`{ amount, merchant, card, date }`)
 * 2. Android MacroDroid / Tasker JSON (`{ source_os: "android", app, title, notification, date }`)
 * 3. Shorthand text (`exp 12.50 [EUR] coffee`)
 * 4. Raw bank / Google Wallet notification text
 */
export function parseTaskPayload(
  rawContent: string,
  options: { defaultCurrency: Currency; accounts: Account[] },
): ParsedNotificationResult | null {
  const text = rawContent.trim();
  if (!text) return null;

  const { defaultCurrency, accounts } = options;

  // Structured plain-text screen capture saved by MacroDroid (`source: screen\nsource_os: android\ndate: ...\nbody: ...`)
  if (/^source:\s*screen\b/i.test(text)) {
    const dateMatch = text.match(/^date:\s*(.+)$/im);
    const bodyMatch = text.match(/^body:\s*([\s\S]+)$/im);
    const rawScreenBody = cleanMacroDroidField(bodyMatch?.[1] ?? text);
    if (rawScreenBody) {
      const inner = parseTaskPayload(rawScreenBody, { defaultCurrency, accounts });
      if (inner) {
        const rawDate = dateMatch?.[1]?.trim();
        return {
          ...inner,
          date: rawDate ? (extractEmailDateIso(rawDate) ?? inner.date) : inner.date,
          timestamp: rawDate ? (extractTimestampIso(rawDate) ?? inner.timestamp) : inner.timestamp,
        };
      }
    }
  }

  // Normalize curly quotes from iOS Shortcuts / mobile keyboards
  const normalizedQuotes = text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
  const jsonMatch = normalizedQuotes.match(/\{[\s\S]*\}/);

  if (jsonMatch) {
    try {
      let parsed: RawPayloadJson;
      try {
        parsed = JSON.parse(jsonMatch[0]) as RawPayloadJson;
      } catch {
        // MacroDroid notifications can contain literal newlines inside JSON string values; flatten & retry
        parsed = JSON.parse(jsonMatch[0].replace(/\r?\n/g, ' ')) as RawPayloadJson;
      }
      const isEmail =
        parsed.source?.toLowerCase() === 'email' ||
        ((parsed.from !== undefined || parsed.sender !== undefined || parsed.subject !== undefined) &&
          parsed.amount === undefined);

      if (isEmail) {
        const emailBody = combineNotificationBody(
          parsed.body ?? parsed.notification ?? parsed.text,
          parsed.big_text,
        );
        const emailResult = parseEmailReceipt(
          {
            from: parsed.from ?? parsed.sender,
            subject: cleanMacroDroidField(parsed.subject ?? parsed.title) || undefined,
            body: emailBody,
            date: parsed.date,
            requireReceiptKeyword: true,
          },
          { defaultCurrency, accounts },
        );
        if (!emailResult) return null;
        return { ...emailResult, format: 'email_json' };
      }

      // Siri voice or Quick Capture JSON wrapper (`{ source: "siri"|"phone", text: "12.50 coffee", card?, date? }`)
      if (
        (parsed.source?.toLowerCase() === 'siri' || parsed.source?.toLowerCase() === 'phone') &&
        typeof parsed.text === 'string' &&
        parsed.text.trim() &&
        parsed.amount === undefined
      ) {
        const inner = parseTaskPayload(parsed.text, { defaultCurrency, accounts });
        if (!inner) return null;
        const { matchedAccount: cardAcc, accountHint: cardHint } = matchAccountFromHints(
          [parsed.card, inner.accountHint],
          accounts,
        );
        return {
          ...inner,
          date: parsed.date ? (extractEmailDateIso(parsed.date) ?? parsed.date) : inner.date,
          timestamp: extractTimestampIso(parsed.date) ?? inner.timestamp,
          matchedAccount: cardAcc ?? inner.matchedAccount,
          accountHint: cardHint ?? inner.accountHint,
        };
      }

      const isAndroid =
        parsed.source_os?.toLowerCase() === 'android' ||
        parsed.notification !== undefined ||
        parsed.big_text !== undefined ||
        parsed.title !== undefined ||
        parsed.text !== undefined ||
        parsed.body !== undefined ||
        parsed.app !== undefined;

      const cleanedTitle = cleanMacroDroidField(parsed.title);
      const cleanedNotifBody = combineNotificationBody(
        parsed.notification ?? parsed.text ?? parsed.body,
        parsed.big_text,
      );
      const cleanedApp = cleanMacroDroidField(parsed.app);

      // Match account first so we can inherit its currency if amount omits currency
      const { matchedAccount, accountHint } = matchAccountFromHints(
        [parsed.card, cleanedApp, cleanedTitle, cleanedNotifBody],
        accounts,
      );
      const fallbackCurrency = matchedAccount?.currency ?? defaultCurrency;

      if (isAndroid && parsed.amount === undefined) {
        const combined = [cleanedTitle, cleanedNotifBody].filter(Boolean).join(' — ');

        const extracted = extractAmountAndCurrency(combined, fallbackCurrency);
        if (!extracted) return null;

        const explicitCur = parsed.currency && SUPPORTED_CURRENCIES.includes(parsed.currency.toUpperCase() as Currency)
          ? (parsed.currency.toUpperCase() as Currency)
          : undefined;

        return {
          amount: extracted.amount,
          currency: explicitCur ?? extracted.currency,
          description: parsed.merchant?.trim() || extractMerchantFromNotification(cleanedTitle, cleanedNotifBody, cleanedApp),
          type: detectTypeFromText(combined, parsed.type),
          date: parsed.date,
          timestamp: extractTimestampIso(parsed.date),
          matchedAccount,
          accountHint,
          format: 'android_json',
        };
      }

      // iOS Shortcut JSON (or Android JSON that already supplied `amount`)
      const amountRaw = parsed.amount !== undefined ? String(parsed.amount) : '';
      const extracted = extractAmountAndCurrency(amountRaw, fallbackCurrency);
      if (!extracted || extracted.amount <= 0) return null;

      const explicitCur = parsed.currency && SUPPORTED_CURRENCIES.includes(parsed.currency.toUpperCase() as Currency)
        ? (parsed.currency.toUpperCase() as Currency)
        : undefined;

      const combinedForType = `${parsed.merchant ?? ''} ${parsed.title ?? ''} ${parsed.notification ?? ''}`;

      return {
        amount: extracted.amount,
        currency: explicitCur ?? (extracted.detectedCurrency ? extracted.currency : fallbackCurrency),
        description:
          parsed.merchant?.trim() ||
          (isAndroid
            ? extractMerchantFromNotification(String(parsed.title ?? ''), String(parsed.notification ?? parsed.text ?? ''), String(parsed.app ?? ''))
            : 'Unknown Merchant'),
        type: detectTypeFromText(combinedForType, parsed.type),
        date: parsed.date,
        timestamp: extractTimestampIso(parsed.date),
        matchedAccount,
        accountHint,
        format: isAndroid ? 'android_json' : 'ios_json',
      };
    } catch {
      // Fall through to text parsers if braces were not valid JSON
    }
  }

  // Shorthand format: "<type> <amount> [CURRENCY] [description]"
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const typeToken = parts[0].toLowerCase();
    let shorthandType: TransactionType | null = null;
    if (['expense', 'exp', 'e'].includes(typeToken)) shorthandType = 'expense';
    else if (['revenue', 'rev', 'r'].includes(typeToken)) shorthandType = 'revenue';
    else if (['investment', 'inv', 'i'].includes(typeToken)) shorthandType = 'investment';

    if (shorthandType) {
      const amtExtracted = extractAmountAndCurrency(parts[1], defaultCurrency);
      if (amtExtracted && amtExtracted.amount > 0) {
        let descStartIdx = 2;
        let currency = amtExtracted.currency;
        if (!amtExtracted.detectedCurrency && parts[2]) {
          const maybeCur = parts[2].toUpperCase() as Currency;
          if (SUPPORTED_CURRENCIES.includes(maybeCur)) {
            currency = maybeCur;
            descStartIdx = 3;
          }
        }
        const description = parts.slice(descStartIdx).join(' ') || 'via Todoist Inbox';
        const { matchedAccount, accountHint } = matchAccountFromHints([description], accounts);
        return {
          amount: amtExtracted.amount,
          currency: amtExtracted.detectedCurrency || descStartIdx === 3 ? currency : (matchedAccount?.currency ?? defaultCurrency),
          description,
          type: shorthandType,
          matchedAccount,
          accountHint,
          format: 'shorthand',
        };
      }
    }
  }

  // Multi-line email / `.eml` receipt detection before single-line notification fallback
  const looksLikeEmail =
    /^(?:from|subject|date):/im.test(text) ||
    (text.includes('\n') && text.length > 80);
  if (looksLikeEmail) {
    const emailParsed = parseEmailReceipt(
      { body: text, requireReceiptKeyword: false },
      { defaultCurrency, accounts },
    );
    if (emailParsed) return emailParsed;
  }

  // Raw mobile notification text fallback (e.g. "Paid €14.50 at Esselunga with Revolut")
  const { matchedAccount, accountHint } = matchAccountFromHints([text], accounts);
  const fallbackCurrency = matchedAccount?.currency ?? defaultCurrency;
  const extracted = extractAmountAndCurrency(text, fallbackCurrency);
  if (!extracted || extracted.amount <= 0) return null;

  return {
    amount: extracted.amount,
    currency: extracted.currency,
    description: extractMerchantFromNotification('', text, ''),
    type: detectTypeFromText(text),
    matchedAccount,
    accountHint,
    format: 'raw_text',
  };
}

/**
 * Optional Gemini AI fallback when deterministic notification parsing cannot extract an amount.
 */
export async function parseTaskWithAIFallback(
  rawContent: string,
  options: { defaultCurrency: Currency; accounts: Account[]; aiToken?: string; aiModel?: string },
): Promise<ParsedNotificationResult | null> {
  const token = getEffectiveAiToken(options.aiToken);
  if (!token) return null;

  const model = getEffectiveAiModel(options.aiModel);
  const accountNames = options.accounts.map(a => `${a.name} (${a.currency})`).join(', ') || 'None';

  const prompt = `Extract transaction details from this mobile payment notification or note:
"${rawContent}"

User accounts: ${accountNames}
Default currency if unspecified: ${options.defaultCurrency}

Return ONLY valid JSON (no markdown) with fields:
{
  "amount": number,
  "currency": "3-letter ISO code",
  "merchant": "short merchant or description",
  "type": "expense" | "revenue" | "investment",
  "accountName": "matching account name from list or empty string"
}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': token,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 160 },
        }),
      },
    );

    if (!response.ok) return null;
    const data = await response.json();
    const rawOut = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    const jsonBlock = rawOut.match(/\{[\s\S]*\}/);
    if (!jsonBlock) return null;

    const extracted = JSON.parse(jsonBlock[0]) as {
      amount?: number;
      currency?: string;
      merchant?: string;
      type?: string;
      accountName?: string;
    };

    const amount = Number(extracted.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;

    const { matchedAccount, accountHint } = matchAccountFromHints(
      [extracted.accountName, rawContent],
      options.accounts,
    );

    const rawCur = extracted.currency?.toUpperCase() as Currency | undefined;
    const currency = rawCur && SUPPORTED_CURRENCIES.includes(rawCur)
      ? rawCur
      : (matchedAccount?.currency ?? options.defaultCurrency);

    return {
      amount,
      currency,
      description: extracted.merchant?.trim() || 'Mobile Notification',
      type: detectTypeFromText(rawContent, extracted.type),
      matchedAccount,
      accountHint,
      format: 'ai_extracted',
    };
  } catch {
    return null;
  }
}
