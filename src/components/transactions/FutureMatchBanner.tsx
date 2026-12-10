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
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-sky-50/95 px-2.5 py-1 text-xs text-sky-900"
      onClick={(e) => e.stopPropagation()}
    >
      <GitMerge className="h-3.5 w-3.5 shrink-0 text-sky-700" />
      <span
        className="truncate max-w-[260px] tabular-nums"
        title={`${label} "${futureTx.description}" (${formatCurrency(futureTx.amount, futureTx.currency)}, ${formatDisplayDate(futureTx.date)})`}
      >
        {label} <strong className="font-semibold">{futureTx.description}</strong> ({formatCurrency(futureTx.amount, futureTx.currency)} · {formatDisplayDate(futureTx.date)})
      </span>
      {reasons.length > 0 && (
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-sky-800">
          {reasons.map(formatFutureMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onMerge}
        className="rounded-full bg-sky-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-800 transition-colors cursor-pointer"
      >
        Merge
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss suggestion"
        aria-label="Dismiss future match suggestion"
        className="rounded-full p-0.5 text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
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
      className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-violet-50/95 px-2.5 py-1 text-xs text-violet-900"
      onClick={(e) => e.stopPropagation()}
    >
      <Repeat className="h-3.5 w-3.5 shrink-0 text-violet-700" />
      <span
        className="truncate max-w-[260px] tabular-nums"
        title={`${label} "${recurring.description}" (${formatCurrency(recurring.amount, recurring.currency)}, ${formatDisplayDate(occurrenceDate)})`}
      >
        {label} <strong className="font-semibold">{recurring.description}</strong> ({formatCurrency(recurring.amount, recurring.currency)} · {formatDisplayDate(occurrenceDate)})
      </span>
      {reasons.length > 0 && (
        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-violet-800">
          {reasons.map(formatFutureMatchReason).join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={onLink}
        className="rounded-full bg-violet-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-violet-800 transition-colors cursor-pointer"
      >
        Link
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss suggestion"
        aria-label="Dismiss recurring match suggestion"
        className="rounded-full p-0.5 text-violet-700 hover:bg-violet-100 transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
