import { GitMerge, Repeat, X } from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate } from '@/lib/utils';
import {
  formatFutureMatchReason,
  type FutureMatchCandidate,
  type RecurringOccurrenceMatchCandidate,
} from '@/lib/future-matcher';

interface FutureMatchBannerProps {
  match: FutureMatchCandidate;
  onMerge: () => void;
  onDismiss: () => void;
}

export function FutureMatchBanner({ match, onMerge, onDismiss }: FutureMatchBannerProps) {
  const { transaction: futureTx, reasons } = match;
  const label = 'Matches planned:';
  return (
    <div
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/90 px-2 py-0.5 text-[11px] text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
      onClick={(e) => e.stopPropagation()}
    >
      <GitMerge className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400" />
      <span className="truncate max-w-[240px]" title={`${label} "${futureTx.description}" (${formatCurrency(futureTx.amount, futureTx.currency)}, ${formatDisplayDate(futureTx.date)})`}>
        {label} <strong className="font-semibold">{futureTx.description}</strong> ({formatCurrency(futureTx.amount, futureTx.currency)} · {formatDisplayDate(futureTx.date)})
      </span>
      {reasons.length > 0 && (
        <span className="rounded bg-indigo-100 px-1 py-0 text-[10px] text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-300">
          {reasons.map(formatFutureMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onMerge}
        className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 transition-colors cursor-pointer"
      >
        Merge
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss suggestion"
        aria-label="Dismiss future match suggestion"
        className="rounded p-0.5 text-indigo-600 hover:bg-indigo-200/70 dark:text-indigo-300 dark:hover:bg-indigo-800/70 transition-colors cursor-pointer"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

interface RecurringMatchBannerProps {
  match: RecurringOccurrenceMatchCandidate;
  onLink: () => void;
  onDismiss: () => void;
}

export function RecurringMatchBanner({ match, onLink, onDismiss }: RecurringMatchBannerProps) {
  const { recurring, occurrenceDate, reasons } = match;
  const label = 'Matches recurring:';
  return (
    <div
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-violet-200 bg-violet-50/90 px-2 py-0.5 text-[11px] text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200"
      onClick={(e) => e.stopPropagation()}
    >
      <Repeat className="h-3 w-3 shrink-0 text-violet-600 dark:text-violet-400" />
      <span
        className="truncate max-w-[240px]"
        title={`${label} "${recurring.description}" (${formatCurrency(recurring.amount, recurring.currency)}, ${formatDisplayDate(occurrenceDate)})`}
      >
        {label} <strong className="font-semibold">{recurring.description}</strong> ({formatCurrency(recurring.amount, recurring.currency)} · {formatDisplayDate(occurrenceDate)})
      </span>
      {reasons.length > 0 && (
        <span className="rounded bg-violet-100 px-1 py-0 text-[10px] text-violet-700 dark:bg-violet-900/70 dark:text-violet-300">
          {reasons.map(formatFutureMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onLink}
        className="rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400 transition-colors cursor-pointer"
      >
        Link
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss suggestion"
        aria-label="Dismiss recurring match suggestion"
        className="rounded p-0.5 text-violet-600 hover:bg-violet-200/70 dark:text-violet-300 dark:hover:bg-violet-800/70 transition-colors cursor-pointer"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}
