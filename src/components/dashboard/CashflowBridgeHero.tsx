import { useMemo } from 'react';
import { X } from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import type { Currency } from '@/lib/types';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Input } from '@/components/ui/input';
import { FluxKnot } from '@/components/flux/FluxKnot';
import { buildRunwayCurveShape, buildProjectSculptureShape } from '@/components/flux/fluxShapes';

const MONTHS_OPTIONS = [1, 3, 6, 12, 24] as const;

export interface SpotlightProjectPreview {
  name: string;
  progressPct?: number;
}

interface CashflowBridgeHeroProps {
  baseCurrency: Currency;
  currentCash: number;
  projectedCash: number;
  totalIncoming: number;
  totalOutgoing: number;
  totalInvestments: number;
  activeAccountsCount: number;
  activeRecurringCount: number;
  unverifiedCount: number;
  selectedDate: string | null;
  selectedMonths: number;
  onMonthsChange: (months: number) => void;
  onDateChange: (dateStr: string) => void;
  spotlightProject?: SpotlightProjectPreview | null;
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
  unverifiedCount,
  selectedDate,
  selectedMonths,
  onMonthsChange,
  onDateChange,
  spotlightProject,
}: CashflowBridgeHeroProps) {
  const netDelta = projectedCash - currentCash;
  const isProjectedPositive = projectedCash >= 0;
  const isDeltaPositive = netDelta >= 0;
  const horizonLabel = selectedDate
    ? formatDisplayDate(selectedDate)
    : `${selectedMonths} ${selectedMonths === 1 ? 'month' : 'months'}`;

  const startingPositive = Math.max(0, currentCash);
  const totalMagnitude = Math.max(startingPositive + totalIncoming + totalOutgoing, 1);
  const startPct = (startingPositive / totalMagnitude) * 100;
  const incomingPct = (totalIncoming / totalMagnitude) * 100;
  const outgoingPct = (totalOutgoing / totalMagnitude) * 100;

  const runwayShape = useMemo(
    () =>
      buildRunwayCurveShape({
        currentCash,
        projectedCash,
        totalIncoming,
        totalOutgoing,
      }),
    [currentCash, projectedCash, totalIncoming, totalOutgoing],
  );

  const activeShape = useMemo(() => {
    if (spotlightProject) {
      return buildProjectSculptureShape({
        name: spotlightProject.name,
        isWishlist: false,
        progressPct: spotlightProject.progressPct,
      });
    }
    return runwayShape;
  }, [spotlightProject, runwayShape]);

  const fluxEnergy: 'calm' | 'lively' | 'tense' =
    projectedCash < 0 ? 'tense' : unverifiedCount > 0 ? 'lively' : 'calm';

  const fluxAriaLabel = spotlightProject
    ? `Kinetic sculpture for project ${spotlightProject.name}`
    : `Runway trajectory from ${formatCurrency(currentCash, baseCurrency)} to ${formatCurrency(projectedCash, baseCurrency)} over ${horizonLabel}`;

  return (
    <section
      aria-label="Cash position and forward runway"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center"
    >
      {/* Left Information Zone (7-8 cols): Unboxed Monumental Figures + Horizon Bridge */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-6">
        {/* Top Row: Display Title + Horizon Controls */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.032em] leading-[1.08] text-foreground [text-wrap:balance]">
            Cash Runway
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="Projection months"
              value={selectedDate ? '' : String(selectedMonths)}
              onValueChange={(v) => onMonthsChange(Number(v))}
              options={MONTHS_OPTIONS.map((m) => ({ value: String(m), label: `${m}mo` }))}
            />
            <div className="relative inline-flex items-center">
              <Input
                type="date"
                aria-label="Projection target date"
                className={cn(
                  'w-auto h-9 rounded-full bg-card border-0 text-xs font-medium tabular-nums text-foreground',
                  selectedDate ? 'pl-3.5 pr-8' : 'px-3.5',
                )}
                value={selectedDate || ''}
                onChange={(e) => onDateChange(e.target.value)}
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => onDateChange('')}
                  aria-label="Clear target date"
                  title="Clear target date"
                  className="absolute right-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-foreground/70 hover:bg-white/90 hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Monumental Liquidity & Runway Pair — Open on Warm Porcelain */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-8 items-start">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#0369A1] shrink-0" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-foreground/75">
                Current Cash
              </span>
            </div>
            <p className="text-4xl sm:text-[44px] xl:text-5xl font-bold tracking-[-0.036em] leading-[1.03] tabular-nums text-foreground">
              {formatCurrency(currentCash, baseCurrency)}
            </p>
            <p className="text-[13px] text-muted-foreground tabular-nums">
              {activeAccountsCount} active {activeAccountsCount === 1 ? 'account' : 'accounts'}
              {' · '}
              {activeRecurringCount} {activeRecurringCount === 1 ? 'schedule' : 'schedules'}
              {totalInvestments > 0 && ` · ${formatCurrency(totalInvestments, baseCurrency)} invested`}
            </p>
          </div>

          <div className="space-y-1.5 sm:border-l sm:border-border/60 sm:pl-7">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'h-2 w-2 rounded-full shrink-0',
                  isProjectedPositive ? 'bg-[#047857]' : 'bg-[#BE123C]',
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  'text-[13px] font-semibold',
                  isProjectedPositive ? 'text-emerald-800' : 'text-rose-800',
                )}
              >
                Projected · {horizonLabel}
              </span>
            </div>
            <p
              className={cn(
                'text-4xl sm:text-[44px] xl:text-5xl font-bold tracking-[-0.036em] leading-[1.03] tabular-nums',
                isProjectedPositive ? 'text-emerald-800' : 'text-rose-800',
              )}
            >
              {formatCurrency(projectedCash, baseCurrency)}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                  isDeltaPositive
                    ? 'bg-[#E7F8F0] text-emerald-800'
                    : 'bg-[#FFEBEF] text-rose-800',
                )}
              >
                {isDeltaPositive ? '+' : '−'}
                {formatCurrency(Math.abs(netDelta), baseCurrency)} net
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {selectedDate ? `by ${formatDisplayDate(selectedDate)}` : `over ${horizonLabel}`}
              </span>
            </div>
          </div>
        </div>

        {/* Expressive Material-You Horizon Cashflow Bridge */}
        <div
          className={cn(
            'rounded-[36px] p-5 sm:p-6 space-y-4 transition-colors duration-500',
            isProjectedPositive ? 'bg-[#E7F8F0]' : 'bg-[#FFEBEF]',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h2
              className={cn(
                'text-[15px] font-semibold tracking-[-0.015em]',
                isProjectedPositive ? 'text-emerald-900' : 'text-rose-900',
              )}
            >
              Horizon Cashflow Bridge
            </h2>
            <span
              className={cn(
                'inline-flex items-center rounded-full bg-white/90 px-3 py-1 text-xs font-semibold tabular-nums',
                isDeltaPositive ? 'text-emerald-800' : 'text-rose-800',
              )}
            >
              {isDeltaPositive ? '+' : '−'}
              {formatCurrency(Math.abs(netDelta), baseCurrency)} vs today
            </span>
          </div>

          {/* Proportional Horizontal Cashflow Bridge Bar */}
          <div
            role="img"
            aria-label={`Starting cash ${formatCurrency(currentCash, baseCurrency)}, incoming ${formatCurrency(totalIncoming, baseCurrency)}, commitments ${formatCurrency(totalOutgoing, baseCurrency)}, projected ${formatCurrency(projectedCash, baseCurrency)}`}
            className="h-3 w-full rounded-full bg-foreground/[0.08] p-[2px] flex items-center overflow-hidden"
          >
            {startingPositive > 0 && (
              <div
                className={cn(
                  'h-full rounded-full bg-[#0369A1] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  (totalIncoming > 0 || totalOutgoing > 0) && 'mr-1',
                )}
                style={{ width: `${Math.max(startPct, 2)}%` }}
                title={`Starting cash: ${formatCurrency(currentCash, baseCurrency)}`}
              />
            )}
            {totalIncoming > 0 && (
              <div
                className={cn(
                  'h-full bg-[#047857] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  totalOutgoing > 0 ? 'rounded-l-full' : 'rounded-full',
                )}
                style={{ width: `${Math.max(incomingPct, 2)}%` }}
                title={`Incoming: +${formatCurrency(totalIncoming, baseCurrency)}`}
              />
            )}
            {totalOutgoing > 0 && (
              <div
                className={cn(
                  'h-full bg-[#BE123C] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  totalIncoming > 0 ? 'rounded-r-full' : 'rounded-full',
                )}
                style={{ width: `${Math.max(outgoingPct, 2)}%` }}
                title={`Commitments: −${formatCurrency(totalOutgoing, baseCurrency)}`}
              />
            )}
          </div>

          {/* Labeled Bridge Equation Island */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 rounded-[24px] bg-white/85 px-4 sm:px-5 py-3.5 tabular-nums">
            <div className="space-y-0.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold leading-4 text-foreground/75">
                <span className="h-2 w-2 rounded-full bg-[#0369A1] shrink-0" aria-hidden="true" />
                Starting Cash
              </span>
              <span className="block text-[14.5px] font-bold text-foreground">
                {formatCurrency(currentCash, baseCurrency)}
              </span>
            </div>

            <div className="space-y-0.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold leading-4 text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-[#047857] shrink-0" aria-hidden="true" />
                Incoming
              </span>
              <span className="block text-[14.5px] font-bold text-emerald-800">
                +{formatCurrency(totalIncoming, baseCurrency)}
              </span>
            </div>

            <div className="space-y-0.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold leading-4 text-rose-800">
                <span className="h-2 w-2 rounded-full bg-[#BE123C] shrink-0" aria-hidden="true" />
                Commitments
              </span>
              <span className="block text-[14.5px] font-bold text-rose-800">
                −{formatCurrency(totalOutgoing, baseCurrency)}
              </span>
            </div>

            <div className="space-y-0.5 sm:border-l sm:border-border/50 sm:pl-4">
              <span className="flex items-center gap-1.5 text-xs font-semibold leading-4 text-foreground/75">
                = Projected Cash
              </span>
              <span
                className={cn(
                  'block text-[14.5px] font-bold',
                  isProjectedPositive ? 'text-emerald-800' : 'text-rose-800',
                )}
              >
                {formatCurrency(projectedCash, baseCurrency)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Kinetic Stage Pocket (4-5 cols): Unboxed Flux Knot on Open Porcelain */}
      <div className="lg:col-span-5 xl:col-span-4 relative flex flex-col items-center justify-center min-h-[210px] sm:min-h-[250px] lg:min-h-[320px]">
        <FluxKnot
          shape={activeShape}
          energy={fluxEnergy}
          interactive
          className="w-full max-w-[320px] lg:max-w-[380px] aspect-[4/3] lg:aspect-square"
          ariaLabel={fluxAriaLabel}
        />
      </div>
    </section>
  );
}
