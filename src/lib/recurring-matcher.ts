import { convertCurrency } from './currency-service';
import type {
  Currency,
  Project,
  RecurrenceFrequency,
  RecurringTransaction,
  Transaction,
  TransactionType,
} from './types';

export const DEFAULT_AMOUNT_TOLERANCE = 0.10; // ±10%

const DAY_MS = 86_400_000;

export function getCycleWindowDays(frequency: RecurrenceFrequency): number {
  switch (frequency) {
    case 'daily':
      return 1;
    case 'weekly':
      return 3;
    case 'fortnightly':
      return 5;
    case 'monthly':
      return 7;
    case 'yearly':
      return 14;
    default:
      return 7;
  }
}

/**
 * Converts a recurring estimate's amount & frequency into a daily reference rate.
 * Uses 30 days/month so e.g. 300/monthly = 10/day.
 */
export function getEstimateDailyRate(amount: number, frequency: RecurrenceFrequency): number {
  switch (frequency) {
    case 'daily':
      return amount;
    case 'weekly':
      return amount / 7;
    case 'fortnightly':
      return amount / 14;
    case 'monthly':
      return amount / 30;
    case 'yearly':
      return amount / 365;
    default:
      return amount / 30;
  }
}

/**
 * Returns the 30-day (monthly) reference equivalent for an estimate.
 */
export function getEstimateMonthlyEquivalent(amount: number, frequency: RecurrenceFrequency): number {
  if (frequency === 'monthly') return amount;
  return getEstimateDailyRate(amount, frequency) * 30;
}

/**
 * Returns the number of calendar days between `referenceNow` (default today) and
 * `targetDateValue` (or `referenceNow + monthsAhead`). Never negative.
 */
export function getProjectionDays(
  targetDateValue?: string | null,
  monthsAhead: number = 6,
  referenceNow?: Date,
): number {
  const now = referenceNow
    ? new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate())
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      })();

  const futureDate = targetDateValue
    ? parseLocalDate(targetDateValue)
    : new Date(now.getFullYear(), now.getMonth() + monthsAhead, now.getDate());

  if (Number.isNaN(futureDate.getTime()) || futureDate <= now) return 0;
  return Math.round((futureDate.getTime() - now.getTime()) / DAY_MS);
}

/**
 * Converts a local Date (year/month/day) to a DST-safe UTC epoch day integer.
 */
function dateToEpochDay(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/**
 * Parses an ISO date string (YYYY-MM-DD...) to a DST-safe UTC epoch day integer, or null.
 */
function isoToEpochDay(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

/**
 * Builds sorted, merged inclusive [startEpochDay, endEpochDay] intervals for all
 * active (non-archived, non-ignored) projects that have at least a start or end date.
 * - Both startDate & endDate: [min, max]
 * - Only startDate: [start, +Infinity] (ongoing from startDate onward)
 * - Only endDate: [-Infinity, end]
 */
export function getActiveProjectDayIntervals(projects: Project[]): Array<[number, number]> {
  const raw: Array<[number, number]> = [];
  for (const p of projects) {
    if (p.archived || p.ignored) continue;
    const start = isoToEpochDay(p.startDate);
    const end = isoToEpochDay(p.endDate);
    if (start === null && end === null) continue;
    if (start !== null && end !== null) {
      raw.push(start <= end ? [start, end] : [end, start]);
    } else if (start !== null) {
      raw.push([start, Number.POSITIVE_INFINITY]);
    } else {
      raw.push([Number.NEGATIVE_INFINITY, end!]);
    }
  }
  if (raw.length <= 1) return raw;

  raw.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = raw[i];
    if (curr[0] <= prev[1] + 1) {
      if (curr[1] > prev[1]) prev[1] = curr[1];
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

/**
 * Counts how many calendar days in the inclusive range [startDate, endDate]
 * are covered by the merged project intervals.
 */
export function countProjectDaysInRange(
  startDate: Date,
  endDate: Date,
  intervals: Array<[number, number]>,
): number {
  if (intervals.length === 0) return 0;
  const rangeStart = dateToEpochDay(startDate);
  const rangeEnd = dateToEpochDay(endDate);
  if (rangeEnd < rangeStart) return 0;

  let covered = 0;
  for (const [s, e] of intervals) {
    if (e < rangeStart) continue;
    if (s > rangeEnd) break;
    const lo = Math.max(s, rangeStart);
    const hi = Math.min(e, rangeEnd);
    if (lo <= hi) {
      covered += hi - lo + 1;
    }
  }
  return covered;
}

/**
 * Counts how many days within the future projection window (tomorrow .. futureDate inclusive)
 * overlap with active, non-ignored projects that have dates logged.
 */
export function getProjectionProjectDays(
  projects: Project[],
  targetDateValue?: string | null,
  monthsAhead: number = 6,
  referenceNow?: Date,
): number {
  const now = referenceNow
    ? new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate())
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      })();

  const futureDate = targetDateValue
    ? parseLocalDate(targetDateValue)
    : new Date(now.getFullYear(), now.getMonth() + monthsAhead, now.getDate());

  if (Number.isNaN(futureDate.getTime()) || futureDate <= now) return 0;

  const intervals = getActiveProjectDayIntervals(projects);
  if (intervals.length === 0) return 0;

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return countProjectDaysInRange(tomorrow, futureDate, intervals);
}

/**
 * Computes merged epoch-day intervals for active dated projects that explicitly
 * skip the given recurring estimate ID.
 */
export function getSkippedProjectDayIntervalsForEstimate(
  projects: Project[],
  estimateId: string,
): Array<[number, number]> {
  const matching = projects.filter(
    (p) => !p.archived && !p.ignored && Boolean(p.skippedEstimateIds?.includes(estimateId)),
  );
  if (matching.length === 0) return [];
  return getActiveProjectDayIntervals(matching);
}

/**
 * Counts how many days in the future projection window should be skipped for a
 * given recurring estimate based on projects that list it in `skippedEstimateIds`
 * (or all active dated projects when legacy `ignoreDuringProjectDays` is true).
 */
export function getSkippedProjectionDaysForEstimate(
  estimate: Pick<RecurringTransaction, 'id' | 'ignoreDuringProjectDays'>,
  projects: Project[],
  targetDateValue?: string | null,
  monthsAhead: number = 6,
  referenceNow?: Date,
): number {
  const now = referenceNow
    ? new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate())
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      })();

  const futureDate = targetDateValue
    ? parseLocalDate(targetDateValue)
    : new Date(now.getFullYear(), now.getMonth() + monthsAhead, now.getDate());

  if (Number.isNaN(futureDate.getTime()) || futureDate <= now) return 0;

  const intervals = estimate.ignoreDuringProjectDays
    ? getActiveProjectDayIntervals(projects)
    : getSkippedProjectDayIntervalsForEstimate(projects, estimate.id);
  if (intervals.length === 0) return 0;

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return countProjectDaysInRange(tomorrow, futureDate, intervals);
}

export function normalizeDescription(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Parses an ISO date string (YYYY-MM-DD or full ISO timestamp) into local midnight.
 */
export function parseLocalDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const d = new Date(dateStr);
  d.setHours(0, 0, 0, 0);
  return d;
}

function advanceOccurrence(anchorDay: number, current: Date, frequency: RecurrenceFrequency): Date {
  const next = new Date(current.getFullYear(), current.getMonth(), current.getDate());
  switch (frequency) {
    case 'daily':
      next.setDate(next.getDate() + 1);
      return next;
    case 'weekly':
      next.setDate(next.getDate() + 7);
      return next;
    case 'fortnightly':
      next.setDate(next.getDate() + 14);
      return next;
    case 'monthly': {
      const targetMonth = next.getMonth() + 1;
      const targetYear = next.getFullYear() + Math.floor(targetMonth / 12);
      const normMonth = ((targetMonth % 12) + 12) % 12;
      const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
      return new Date(targetYear, normMonth, Math.min(anchorDay, maxDay));
    }
    case 'yearly': {
      const targetYear = next.getFullYear() + 1;
      const normMonth = next.getMonth();
      const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
      return new Date(targetYear, normMonth, Math.min(anchorDay, maxDay));
    }
    default: {
      const targetMonth = next.getMonth() + 1;
      const targetYear = next.getFullYear() + Math.floor(targetMonth / 12);
      const normMonth = ((targetMonth % 12) + 12) % 12;
      const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
      return new Date(targetYear, normMonth, Math.min(anchorDay, maxDay));
    }
  }
}

/**
 * Generates all scheduled occurrence dates for a recurring rule within [rangeStart, rangeEnd] (inclusive).
 * When `rt.anchorDate` is set, dates strictly before `anchorDate` follow `startDate` while dates on or
 * after `anchorDate` reset their cycle anchor to `anchorDate`.
 */
export function generateOccurrencesInRange(
  rt: Pick<RecurringTransaction, 'startDate' | 'anchorDate' | 'endDate' | 'frequency'>,
  rangeStart: Date,
  rangeEnd: Date,
): Date[] {
  const start = parseLocalDate(rt.startDate);
  if (Number.isNaN(start.getTime())) return [];
  const end = rt.endDate ? parseLocalDate(rt.endDate) : null;
  const anchor = rt.anchorDate ? parseLocalDate(rt.anchorDate) : null;
  const validAnchor = anchor && !Number.isNaN(anchor.getTime()) ? anchor : null;

  const from = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
  const to = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate());

  if (end && end < from) return [];

  const collectSegment = (segStart: Date, segFrom: Date, segTo: Date): Date[] => {
    if (segStart > segTo || segFrom > segTo) return [];
    const anchorDay = segStart.getDate();
    let cursor = new Date(segStart.getFullYear(), segStart.getMonth(), segStart.getDate());

    let guard = 0;
    while (cursor < segFrom && guard < 10_000) {
      cursor = advanceOccurrence(anchorDay, cursor, rt.frequency);
      guard++;
    }

    const out: Date[] = [];
    while (cursor <= segTo && guard < 20_000) {
      if (end && cursor > end) break;
      out.push(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
      cursor = advanceOccurrence(anchorDay, cursor, rt.frequency);
      guard++;
    }
    return out;
  };

  if (!validAnchor) {
    return collectSegment(start, from, to);
  }

  const out: Date[] = [];

  // Historical segment strictly before anchorDate (preserves past schedule)
  if (start < validAnchor && from < validAnchor) {
    const dayBeforeAnchor = new Date(
      validAnchor.getFullYear(),
      validAnchor.getMonth(),
      validAnchor.getDate() - 1,
    );
    const preTo = to < dayBeforeAnchor ? to : dayBeforeAnchor;
    out.push(...collectSegment(start, from, preTo));
  }

  // Re-anchored segment starting from anchorDate onward
  if (to >= validAnchor && (!end || validAnchor <= end)) {
    const postFrom = from > validAnchor ? from : validAnchor;
    out.push(...collectSegment(validAnchor, postFrom, to));
  }

  return out;
}

/**
 * Returns unfulfilled scheduled occurrences for `rt` within [rangeStart, rangeEnd],
 * skipping any cycle that already has a linked paid (non-ignored) transaction
 * within the rule's frequency-aware tolerance window.
 *
 * Each linked paid transaction fulfills at most one occurrence (closest match).
 */
export function getUnfulfilledRecurringOccurrences(
  rt: Pick<RecurringTransaction, 'id' | 'startDate' | 'anchorDate' | 'endDate' | 'frequency' | 'isEstimate'>,
  allTransactions: Array<Pick<Transaction, 'recurringId' | 'paid' | 'ignored' | 'date'>>,
  rangeStart: Date,
  rangeEnd: Date,
): Date[] {
  if (rt.isEstimate) return [];
  const windowDays = getCycleWindowDays(rt.frequency);
  const from = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
  const to = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate());

  const linkedPaidDates: Date[] = [];
  for (const tx of allTransactions) {
    if (tx.recurringId !== rt.id || !tx.paid || tx.ignored) continue;
    const d = parseLocalDate(tx.date);
    if (!Number.isNaN(d.getTime())) linkedPaidDates.push(d);
  }

  // Fast path: no linked paid transactions at all
  if (linkedPaidDates.length === 0) {
    return generateOccurrencesInRange(rt, from, to);
  }

  // Expand occurrence window slightly on both sides so boundary-adjacent payments
  // attach to their true closest cycle (e.g. paid Dec 30 for Jan 1).
  const paddedFrom = new Date(from.getTime() - windowDays * DAY_MS);
  const paddedTo = new Date(to.getTime() + windowDays * DAY_MS);
  const candidateOccurrences = generateOccurrencesInRange(rt, paddedFrom, paddedTo);
  if (candidateOccurrences.length === 0) return [];

  // Build all valid (occIdx, txIdx, dayDiff) pairs within windowDays
  const pairs: Array<{ occIdx: number; txIdx: number; diffDays: number }> = [];
  for (let o = 0; o < candidateOccurrences.length; o++) {
    const occTime = candidateOccurrences[o].getTime();
    for (let t = 0; t < linkedPaidDates.length; t++) {
      const diffDays = Math.abs(occTime - linkedPaidDates[t].getTime()) / DAY_MS;
      if (diffDays <= windowDays) {
        pairs.push({ occIdx: o, txIdx: t, diffDays });
      }
    }
  }

  // Greedy 1-to-1 closest-pair assignment
  pairs.sort((a, b) => a.diffDays - b.diffDays);
  const fulfilledOcc = new Set<number>();
  const usedTx = new Set<number>();
  for (const p of pairs) {
    if (fulfilledOcc.has(p.occIdx) || usedTx.has(p.txIdx)) continue;
    fulfilledOcc.add(p.occIdx);
    usedTx.add(p.txIdx);
  }

  const result: Date[] = [];
  for (let o = 0; o < candidateOccurrences.length; o++) {
    if (fulfilledOcc.has(o)) continue;
    const occ = candidateOccurrences[o];
    if (occ >= from && occ <= to) {
      result.push(occ);
    }
  }
  return result;
}

/**
 * Counts how many unfulfilled future occurrences of `rt` fall between `now` (inclusive)
 * and `targetDateValue` (or `now + monthsAhead`).
 */
export function countUnfulfilledRecurringOccurrences(
  rt: Pick<RecurringTransaction, 'id' | 'startDate' | 'anchorDate' | 'endDate' | 'frequency' | 'isEstimate'>,
  allTransactions: Array<Pick<Transaction, 'recurringId' | 'paid' | 'ignored' | 'date'>>,
  targetDateValue?: string | null,
  monthsAhead: number = 6,
  referenceNow?: Date,
): number {
  if (rt.isEstimate) return 0;
  const now = referenceNow
    ? new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate())
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      })();

  const futureDate = targetDateValue
    ? parseLocalDate(targetDateValue)
    : new Date(now.getFullYear(), now.getMonth() + monthsAhead, now.getDate());

  if (futureDate < now) return 0;
  return getUnfulfilledRecurringOccurrences(rt, allTransactions, now, futureDate).length;
}

/**
 * Returns the earliest unfulfilled occurrence of `rt` on or after `referenceNow` (default today),
 * or `null` if the recurring rule is an estimate or has ended with no remaining occurrences.
 */
export function getNextRecurringOccurrence(
  rt: Pick<RecurringTransaction, 'id' | 'startDate' | 'anchorDate' | 'endDate' | 'frequency' | 'isEstimate'>,
  allTransactions: Array<Pick<Transaction, 'recurringId' | 'paid' | 'ignored' | 'date'>>,
  referenceNow?: Date,
): Date | null {
  if (rt.isEstimate) return null;
  const now = referenceNow
    ? new Date(referenceNow.getFullYear(), referenceNow.getMonth(), referenceNow.getDate())
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
      })();

  const end = rt.endDate ? parseLocalDate(rt.endDate) : null;
  if (end && !Number.isNaN(end.getTime()) && end < now) return null;

  const baseDate = rt.anchorDate ? parseLocalDate(rt.anchorDate) : parseLocalDate(rt.startDate);
  if (Number.isNaN(baseDate.getTime())) return null;

  const searchAnchor = baseDate > now ? baseDate : now;
  const yearsAhead = rt.frequency === 'yearly' ? 5 : 2;
  const searchEnd = new Date(
    searchAnchor.getFullYear() + yearsAhead,
    searchAnchor.getMonth(),
    searchAnchor.getDate(),
  );
  const effectiveEnd = end && !Number.isNaN(end.getTime()) && end < searchEnd ? end : searchEnd;
  if (effectiveEnd < now) return null;

  const upcoming = getUnfulfilledRecurringOccurrences(rt, allTransactions, now, effectiveEnd);
  return upcoming.length > 0 ? upcoming[0] : null;
}

// ─── Alias + Amount Matching ─────────────────────────────────────────

export interface MatchCriteria {
  type: TransactionType;
  amount: number;
  currency: Currency;
  patterns: string[];
  variableAmount?: boolean;
  tolerance?: number;
}

interface PatternMatchResult {
  matched: boolean;
  score: number; // 2 = exact, 1 = substring, 0 = none
  patternLength: number;
  relAmountDiff: number;
}

function evaluatePatternMatch(
  txDescRaw: string,
  txOriginalDescRaw: string | undefined,
  patterns: string[],
): { score: number; patternLength: number } {
  const candidates = [txDescRaw, txOriginalDescRaw]
    .filter((s): s is string => Boolean(s && s.trim()))
    .map(normalizeDescription);

  if (candidates.length === 0) return { score: 0, patternLength: 0 };

  let bestScore = 0;
  let bestLen = 0;

  for (const rawPattern of patterns) {
    const p = normalizeDescription(rawPattern);
    if (!p) continue;

    for (const c of candidates) {
      if (c === p) {
        if (2 > bestScore || (bestScore === 2 && p.length > bestLen)) {
          bestScore = 2;
          bestLen = p.length;
        }
      } else if (
        (p.length >= 3 && c.includes(p)) ||
        (c.length >= 3 && p.includes(c))
      ) {
        if (1 > bestScore || (bestScore === 1 && p.length > bestLen)) {
          bestScore = 1;
          bestLen = p.length;
        }
      }
    }
  }

  return { score: bestScore, patternLength: bestLen };
}

export function evaluateTransactionMatch(
  tx: {
    description: string;
    originalDescription?: string;
    amount: number;
    currency: Currency;
    type: TransactionType;
  },
  criteria: MatchCriteria,
): PatternMatchResult {
  if (tx.type !== criteria.type) {
    return { matched: false, score: 0, patternLength: 0, relAmountDiff: Infinity };
  }

  const { score, patternLength } = evaluatePatternMatch(
    tx.description,
    tx.originalDescription,
    criteria.patterns,
  );
  if (score === 0) {
    return { matched: false, score: 0, patternLength: 0, relAmountDiff: Infinity };
  }

  const convertedTxAmount = tx.currency === criteria.currency
    ? tx.amount
    : convertCurrency(tx.amount, tx.currency, criteria.currency);

  const relAmountDiff = criteria.amount > 0
    ? Math.abs(convertedTxAmount - criteria.amount) / criteria.amount
    : (convertedTxAmount === 0 ? 0 : Infinity);

  if (!criteria.variableAmount && criteria.amount > 0) {
    const tolerance = criteria.tolerance ?? DEFAULT_AMOUNT_TOLERANCE;
    if (relAmountDiff > tolerance) {
      return { matched: false, score: 0, patternLength: 0, relAmountDiff };
    }
  }

  return { matched: true, score, patternLength, relAmountDiff };
}

export function getRulePatterns(rt: Pick<RecurringTransaction, 'description' | 'matchAliases'>): string[] {
  const list: string[] = [];
  if (rt.description?.trim()) list.push(rt.description.trim());
  if (rt.matchAliases) {
    for (const alias of rt.matchAliases) {
      if (alias.trim()) list.push(alias.trim());
    }
  }
  return list;
}

/**
 * Finds the best-matching non-ignored RecurringTransaction for a scraped or individual transaction.
 */
export function findMatchingRecurringRule(
  tx: {
    description: string;
    originalDescription?: string;
    amount: number;
    currency: Currency;
    type: TransactionType;
  },
  recurringTransactions: RecurringTransaction[],
  tolerance: number = DEFAULT_AMOUNT_TOLERANCE,
): RecurringTransaction | null {
  let bestRule: RecurringTransaction | null = null;
  let bestEval: PatternMatchResult | null = null;

  for (const rt of recurringTransactions) {
    if (rt.ignored || rt.isEstimate) continue;
    const patterns = getRulePatterns(rt);
    if (patterns.length === 0) continue;

    const result = evaluateTransactionMatch(tx, {
      type: rt.type,
      amount: rt.amount,
      currency: rt.currency,
      patterns,
      variableAmount: rt.variableAmount,
      tolerance,
    });

    if (!result.matched) continue;

    if (!bestEval) {
      bestRule = rt;
      bestEval = result;
      continue;
    }

    const isBetter =
      result.score > bestEval.score ||
      (result.score === bestEval.score && result.relAmountDiff < bestEval.relAmountDiff - 1e-6) ||
      (result.score === bestEval.score &&
        Math.abs(result.relAmountDiff - bestEval.relAmountDiff) <= 1e-6 &&
        result.patternLength > bestEval.patternLength);

    if (isBetter) {
      bestRule = rt;
      bestEval = result;
    }
  }

  return bestRule;
}

/**
 * Finds existing unlinked (past or future) transactions matching the given criteria,
 * excluding an optional transaction ID (e.g. the one currently being linked).
 */
export function findRetroactiveMatches(
  criteria: MatchCriteria,
  transactions: Transaction[],
  options?: { excludeTxId?: string; onlyPaid?: boolean },
): Transaction[] {
  if (criteria.patterns.length === 0) return [];
  const onlyPaid = options?.onlyPaid ?? true;

  return transactions.filter(tx => {
    if (options?.excludeTxId && tx.id === options.excludeTxId) return false;
    if (tx.recurringId) return false;
    if (tx.ignored) return false;
    if (onlyPaid && !tx.paid) return false;

    return evaluateTransactionMatch(tx, criteria).matched;
  });
}
