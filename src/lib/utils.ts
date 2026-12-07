import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Formats a YYYY-MM-DD (or ISO) date string as DD/MM/YYYY for UI display.
 */
export function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return dateStr;
}

export interface SortableTransactionLike {
  date: string;
  createdAt?: string;
}

/**
 * Comparator for transactions: newest calendar date first, then newest createdAt timestamp first.
 */
export function compareTransactionsDesc(
  a: SortableTransactionLike,
  b: SortableTransactionLike,
): number {
  const dateCmp = b.date.localeCompare(a.date);
  if (dateCmp !== 0) return dateCmp;

  const aTime = a.createdAt ? Date.parse(a.createdAt) : NaN;
  const bTime = b.createdAt ? Date.parse(b.createdAt) : NaN;
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);

  if (aValid && bValid && aTime !== bTime) {
    return bTime - aTime;
  }
  if (aValid !== bValid) {
    return bValid ? 1 : -1;
  }
  return 0;
}

/**
 * Sorts an insertion-ordered transaction array most-recent first:
 * date desc -> createdAt desc -> reverse insertion order (for legacy same-day rows).
 */
export function sortTransactionsDesc<T extends SortableTransactionLike>(items: readonly T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const cmp = compareTransactionsDesc(a.item, b.item);
      if (cmp !== 0) return cmp;
      return b.idx - a.idx;
    })
    .map(entry => entry.item);
}

/**
 * Sorts an insertion-ordered transaction array soonest-first (for upcoming/future items):
 * date asc -> createdAt asc -> insertion order.
 */
export function sortTransactionsAsc<T extends SortableTransactionLike>(items: readonly T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const dateCmp = a.item.date.localeCompare(b.item.date);
      if (dateCmp !== 0) return dateCmp;

      const aTime = a.item.createdAt ? Date.parse(a.item.createdAt) : NaN;
      const bTime = b.item.createdAt ? Date.parse(b.item.createdAt) : NaN;
      const aValid = Number.isFinite(aTime);
      const bValid = Number.isFinite(bTime);
      if (aValid && bValid && aTime !== bTime) return aTime - bTime;
      if (aValid !== bValid) return aValid ? -1 : 1;

      return a.idx - b.idx;
    })
    .map(entry => entry.item);
}

export interface SortableProjectItemLike {
  date?: string;
  paidDate?: string;
  paid?: boolean;
}

function getEffectiveProjectItemDate(item: SortableProjectItemLike): string {
  if (item.paid && item.paidDate) return item.paidDate;
  return item.date || item.paidDate || '';
}

/**
 * Sorts project items / estimate sub-items newest-first:
 * dated items by effective date desc -> reverse insertion order (newest added first).
 */
export function sortProjectItemsDesc<T extends SortableProjectItemLike>(items: readonly T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx, effDate: getEffectiveProjectItemDate(item) }))
    .sort((a, b) => {
      if (a.effDate && b.effDate) {
        const cmp = b.effDate.localeCompare(a.effDate);
        if (cmp !== 0) return cmp;
        return b.idx - a.idx;
      }
      if (a.effDate !== b.effDate) {
        return a.effDate ? -1 : 1;
      }
      return b.idx - a.idx;
    })
    .map(entry => entry.item);
}

/**
 * Sorts project items soonest-first (e.g. upcoming unpaid project items):
 * dated items by effective date asc -> undated items last.
 */
export function sortProjectItemsAsc<T extends SortableProjectItemLike>(items: readonly T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx, effDate: getEffectiveProjectItemDate(item) }))
    .sort((a, b) => {
      if (a.effDate && b.effDate) {
        const cmp = a.effDate.localeCompare(b.effDate);
        if (cmp !== 0) return cmp;
        return a.idx - b.idx;
      }
      if (a.effDate !== b.effDate) {
        return a.effDate ? -1 : 1;
      }
      return a.idx - b.idx;
    })
    .map(entry => entry.item);
}

/**
 * Safely evaluates a simple math expression without using eval/Function (CSP-safe).
 * Supports +, -, *, / (plus unary +/-), decimals (dot or comma), and parentheses.
 * Returns the result as a number or NaN if invalid.
 */
export function evaluateMathExpression(expression: string): number {
  if (!expression || typeof expression !== 'string') return NaN;

  const cleanExpr = expression.replace(/,/g, '.').replace(/\s+/g, '');
  if (!cleanExpr) return NaN;

  if (!/^[0-9+\-*/.()]+$/.test(cleanExpr)) {
    const plainNum = Number(cleanExpr);
    return Number.isFinite(plainNum) ? plainNum : NaN;
  }

  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < cleanExpr.length && (cleanExpr[pos] === '+' || cleanExpr[pos] === '-')) {
      const op = cleanExpr[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < cleanExpr.length && (cleanExpr[pos] === '*' || cleanExpr[pos] === '/')) {
      const op = cleanExpr[pos++];
      const right = parseFactor();
      if (op === '*') {
        left *= right;
      } else {
        if (right === 0) return NaN;
        left /= right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (pos >= cleanExpr.length) return NaN;

    if (cleanExpr[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (cleanExpr[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (cleanExpr[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (cleanExpr[pos] !== ')') return NaN;
      pos++;
      return val;
    }

    const start = pos;
    let sawDigit = false;
    let sawDot = false;
    while (pos < cleanExpr.length) {
      const ch = cleanExpr[pos];
      if (ch >= '0' && ch <= '9') {
        sawDigit = true;
        pos++;
      } else if (ch === '.' && !sawDot) {
        sawDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (!sawDigit) return NaN;
    const num = Number(cleanExpr.slice(start, pos));
    return Number.isFinite(num) ? num : NaN;
  }

  const result = parseExpression();
  if (pos !== cleanExpr.length || !Number.isFinite(result)) {
    return NaN;
  }
  return result;
}

/**
 * Returns true if the string is a valid math expression containing at least one
 * arithmetic operation (not just a plain signed or unsigned number).
 */
export function isMathOperation(expression: string): boolean {
  if (!expression || typeof expression !== 'string') return false;
  const cleanExpr = expression.replace(/,/g, '.').replace(/\s+/g, '');
  if (!cleanExpr) return false;
  // Plain number (optionally prefixed with unary + or -) is not an operation
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleanExpr)) return false;
  return !Number.isNaN(evaluateMathExpression(expression));
}

/**
 * Normalizes spacing and decimal separators in a math expression while keeping
 * standard ASCII operators (+, -, *, /) so it can be re-evaluated later.
 * Example: "10*2*5" -> "10 * 2 * 5", "(10+5)*2" -> "(10 + 5) * 2"
 */
export function normalizeMathExpression(expression: string): string {
  const clean = expression.replace(/,/g, '.').replace(/\s+/g, '');
  const tokens = clean.match(/\d*\.?\d+|[+\-*/()]/g);
  if (!tokens) return expression.trim();

  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    const isUnary =
      (tok === '+' || tok === '-') &&
      (prev === null || prev === '(' || prev === '+' || prev === '-' || prev === '*' || prev === '/');

    if (tok === '(') {
      out += '(';
    } else if (tok === ')') {
      out += ')';
    } else if (isUnary) {
      out += tok;
    } else if (tok === '+' || tok === '-' || tok === '*' || tok === '/') {
      out += ` ${tok} `;
    } else {
      out += tok;
    }
  }
  return out.trim();
}

/**
 * Formats a normalized math expression for UI display using typographic × and ÷.
 */
export function formatMathFormulaDisplay(formula: string): string {
  return formula.replace(/\*/g, '×').replace(/\//g, '÷');
}
