import { useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';

export function CashSummary() {
  const { baseCurrency } = useData();
  const projection = useProjection();

  const diff = projection.projectedCash - projection.currentCash;
  const isPositive = diff >= 0;
  const horizonLabel = projection.targetDate
    ? formatDisplayDate(projection.targetDate)
    : `${projection.monthsAhead}mo`;

  return (
    <div
      className="inline-flex items-center gap-3 sm:gap-4 rounded-full bg-muted px-4 py-1.5 min-w-0"
      aria-label="Current and projected cash summary"
    >
      <div className="flex items-baseline gap-1.5 shrink-0">
        <span className="text-xs font-medium text-muted-foreground">Now</span>
        <span className="text-[13px] sm:text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
          {formatCurrency(projection.currentCash, baseCurrency)}
        </span>
      </div>

      <span className="h-4 w-px bg-border shrink-0" aria-hidden="true" />

      <div className="flex items-baseline gap-1.5 shrink-0">
        <span className="text-xs font-medium text-muted-foreground hidden sm:inline whitespace-nowrap">
          {horizonLabel}
        </span>
        <span
          className={cn(
            'text-[13px] sm:text-sm font-semibold tabular-nums whitespace-nowrap',
            projection.projectedCash >= 0 ? 'text-emerald-700' : 'text-rose-700',
          )}
        >
          {formatCurrency(projection.projectedCash, baseCurrency)}
        </span>
      </div>

      <span
        className={cn(
          'hidden md:inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap',
          isPositive
            ? 'bg-emerald-100/85 text-emerald-800'
            : 'bg-rose-100/85 text-rose-800',
        )}
      >
        {isPositive ? '+' : ''}
        {formatCurrency(diff, baseCurrency)}
      </span>
    </div>
  );
}
