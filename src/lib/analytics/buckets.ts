import type { RecurringTransaction, RecurrenceFrequency } from '@/lib/types';

export type Granularity = 'daily' | 'weekly' | 'monthly';

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const day = x.getDay(); // 0 = Sun
  const diff = (day === 0 ? -6 : 1 - day); // start Monday
  x.setDate(x.getDate() + diff);
  return x;
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function bucketStart(d: Date, granularity: Granularity): Date {
  if (granularity === 'daily') return startOfDay(d);
  if (granularity === 'weekly') return startOfWeek(d);
  return startOfMonth(d);
}

export function bucketKey(d: Date, granularity: Granularity): string {
  const b = bucketStart(d, granularity);
  return b.toISOString().split('T')[0];
}

export function bucketLabel(iso: string, granularity: Granularity): string {
  const d = new Date(iso);
  if (granularity === 'daily') {
    return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
  }
  if (granularity === 'weekly') {
    return `W${getWeekOfYear(d)} ${d.toLocaleDateString(undefined, { month: 'short' })}`;
  }
  return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

export function getWeekOfYear(d: Date): number {
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  target.setDate(target.getDate() + 4 - (target.getDay() || 7));
  const yearStart = new Date(target.getFullYear(), 0, 1);
  return Math.ceil((((target.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

export function advanceBucket(d: Date, granularity: Granularity): Date {
  const x = new Date(d);
  if (granularity === 'daily') x.setDate(x.getDate() + 1);
  else if (granularity === 'weekly') x.setDate(x.getDate() + 7);
  else x.setMonth(x.getMonth() + 1);
  return x;
}

export function listBuckets(from: Date, to: Date, granularity: Granularity): string[] {
  const out: string[] = [];
  let cur = bucketStart(from, granularity);
  const end = bucketStart(to, granularity);
  while (cur <= end) {
    out.push(cur.toISOString().split('T')[0]);
    cur = advanceBucket(cur, granularity);
  }
  return out;
}

export function autoGranularity(from: Date, to: Date): Granularity {
  const days = Math.max(1, (to.getTime() - from.getTime()) / 86400000);
  if (days <= 60) return 'daily';
  if (days <= 365) return 'weekly';
  return 'monthly';
}

/**
 * Walks a recurring transaction across [from, to] and yields each occurrence date.
 */
export function* recurringOccurrences(
  rt: RecurringTransaction,
  from: Date,
  to: Date,
): Generator<Date> {
  const start = new Date(rt.startDate);
  const end = rt.endDate ? new Date(rt.endDate) : null;
  if (start > to) return;
  if (end && end < from) return;

  const cursor = new Date(start);
  // Fast-forward to the first occurrence >= from
  while (cursor < from) {
    advanceFrequency(cursor, rt.frequency);
  }
  while (cursor <= to) {
    if (end && cursor > end) return;
    yield new Date(cursor);
    advanceFrequency(cursor, rt.frequency);
  }
}

function advanceFrequency(d: Date, freq: RecurrenceFrequency): void {
  switch (freq) {
    case 'daily': d.setDate(d.getDate() + 1); break;
    case 'weekly': d.setDate(d.getDate() + 7); break;
    case 'fortnightly': d.setDate(d.getDate() + 14); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    case 'yearly': d.setFullYear(d.getFullYear() + 1); break;
  }
}

// ─── Stats helpers ───────────────────────────────────────────────────

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

export function stdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function rollingAverage(xs: number[], window: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const lo = Math.max(0, i - window + 1);
    const slice = xs.slice(lo, i + 1);
    out.push(mean(slice));
  }
  return out;
}

/** Simple least-squares linear forecast. Returns slope & intercept (y = a + b*x). */
export function linearFit(xs: number[], ys: number[]): { a: number; b: number } {
  if (xs.length === 0 || xs.length !== ys.length) return { a: 0, b: 0 };
  const n = xs.length;
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const b = den === 0 ? 0 : num / den;
  const a = my - b * mx;
  return { a, b };
}

/** Format a CHF number compactly: 1.2k, 3.4M etc. */
export function formatCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${abs.toFixed(0)}`;
}
