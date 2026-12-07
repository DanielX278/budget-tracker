import { Wallet, TrendingUp, TrendingDown } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useProjection } from '@/hooks/useProjection';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

export function CashSummary() {
  const { baseCurrency } = useData();
  const projection = useProjection();

  const diff = projection.projectedCash - projection.currentCash;
  const isPositive = diff >= 0;

  return (
    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <Wallet className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />
        <div className="min-w-0">
          <p className="text-[11px] leading-tight text-muted-foreground">Current</p>
          <p className="text-xs sm:text-sm font-semibold tabular-nums truncate">
            {formatCurrency(projection.currentCash, baseCurrency)}
          </p>
        </div>
      </div>

      <Separator orientation="vertical" className="h-7 shrink-0" />

      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {isPositive ? (
          <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 hidden sm:block" />
        ) : (
          <TrendingDown className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 hidden sm:block" />
        )}
        <div className="min-w-0">
          <p className="text-[11px] leading-tight text-muted-foreground truncate">
            Projected ({projection.targetDate ? formatDisplayDate(projection.targetDate) : `${projection.monthsAhead}mo`})
          </p>
          <p
            className={cn(
              'text-xs sm:text-sm font-semibold tabular-nums truncate',
              projection.projectedCash >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400',
            )}
          >
            {formatCurrency(projection.projectedCash, baseCurrency)}
          </p>
        </div>
      </div>

      <Badge
        variant="outline"
        className={cn(
          'ml-0.5 text-xs font-medium tabular-nums hidden md:inline-flex shrink-0',
          isPositive
            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300'
            : 'border-red-200 bg-red-50/80 text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300',
        )}
      >
        {isPositive ? '+' : ''}
        {formatCurrency(diff, baseCurrency)}
      </Badge>
    </div>
  );
}
