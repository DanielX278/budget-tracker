import { ArrowUpRight } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { useProjection } from '@/hooks/useProjection';
import { FLUX_PALETTES } from '@/lib/oklab';
import { formatCurrency, getDisplayRate, getReferenceCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface CashSummaryProps {
  variant?: 'pill' | 'rail' | 'dock';
  showCompactReadout?: boolean;
  onGoDashboard?: () => void;
}

function formatCompactAmount(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 10_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

function FluxBrandGlyph({ colors }: { colors: readonly string[] }) {
  const c1 = colors[0] ?? '#006BA6';
  const c2 = colors[1] ?? '#0096C7';
  const c3 = colors[2] ?? '#2EC4B6';

  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="h-6 w-6 shrink-0"
    >
      <path
        d="M4.5 17.5C7.8 9.2 14.2 7.2 23.5 11.4"
        stroke={c1}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M4.5 13.4C9.5 19.6 17.4 18.8 23.5 9.2"
        stroke={c2}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M6.2 20.4C11.8 14.4 16.8 14.2 22.8 18.6"
        stroke={c3}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CashSummary({
  variant = 'pill',
  showCompactReadout = false,
  onGoDashboard,
}: CashSummaryProps) {
  const { baseCurrency, currencyMode, ratesVersion } = useData();
  const { activePalette } = useAtmosphere();
  const projection = useProjection();

  void ratesVersion;
  const refCurrency = getReferenceCurrency(baseCurrency);
  const displayRate = getDisplayRate(refCurrency, baseCurrency);

  const diff = projection.projectedCash - projection.currentCash;
  const isPositiveDelta = diff >= 0;
  const isHealthyProjected = projection.projectedCash >= 0;
  const horizonLabel = projection.targetDate
    ? formatDisplayDate(projection.targetDate)
    : `${projection.monthsAhead}mo`;

  const paletteColors = FLUX_PALETTES[activePalette]?.colors ?? FLUX_PALETTES.ocean.colors;

  const statusDotClass = !isHealthyProjected
    ? 'bg-rose-700'
    : isPositiveDelta
      ? 'bg-emerald-700'
      : 'bg-sky-700';

  const summaryPopoverBody = (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={cn('h-2 w-2 rounded-full shrink-0', statusDotClass)} aria-hidden="true" />
          <span className="text-[13px] font-semibold text-foreground tracking-[-0.01em] truncate">
            Cash runway
          </span>
        </div>
        <span className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
          {horizonLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-[#F4F3EF] px-3 py-2.5 space-y-0.5">
          <span className="block text-xs font-medium text-muted-foreground">Now</span>
          <span className="block text-[15px] font-bold tabular-nums text-foreground tracking-[-0.02em]">
            {formatCurrency(projection.currentCash, baseCurrency)}
          </span>
        </div>
        <div
          className={cn(
            'rounded-2xl px-3 py-2.5 space-y-0.5',
            isHealthyProjected ? 'bg-[#E7F8F0]' : 'bg-[#FFEBEF]',
          )}
        >
          <span className="block text-xs font-medium text-foreground/75">Projected</span>
          <span
            className={cn(
              'block text-[15px] font-bold tabular-nums tracking-[-0.02em]',
              isHealthyProjected ? 'text-emerald-800' : 'text-rose-800',
            )}
          >
            {formatCurrency(projection.projectedCash, baseCurrency)}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F3EF]/75 px-3 py-2">
        <span className="text-xs text-muted-foreground">Net change</span>
        <span
          className={cn(
            'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
            isPositiveDelta
              ? 'bg-[#E7F8F0] text-emerald-800'
              : 'bg-[#FFEBEF] text-rose-800',
          )}
        >
          {isPositiveDelta ? '+' : ''}
          {formatCurrency(diff, baseCurrency)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/45 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          1 {refCurrency} = {displayRate} {baseCurrency}
        </span>
        <span className="font-medium">
          {currencyMode === 'live' ? 'Live FX' : 'Fixed FX'}
        </span>
      </div>

      {onGoDashboard && (
        <button
          type="button"
          onClick={onGoDashboard}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#16181D] text-white px-3.5 py-2 text-xs font-semibold hover:bg-[#292D36] active:scale-[0.985] transition-[background-color,transform] duration-150 cursor-pointer"
        >
          <span>Open Dashboard</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  if (variant === 'rail') {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Budget Tracker · Now ${formatCurrency(projection.currentCash, baseCurrency)}, Projected ${formatCurrency(projection.projectedCash, baseCurrency)}`}
            title={`Now ${formatCurrency(projection.currentCash, baseCurrency)} → ${horizonLabel} ${formatCurrency(projection.projectedCash, baseCurrency)}`}
            className="group relative flex flex-col items-center justify-center gap-1 rounded-2xl w-[68px] py-2 px-1 bg-white/90 hover:bg-white shadow-[0_2px_10px_-4px_rgba(22,24,29,0.10)] active:scale-[0.985] transition-[background-color,transform,box-shadow] duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="relative inline-flex items-center justify-center">
              <FluxBrandGlyph colors={paletteColors} />
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -top-0.5 -right-1 h-2 w-2 rounded-full ring-2 ring-white',
                  statusDotClass,
                )}
              />
            </span>
            <span
              className={cn(
                'text-xs font-semibold tabular-nums leading-none tracking-[-0.02em] max-w-full truncate',
                showCompactReadout
                  ? isHealthyProjected
                    ? 'text-foreground'
                    : 'text-rose-800'
                  : 'text-muted-foreground',
              )}
            >
              {showCompactReadout ? formatCompactAmount(projection.projectedCash) : baseCurrency}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="right"
          align="start"
          sideOffset={14}
          className="w-72 rounded-3xl border-0 bg-white p-4 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.16)] ring-1 ring-black/[0.06]"
        >
          {summaryPopoverBody}
        </PopoverContent>
      </Popover>
    );
  }

  if (variant === 'dock') {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Cash summary: Now ${formatCurrency(projection.currentCash, baseCurrency)}, Projected ${formatCurrency(projection.projectedCash, baseCurrency)}`}
            title={`Now ${formatCurrency(projection.currentCash, baseCurrency)} → ${formatCurrency(projection.projectedCash, baseCurrency)}`}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F3EF] hover:bg-[#ECEAE4] active:scale-[0.985] transition-[background-color,transform] duration-150 cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FluxBrandGlyph colors={paletteColors} />
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-1 right-1 h-2 w-2 rounded-full ring-2 ring-white',
                statusDotClass,
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={12}
          className="w-72 rounded-3xl border-0 bg-white p-4 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.16)] ring-1 ring-black/[0.06]"
        >
          {summaryPopoverBody}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-3 sm:gap-4 rounded-full bg-[#F4F3EF] px-4 py-1.5 min-w-0"
      aria-label="Current and projected cash summary"
    >
      <div className="flex items-baseline gap-1.5 shrink-0">
        <span className="text-xs font-medium text-muted-foreground">Now</span>
        <span className="text-[13px] sm:text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
          {formatCurrency(projection.currentCash, baseCurrency)}
        </span>
      </div>

      <span className="h-4 w-px bg-border/70 shrink-0" aria-hidden="true" />

      <div className="flex items-baseline gap-1.5 shrink-0">
        <span className="text-xs font-medium text-muted-foreground hidden sm:inline whitespace-nowrap">
          {horizonLabel}
        </span>
        <span
          className={cn(
            'text-[13px] sm:text-sm font-semibold tabular-nums whitespace-nowrap',
            isHealthyProjected ? 'text-emerald-700' : 'text-rose-700',
          )}
        >
          {formatCurrency(projection.projectedCash, baseCurrency)}
        </span>
      </div>

      <span
        className={cn(
          'hidden md:inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap',
          isPositiveDelta
            ? 'bg-[#E7F8F0] text-emerald-800'
            : 'bg-[#FFEBEF] text-rose-800',
        )}
      >
        {isPositiveDelta ? '+' : ''}
        {formatCurrency(diff, baseCurrency)}
      </span>
    </div>
  );
}
