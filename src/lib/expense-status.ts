import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** Local YYYY-MM-DD string for today. */
export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True when an unpaid item has a YYYY-MM-DD date strictly earlier than today. */
export function isExpenseOverdue(paid: boolean, date?: string, ignored?: boolean): boolean {
  if (paid || ignored || !date) return false;
  const trimmed = date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  return trimmed < getTodayIsoDate();
}

/**
 * Row-level visual differentiation for Paid (Settled) vs. Unpaid (Provisional / Overdue).
 * Uses inset left-edge accents so it never shifts table column widths.
 */
export function getExpenseRowStatusClasses(opts: {
  paid: boolean;
  date?: string;
  ignored?: boolean;
  justSettled?: boolean;
  skipLeftAccent?: boolean;
}): string {
  const { paid, date, ignored, justSettled, skipLeftAccent } = opts;
  if (ignored) return '';
  if (justSettled) return 'animate-paid-settle';
  if (paid || skipLeftAccent) return '';
  const overdue = isExpenseOverdue(paid, date, ignored);
  return overdue
    ? 'shadow-[inset_3px_0_0_0_var(--status-overdue-accent)]'
    : 'shadow-[inset_3px_0_0_0_var(--status-planned-accent)]';
}

/**
 * Amount text styling:
 * - Paid: crisp, solid, full-weight text.
 * - Unpaid (not ignored): clean bare text with lighter weight & softer contrast (no box).
 */
export function getExpenseAmountClasses(opts: {
  paid: boolean;
  ignored?: boolean;
  colorClass?: string;
  className?: string;
}): string {
  const { paid, ignored, colorClass, className } = opts;
  if (ignored) return cn(colorClass, className);
  if (paid) return cn('font-semibold', colorClass, className);
  return cn(
    'font-normal opacity-70 transition-opacity duration-200',
    colorClass,
    className,
  );
}

/**
 * Tracks row IDs that were just toggled from unpaid -> paid for a brief settle animation.
 */
export function useRecentlySettled(durationMs = 700) {
  const [settledIds, setSettledIds] = useState<Set<string>>(() => new Set());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(t => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const markSettled = useCallback(
    (id: string) => {
      const existing = timersRef.current.get(id);
      if (existing) clearTimeout(existing);

      setSettledIds(prev => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setSettledIds(prev => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [durationMs],
  );

  const triggerIfSettling = useCallback(
    (id: string, currentlyPaid: boolean) => {
      if (!currentlyPaid) {
        markSettled(id);
      }
    },
    [markSettled],
  );

  return { settledIds, markSettled, triggerIfSettling };
}
