import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import type { Currency } from '@/lib/types';

interface CashflowBridgeHeroProps {
  baseCurrency: Currency;
  currentCash: number;
  projectedCash: number;
  totalIncoming: number;
  totalOutgoing: number;
  totalInvestments: number;
  activeAccountsCount: number;
  activeRecurringCount: number;
  selectedDate: string | null;
  selectedMonths: number;
}

export function CashflowBridgeHero({
  baseCurrency,
  currentCash,
  projectedCash,
  totalIncoming,
  totalOutgoing,
  totalInvestments,
  activeAccountsCount,
  activeRecurringCount,
  selectedDate,
  selectedMonths,
}: CashflowBridgeHeroProps) {
  const netDelta = projectedCash - currentCash;
  const isProjectedPositive = projectedCash >= 0;
  const isDeltaPositive = netDelta >= 0;
  const horizonLabel = selectedDate ? formatDisplayDate(selectedDate) : `${selectedMonths} months`;

  return (
    <section aria-label="Cash position and forecast" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Current Cash — Sky Pastel Bento */}
      <div className="lg:col-span-5 rounded-3xl bg-sky-50/90 p-7 sm:p-8 flex flex-col justify-between gap-6">
        <div className="space-y-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-sky-900">
            Current Cash
          </h2>
          <p className="text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.08] tabular-nums text-foreground">
            {formatCurrency(currentCash, baseCurrency)}
          </p>
          <p className="text-sm text-foreground/75">
            Available across {activeAccountsCount} active {activeAccountsCount === 1 ? 'account' : 'accounts'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 text-xs font-medium text-foreground/75 tabular-nums">
          {totalInvestments > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-600 shrink-0" aria-hidden="true" />
              <span>Invested {formatCurrency(totalInvestments, baseCurrency)}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-sky-700 shrink-0" aria-hidden="true" />
            <span>{activeRecurringCount} active {activeRecurringCount === 1 ? 'schedule' : 'schedules'}</span>
          </span>
        </div>
      </div>

      {/* Projected Cash — Emerald or Rose Pastel Bento */}
      <div
        className={cn(
          'lg:col-span-7 rounded-3xl p-7 sm:p-8 flex flex-col justify-between gap-6',
          isProjectedPositive ? 'bg-emerald-50/90' : 'bg-rose-50/90',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <h2
              className={cn(
                'text-[15px] font-semibold tracking-[-0.01em]',
                isProjectedPositive ? 'text-emerald-900' : 'text-rose-900',
              )}
            >
              Projected Cash · {horizonLabel}
            </h2>
            <p
              className={cn(
                'text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.08] tabular-nums',
                isProjectedPositive ? 'text-emerald-800' : 'text-rose-800',
              )}
            >
              {formatCurrency(projectedCash, baseCurrency)}
            </p>
          </div>

          <span
            className={cn(
              'inline-flex items-center rounded-full bg-white/85 px-3 py-1 text-xs font-semibold tabular-nums',
              isDeltaPositive ? 'text-emerald-800' : 'text-rose-800',
            )}
          >
            {isDeltaPositive ? '+' : ''}
            {formatCurrency(netDelta, baseCurrency)} net
          </span>
        </div>

        {/* Clear Labeled Flow Summary (replaces ambiguous dual bars) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-white/65 px-4 py-3 tabular-nums">
          <div className="space-y-0.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-foreground/65 block">
              Starting cash
            </span>
            <span className="text-sm font-semibold text-foreground">
              {formatCurrency(currentCash, baseCurrency)}
            </span>
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-800/85 block">
              + Incoming
            </span>
            <span className="text-sm font-semibold text-emerald-800">
              +{formatCurrency(totalIncoming, baseCurrency)}
            </span>
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-rose-800/85 block">
              − Commitments
            </span>
            <span className="text-sm font-semibold text-rose-800">
              −{formatCurrency(totalOutgoing, baseCurrency)}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
