import { convertCurrency } from './currency-service';
import {
  getCycleWindowDays,
  getRulePatterns,
  getUnfulfilledRecurringOccurrences,
  normalizeDescription,
  parseLocalDate,
} from './recurring-matcher';
import type { Currency, RecurringTransaction, Transaction, TransactionType } from './types';

export const DEFAULT_FUTURE_WINDOW_DAYS = 14;
export const OVERDUE_UNPAID_DAYS = 7;
export const EXACT_PRICE_REL_TOLERANCE = 0.01; // 1%
export const EXACT_PRICE_ABS_TOLERANCE = 0.05; // 0.05 units
export const NAME_MATCH_PRICE_TOLERANCE = 0.20; // ±20%
export const CATEGORY_MATCH_PRICE_TOLERANCE = 0.25; // ±25%
export const CATEGORY_MATCH_PRICE_ABS_TOLERANCE = 10; // ±10 units floor for small amounts

const DAY_MS = 86_400_000;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'payment', 'purchase', 'card',
  'pos', 'pay', 'twint', 'visa', 'mastercard', 'debit', 'credit',
  'del', 'della', 'dello', 'degli', 'delle', 'con', 'per', 'nel', 'nella',
  'der', 'die', 'das', 'und', 'mit', 'von', 'fur', 'für',
  'les', 'des', 'une', 'pour', 'avec', 'chez',
]);

export type FutureMatchReason = 'exact-price' | 'close-price' | 'name' | 'category';
export type FutureMatchKind = 'planned';

export interface FutureMatchCandidate {
  transaction: Transaction;
  matchKind: FutureMatchKind;
  score: number;
  dayDiff: number;
  relAmountDiff: number;
  absAmountDiff: number;
  reasons: FutureMatchReason[];
}

export interface RecurringOccurrenceMatchCandidate {
  recurring: RecurringTransaction;
  occurrenceDate: string; // YYYY-MM-DD
  score: number;
  dayDiff: number;
  relAmountDiff: number;
  absAmountDiff: number;
  reasons: FutureMatchReason[];
}

export interface FutureMatchInput {
  id?: string;
  description: string;
  originalDescription?: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  date: string;
  category?: string;
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP_WORDS.has(w));
}

function evaluateNameSimilarity(
  incomingDesc: string,
  incomingOriginalDesc: string | undefined,
  candidateDesc: string,
): 'exact' | 'substring' | 'word' | 'none' {
  const candNorm = normalizeDescription(candidateDesc);
  if (!candNorm) return 'none';

  const incomingNorms = [incomingDesc, incomingOriginalDesc]
    .filter((s): s is string => Boolean(s && s.trim()))
    .map(normalizeDescription);

  if (incomingNorms.length === 0) return 'none';

  for (const inc of incomingNorms) {
    if (inc === candNorm) return 'exact';
  }

  for (const inc of incomingNorms) {
    if (
      (candNorm.length >= 3 && inc.includes(candNorm)) ||
      (inc.length >= 3 && candNorm.includes(inc))
    ) {
      return 'substring';
    }
  }

  const candWords = new Set(tokenizeWords(candidateDesc));
  if (candWords.size > 0) {
    for (const raw of [incomingDesc, incomingOriginalDesc]) {
      if (!raw) continue;
      for (const word of tokenizeWords(raw)) {
        if (candWords.has(word)) return 'word';
      }
    }
  }

  return 'none';
}

function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Evaluates a single candidate transaction against an incoming transaction.
 * Only matches unpaid transactions (future planned or recently-passed unpaid)
 * within ±windowDays (default ±14 days). Already-paid transactions are skipped
 * immediately so no work is wasted on them.
 */
export function evaluateFutureMatch(
  incoming: FutureMatchInput,
  candidate: Transaction,
  options?: { windowDays?: number },
): FutureMatchCandidate | null {
  if (candidate.ignored || candidate.paid) return null;
  if (incoming.id && candidate.id === incoming.id) return null;
  if (candidate.type !== incoming.type) return null;

  const incDate = parseLocalDate(incoming.date);
  const candDate = parseLocalDate(candidate.date);
  if (Number.isNaN(incDate.getTime()) || Number.isNaN(candDate.getTime())) return null;

  const maxWindowDays = options?.windowDays ?? DEFAULT_FUTURE_WINDOW_DAYS;
  const dayDiff = Math.abs(incDate.getTime() - candDate.getTime()) / DAY_MS;
  if (dayDiff > maxWindowDays) return null;

  const convertedIncomingAmount = incoming.currency === candidate.currency
    ? incoming.amount
    : convertCurrency(incoming.amount, incoming.currency, candidate.currency);

  const absAmountDiff = Math.abs(convertedIncomingAmount - candidate.amount);
  const relAmountDiff = candidate.amount > 0
    ? absAmountDiff / candidate.amount
    : (convertedIncomingAmount === 0 ? 0 : Infinity);

  const isExactPrice =
    candidate.amount > 0 &&
    (absAmountDiff <= EXACT_PRICE_ABS_TOLERANCE || relAmountDiff <= EXACT_PRICE_REL_TOLERANCE);
  const isClosePriceCategory =
    candidate.amount > 0 &&
    (relAmountDiff <= CATEGORY_MATCH_PRICE_TOLERANCE ||
      (convertedIncomingAmount > 0 && absAmountDiff <= CATEGORY_MATCH_PRICE_ABS_TOLERANCE));
  const isClosePrice20 = candidate.amount > 0 && relAmountDiff <= NAME_MATCH_PRICE_TOLERANCE;

  const candidatePatterns = [candidate.description, ...(candidate.matchAliases ?? [])]
    .filter((s): s is string => Boolean(s && s.trim()));

  let nameMatch: 'exact' | 'substring' | 'word' | 'none' = 'none';
  for (const pattern of candidatePatterns) {
    const m = evaluateNameSimilarity(
      incoming.description,
      incoming.originalDescription,
      pattern,
    );
    if (m === 'exact') {
      nameMatch = 'exact';
      break;
    }
    if (m === 'substring') nameMatch = 'substring';
    else if (m === 'word' && nameMatch === 'none') nameMatch = 'word';
  }

  const sameCategory = Boolean(
    incoming.category?.trim() &&
    candidate.category?.trim() &&
    normalizeDescription(incoming.category) === normalizeDescription(candidate.category),
  );

  // Flexible match rules:
  // 1. Exact/near-exact price (even if name & category differ)
  // 2. Name similarity + price within ±20% (or any price when variableAmount is true)
  // 3. Same category + price within ±25% (or ±10 units for small amounts)
  const matched =
    isExactPrice ||
    (nameMatch !== 'none' && (candidate.variableAmount || isClosePrice20)) ||
    (sameCategory && isClosePriceCategory);

  if (!matched) return null;

  const reasons: FutureMatchReason[] = [];
  let score = 0;

  if (isExactPrice) {
    reasons.push('exact-price');
    score += 50;
  } else if (isClosePrice20 || (sameCategory && isClosePriceCategory)) {
    reasons.push('close-price');
    const maxTol = Math.max(NAME_MATCH_PRICE_TOLERANCE, CATEGORY_MATCH_PRICE_TOLERANCE);
    score += Math.round(25 * Math.max(0, 1 - relAmountDiff / maxTol));
  }

  if (nameMatch === 'exact') {
    reasons.push('name');
    score += 40;
  } else if (nameMatch === 'substring') {
    reasons.push('name');
    score += 28;
  } else if (nameMatch === 'word') {
    reasons.push('name');
    score += 18;
  }

  if (sameCategory) {
    reasons.push('category');
    score += 20;
  }

  // Closer dates rank higher (up to +10 points)
  score += Math.round(10 * Math.max(0, 1 - dayDiff / (maxWindowDays + 1)));

  return {
    transaction: candidate,
    matchKind: 'planned',
    score,
    dayDiff,
    relAmountDiff,
    absAmountDiff,
    reasons,
  };
}

/**
 * Returns all matching unpaid (future or recently-passed) transactions within
 * ±windowDays (default ±14d), ranked by match score descending, then closest
 * date, then smallest price diff.
 */
export function findMatchingFutureTransactions(
  incoming: FutureMatchInput,
  allTransactions: Transaction[],
  options?: { windowDays?: number },
): FutureMatchCandidate[] {
  const matches: FutureMatchCandidate[] = [];
  for (const candidate of allTransactions) {
    if (candidate.paid || candidate.ignored) continue;
    const evaluated = evaluateFutureMatch(incoming, candidate, options);
    if (evaluated) {
      matches.push(evaluated);
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff;
    return a.relAmountDiff - b.relAmountDiff;
  });

  return matches;
}

/**
 * Returns the single best matching unpaid transaction, or null if none match.
 */
export function findBestFutureMatch(
  incoming: FutureMatchInput,
  allTransactions: Transaction[],
  options?: { windowDays?: number },
): FutureMatchCandidate | null {
  const matches = findMatchingFutureTransactions(incoming, allTransactions, options);
  return matches.length > 0 ? matches[0] : null;
}

/**
 * Evaluates a single RecurringTransaction rule against an incoming transaction
 * to detect an unfulfilled occurrence due soon or recently passed (within the
 * rule's frequency-aware cycle window) when alias auto-matching missed it.
 */
export function evaluateRecurringOccurrenceMatch(
  incoming: FutureMatchInput,
  rule: RecurringTransaction,
  allTransactions: Transaction[],
  options?: { windowDays?: number },
): RecurringOccurrenceMatchCandidate | null {
  if (rule.ignored) return null;
  if (rule.type !== incoming.type) return null;

  const incDate = parseLocalDate(incoming.date);
  if (Number.isNaN(incDate.getTime())) return null;

  // Fast price/name/category pre-filter before generating recurring occurrences
  const convertedIncomingAmount = incoming.currency === rule.currency
    ? incoming.amount
    : convertCurrency(incoming.amount, incoming.currency, rule.currency);

  const absAmountDiff = Math.abs(convertedIncomingAmount - rule.amount);
  const relAmountDiff = rule.amount > 0
    ? absAmountDiff / rule.amount
    : (convertedIncomingAmount === 0 ? 0 : Infinity);

  const isExactPrice =
    rule.amount > 0 &&
    (absAmountDiff <= EXACT_PRICE_ABS_TOLERANCE || relAmountDiff <= EXACT_PRICE_REL_TOLERANCE);
  const isClosePriceCategory =
    rule.amount > 0 &&
    (relAmountDiff <= CATEGORY_MATCH_PRICE_TOLERANCE ||
      (convertedIncomingAmount > 0 && absAmountDiff <= CATEGORY_MATCH_PRICE_ABS_TOLERANCE));
  const isClosePrice20 = rule.amount > 0 && relAmountDiff <= NAME_MATCH_PRICE_TOLERANCE;

  const patterns = getRulePatterns(rule);
  let nameMatch: 'exact' | 'substring' | 'word' | 'none' = 'none';
  const rank = { none: 0, word: 1, substring: 2, exact: 3 };
  for (const pattern of patterns) {
    const sim = evaluateNameSimilarity(incoming.description, incoming.originalDescription, pattern);
    if (rank[sim] > rank[nameMatch]) {
      nameMatch = sim;
      if (nameMatch === 'exact') break;
    }
  }

  const sameCategory = Boolean(
    incoming.category?.trim() &&
    rule.category?.trim() &&
    normalizeDescription(incoming.category) === normalizeDescription(rule.category),
  );

  const matched =
    isExactPrice ||
    (nameMatch !== 'none' && (isClosePrice20 || Boolean(rule.variableAmount))) ||
    (sameCategory && isClosePriceCategory);

  if (!matched) return null;

  // Check for an unfulfilled occurrence within the rule's cycle window around incoming.date
  const maxWindowDays = options?.windowDays ?? getCycleWindowDays(rule.frequency);
  const rangeStart = new Date(incDate.getTime() - maxWindowDays * DAY_MS);
  const rangeEnd = new Date(incDate.getTime() + maxWindowDays * DAY_MS);

  const unfulfilled = getUnfulfilledRecurringOccurrences(
    rule,
    allTransactions,
    rangeStart,
    rangeEnd,
  );
  if (unfulfilled.length === 0) return null;

  // Pick the closest unfulfilled occurrence
  let closestOcc = unfulfilled[0];
  let bestDayDiff = Math.abs(incDate.getTime() - closestOcc.getTime()) / DAY_MS;
  for (let i = 1; i < unfulfilled.length; i++) {
    const diff = Math.abs(incDate.getTime() - unfulfilled[i].getTime()) / DAY_MS;
    if (diff < bestDayDiff) {
      bestDayDiff = diff;
      closestOcc = unfulfilled[i];
    }
  }

  const reasons: FutureMatchReason[] = [];
  let score = 0;

  if (isExactPrice) {
    reasons.push('exact-price');
    score += 50;
  } else if (isClosePrice20 || (sameCategory && isClosePriceCategory)) {
    reasons.push('close-price');
    const maxTol = Math.max(NAME_MATCH_PRICE_TOLERANCE, CATEGORY_MATCH_PRICE_TOLERANCE);
    score += Math.round(25 * Math.max(0, 1 - relAmountDiff / maxTol));
  }

  if (nameMatch === 'exact') {
    reasons.push('name');
    score += 40;
  } else if (nameMatch === 'substring') {
    reasons.push('name');
    score += 28;
  } else if (nameMatch === 'word') {
    reasons.push('name');
    score += 18;
  }

  if (sameCategory) {
    reasons.push('category');
    score += 20;
  }

  score += Math.round(10 * Math.max(0, 1 - bestDayDiff / (maxWindowDays + 1)));

  return {
    recurring: rule,
    occurrenceDate: formatIsoDateLocal(closestOcc),
    score,
    dayDiff: bestDayDiff,
    relAmountDiff,
    absAmountDiff,
    reasons,
  };
}

/**
 * Returns all matching unfulfilled recurring occurrences around incoming.date,
 * ranked by match score descending, then closest date, then smallest price diff.
 */
export function findMatchingRecurringOccurrences(
  incoming: FutureMatchInput,
  recurringTransactions: RecurringTransaction[],
  allTransactions: Transaction[],
  options?: { windowDays?: number },
): RecurringOccurrenceMatchCandidate[] {
  if (recurringTransactions.length === 0) return [];
  const matches: RecurringOccurrenceMatchCandidate[] = [];
  for (const rule of recurringTransactions) {
    if (rule.isEstimate) continue;
    const evaluated = evaluateRecurringOccurrenceMatch(incoming, rule, allTransactions, options);
    if (evaluated) {
      matches.push(evaluated);
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff;
    return a.relAmountDiff - b.relAmountDiff;
  });

  return matches;
}

/**
 * Returns the single best matching unfulfilled recurring occurrence, or null if none match.
 */
export function findBestRecurringOccurrenceMatch(
  incoming: FutureMatchInput,
  recurringTransactions: RecurringTransaction[],
  allTransactions: Transaction[],
  options?: { windowDays?: number },
): RecurringOccurrenceMatchCandidate | null {
  const matches = findMatchingRecurringOccurrences(
    incoming,
    recurringTransactions,
    allTransactions,
    options,
  );
  return matches.length > 0 ? matches[0] : null;
}

/**
 * Combines an incoming actual transaction with a matched planned future transaction:
 * - Keeps incoming transaction's id, actual date, type, source, and account (falling back to future's account if missing)
 * - Keeps incoming amount/currency by default, or uses the future transaction's amount/currency when `useFutureAmount` is true
 * - Inherits category, projectId, and estimateBudgetId from the future transaction (falling back to incoming)
 * - Optionally uses the future transaction's planned name (preserving the incoming name in originalDescription)
 * - Marks paid: true and needsReview: false
 */
export function buildMergedTransaction(
  incoming: Transaction,
  futureTx: Transaction,
  options?: { useFutureName?: boolean; useFutureAmount?: boolean },
): Transaction {
  const useFutureName = Boolean(options?.useFutureName);
  const useFutureAmount = Boolean(options?.useFutureAmount);
  const renamed =
    useFutureName &&
    Boolean(futureTx.description.trim()) &&
    normalizeDescription(futureTx.description) !== normalizeDescription(incoming.description);

  return {
    ...incoming,
    description: renamed ? futureTx.description : incoming.description,
    originalDescription: renamed
      ? (incoming.originalDescription || incoming.description)
      : incoming.originalDescription,
    amount: useFutureAmount ? futureTx.amount : incoming.amount,
    currency: useFutureAmount ? futureTx.currency : incoming.currency,
    category: futureTx.category || incoming.category,
    projectId: futureTx.projectId || incoming.projectId,
    estimateBudgetId: futureTx.estimateBudgetId || incoming.estimateBudgetId,
    accountId: incoming.accountId || futureTx.accountId,
    paid: true,
    needsReview: false,
  };
}

/**
 * Formats a compact human-readable label for a match reason.
 */
export function formatFutureMatchReason(reason: FutureMatchReason): string {
  switch (reason) {
    case 'exact-price':
      return 'Exact price';
    case 'close-price':
      return 'Similar price';
    case 'name':
      return 'Name';
    case 'category':
      return 'Category';
  }
}

/**
 * Returns true if a transaction is an unpaid, non-ignored planned transaction
 * whose date is at least `thresholdDays` (default 7) in the past relative to `referenceDate`.
 */
export function isOverdueUnpaidTransaction(
  tx: Pick<Transaction, 'paid' | 'ignored' | 'date'>,
  referenceDate: Date = new Date(),
  thresholdDays: number = OVERDUE_UNPAID_DAYS,
): boolean {
  if (tx.paid || tx.ignored) return false;
  const txDate = parseLocalDate(tx.date);
  if (Number.isNaN(txDate.getTime())) return false;
  const refDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const elapsedDays = (refDay.getTime() - txDate.getTime()) / DAY_MS;
  return elapsedDays >= thresholdDays;
}

/**
 * Returns IDs of overdue unpaid planned transactions that are not yet flagged `needsReview`.
 */
export function findOverdueUnpaidTransactionIds(
  transactions: Transaction[],
  referenceDate: Date = new Date(),
  thresholdDays: number = OVERDUE_UNPAID_DAYS,
): string[] {
  return transactions
    .filter(tx => !tx.needsReview && isOverdueUnpaidTransaction(tx, referenceDate, thresholdDays))
    .map(tx => tx.id);
}
