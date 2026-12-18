import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { useCashPreviewState } from '@/contexts/CashPreviewContext';
import { useProjection } from '@/hooks/useProjection';
import { FLUX_PALETTES } from '@/lib/oklab';
import { formatCurrency, getDisplayRate, getReferenceCurrency } from '@/lib/currency-service';
import { formatDisplayDate, cn } from '@/lib/utils';
import {
  getProjectedTone,
  PROJECTED_TONE_STYLES,
  useProjectedColorMode,
} from '@/lib/projected-color';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface CashSummaryProps {
  variant?: 'pill' | 'rail' | 'dock';
  showCompactReadout?: boolean;
  hideBaselineNet?: boolean;
  highlightedMetric?: 'current' | 'projected' | null;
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

const MONTHS_PRESETS = [1, 3, 6, 12] as const;
const WEEKDAY_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseIsoParts(iso?: string | null): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function HorizonCalendarPopover({
  horizonLabel,
  isHighlightedAmber,
  isHighlightedProjected,
  projectedDeltaPositive,
  projectionMonths,
  projectionDate,
  onSelectMonths,
  onSelectDate,
}: {
  horizonLabel: string;
  isHighlightedAmber: boolean;
  isHighlightedProjected: boolean;
  projectedDeltaPositive: boolean;
  projectionMonths: number;
  projectionDate: string | null;
  onSelectMonths: (months: number) => void;
  onSelectDate: (date: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const todayIso = useMemo(() => getTodayIso(), []);

  const initialParts = useMemo(() => {
    const fromVal = parseIsoParts(projectionDate);
    if (fromVal) return { year: fromVal.year, monthIndex: fromVal.month - 1 };
    const d = new Date();
    d.setMonth(d.getMonth() + projectionMonths);
    return { year: d.getFullYear(), monthIndex: d.getMonth() };
  }, [projectionDate, projectionMonths]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.monthIndex);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setViewYear(initialParts.year);
      setViewMonth(initialParts.monthIndex);
    }
    setOpen(nextOpen);
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const leadingBlanks = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Change projection timeframe"
          className={cn(
            'hidden sm:inline-flex items-center rounded-full px-1.5 -mx-1.5 py-0.5 -my-0.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isHighlightedAmber
              ? 'bg-amber-200/85 text-amber-950'
              : isHighlightedProjected
                ? projectedDeltaPositive
                  ? 'text-emerald-800 hover:bg-black/[0.04]'
                  : 'text-rose-800 hover:bg-black/[0.04]'
                : 'text-muted-foreground hover:text-foreground hover:bg-black/[0.05]',
          )}
        >
          {horizonLabel}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={10}
        className="w-64 rounded-3xl border-0 bg-white p-3.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.16)] ring-1 ring-black/[0.06]"
      >
        {/* Fixed-width 1 / 3 / 6 / 12 preset pill */}
        <div
          role="group"
          aria-label="Projection months"
          className="grid grid-cols-4 gap-0.5 rounded-full bg-[#F4F3EF] p-0.5 mb-3"
        >
          {MONTHS_PRESETS.map((m) => {
            const isSelected = !projectionDate && projectionMonths === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onSelectDate(null);
                  onSelectMonths(m);
                  setOpen(false);
                }}
                className={cn(
                  'h-7 rounded-full text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer',
                  isSelected
                    ? 'bg-white text-foreground shadow-[0_1px_2px_rgba(22,24,29,0.10)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {m}m
              </button>
            );
          })}
        </div>

        {/* Calendar month navigation */}
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-semibold text-foreground select-none">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Weekday headers */}
        <div className="grid grid-cols-7 gap-0.5 mb-1">
          {WEEKDAY_SHORT.map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] font-medium text-muted-foreground py-0.5 select-none"
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 gap-0.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) return <div key={`blank-${idx}`} className="h-7" />;
            const isSelected = cell.iso === projectionDate;
            const isToday = cell.iso === todayIso;
            const isDisabled = cell.iso < todayIso;
            return (
              <button
                key={cell.iso}
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  onSelectDate(cell.iso);
                  setOpen(false);
                }}
                className={cn(
                  'h-7 w-full rounded-full text-xs tabular-nums transition-colors flex items-center justify-center select-none',
                  isDisabled ? 'text-muted-foreground/30 cursor-not-allowed' : 'cursor-pointer',
                  isSelected
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : !isDisabled && 'hover:bg-accent text-foreground',
                  isToday && !isSelected && 'font-semibold underline decoration-primary/70 underline-offset-2',
                )}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {projectionDate && (
          <div className="flex items-center justify-end mt-2.5 pt-2 border-t border-border/50">
            <button
              type="button"
              onClick={() => {
                onSelectDate(null);
                setOpen(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="h-3 w-3" />
              Back to {projectionMonths} {projectionMonths === 1 ? 'month' : 'months'}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function CashSummary({
  variant = 'pill',
  showCompactReadout = false,
  hideBaselineNet = false,
  highlightedMetric = null,
  onGoDashboard,
}: CashSummaryProps) {
  const {
    baseCurrency,
    currencyMode,
    ratesVersion,
    projectionMonths,
    setProjectionMonths,
    projectionDate,
    setProjectionDate,
  } = useData();
  const { activePalette } = useAtmosphere();
  const { preview, pulse } = useCashPreviewState();
  const projection = useProjection();

  void ratesVersion;
  const refCurrency = getReferenceCurrency(baseCurrency);
  const displayRate = getDisplayRate(refCurrency, baseCurrency);

  const previewCurrentDelta = preview?.currentDelta ?? 0;
  const previewProjectedDelta = preview?.projectedDelta ?? 0;
  const hasCurrentPreview = Math.abs(previewCurrentDelta) >= 0.005;
  const hasProjectedPreview = Math.abs(previewProjectedDelta) >= 0.005;

  const pulseCurrentDelta = pulse?.currentDelta ?? 0;
  const pulseProjectedDelta = pulse?.projectedDelta ?? 0;
  const hasCurrentPulse = !hasCurrentPreview && Math.abs(pulseCurrentDelta) >= 0.005;
  const hasProjectedPulse = !hasProjectedPreview && Math.abs(pulseProjectedDelta) >= 0.005;

  const displayedCurrent = hasCurrentPreview
    ? projection.currentCash + previewCurrentDelta
    : projection.currentCash;
  const displayedProjected = hasProjectedPreview
    ? projection.projectedCash + previewProjectedDelta
    : projection.projectedCash;

  const formatSignedDelta = (amount: number) =>
    `${amount > 0 ? '+' : '−'}${formatCurrency(Math.abs(amount), baseCurrency)}`;

  const [projectedColorMode] = useProjectedColorMode();
  const diff = displayedProjected - displayedCurrent;
  const isPositiveDelta = diff >= 0;
  const projectedTone = getProjectedTone(
    displayedCurrent,
    displayedProjected,
    projectedColorMode,
  );
  const projectedStyle = PROJECTED_TONE_STYLES[projectedTone];
  const horizonLabel = projection.targetDate
    ? formatDisplayDate(projection.targetDate)
    : `${projection.monthsAhead} ${projection.monthsAhead === 1 ? 'month' : 'months'}`;

  const paletteColors = FLUX_PALETTES[activePalette]?.colors ?? FLUX_PALETTES.ocean.colors;

  const statusDotClass = projectedStyle.dotClass;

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
          <span className="block text-xs font-medium text-muted-foreground">Today</span>
          <span className="block text-[15px] font-bold tabular-nums text-foreground tracking-[-0.02em]">
            {formatCurrency(projection.currentCash, baseCurrency)}
          </span>
        </div>
        <div
          className={cn(
            'rounded-2xl px-3 py-2.5 space-y-0.5',
            projectedStyle.softBgClass,
          )}
        >
          <span className="block text-xs font-medium text-foreground/75">Projected</span>
          <span
            className={cn(
              'block text-[15px] font-bold tabular-nums tracking-[-0.02em]',
              projectedStyle.amountTextClass,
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
                  ? projectedTone === 'emerald'
                    ? 'text-foreground'
                    : projectedStyle.amountTextClass
                  : 'text-muted-foreground',
              )}
            >
              {showCompactReadout ? formatCompactAmount(displayedProjected) : baseCurrency}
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

  const isOutsideTimeframe = preview?.horizonStatus === 'outside';
  const isPartialTimeframe = preview?.horizonStatus === 'partial';

  const activeActionDelta = hasCurrentPreview
    ? { kind: 'current' as const, amount: previewCurrentDelta }
    : hasProjectedPreview
      ? { kind: 'projected' as const, amount: previewProjectedDelta }
      : hasCurrentPulse
        ? { kind: 'current' as const, amount: pulseCurrentDelta }
        : hasProjectedPulse
          ? { kind: 'projected' as const, amount: pulseProjectedDelta }
          : null;

  const currentDeltaPositive = (hasCurrentPreview ? previewCurrentDelta : pulseCurrentDelta) >= 0;

  return (
    <div className="inline-flex items-center gap-2 min-w-0">
      <div
        className={cn(
          'inline-flex items-center gap-1 rounded-full bg-[#F4F3EF] p-1 min-w-0',
          !hideBaselineNet && 'pr-2.5 sm:pr-3',
        )}
        aria-label="Current and projected cash summary"
      >
        <div
          className={cn(
            'inline-flex items-baseline gap-1.5 rounded-full px-2.5 py-1 shrink-0 transition-colors duration-150',
            hasCurrentPreview
              ? previewCurrentDelta >= 0
                ? 'bg-emerald-100/95'
                : 'bg-rose-100/95'
              : hasCurrentPulse
                ? pulseCurrentDelta >= 0
                  ? 'bg-emerald-50'
                  : 'bg-rose-50'
                : highlightedMetric === 'current'
                  ? 'bg-sky-100'
                  : 'bg-transparent',
          )}
        >
          <span
            className={cn(
              'text-xs font-medium transition-colors duration-150',
              hasCurrentPreview || hasCurrentPulse
                ? currentDeltaPositive
                  ? 'text-emerald-800'
                  : 'text-rose-800'
                : highlightedMetric === 'current'
                  ? 'text-sky-900'
                  : 'text-muted-foreground',
            )}
          >
            Today
          </span>
          <span
            className={cn(
              'text-[13px] sm:text-sm font-semibold tabular-nums whitespace-nowrap transition-colors duration-150',
              hasCurrentPreview
                ? previewCurrentDelta >= 0
                  ? 'text-emerald-800'
                  : 'text-rose-800'
                : highlightedMetric === 'current'
                  ? 'text-sky-950'
                  : 'text-foreground',
            )}
          >
            {formatCurrency(displayedCurrent, baseCurrency)}
          </span>
        </div>

        <span className="h-4 w-px bg-border/70 shrink-0" aria-hidden="true" />

        <div
          className={cn(
            'inline-flex items-baseline gap-1.5 rounded-full px-2.5 py-1 shrink-0 transition-colors duration-150',
            !isOutsideTimeframe && hasProjectedPreview
              ? previewProjectedDelta >= 0
                ? 'bg-emerald-100/95'
                : 'bg-rose-100/95'
              : !isOutsideTimeframe && hasProjectedPulse
                ? pulseProjectedDelta >= 0
                  ? 'bg-emerald-50'
                  : 'bg-rose-50'
                : highlightedMetric === 'projected'
                  ? 'bg-white'
                  : 'bg-transparent',
          )}
        >
          <HorizonCalendarPopover
            horizonLabel={horizonLabel}
            isHighlightedAmber={isOutsideTimeframe}
            isHighlightedProjected={!isOutsideTimeframe && (hasProjectedPreview || hasProjectedPulse)}
            projectedDeltaPositive={(hasProjectedPreview ? previewProjectedDelta : pulseProjectedDelta) >= 0}
            projectionMonths={projectionMonths}
            projectionDate={projectionDate}
            onSelectMonths={setProjectionMonths}
            onSelectDate={setProjectionDate}
          />
          <span
            className={cn(
              'text-[13px] sm:text-sm font-semibold tabular-nums whitespace-nowrap transition-colors duration-150',
              projectedStyle.summaryTextClass,
            )}
          >
            {formatCurrency(displayedProjected, baseCurrency)}
          </span>
        </div>

        {!hideBaselineNet && (
          <span
            className={cn(
              'hidden md:inline-flex items-center justify-center min-w-[96px] rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap transition-colors duration-150',
              activeActionDelta
                ? activeActionDelta.amount >= 0
                  ? 'bg-[#E7F8F0] text-emerald-800'
                  : 'bg-[#FFEBEF] text-rose-800'
                : isPositiveDelta
                  ? 'bg-[#E7F8F0] text-emerald-800'
                  : 'bg-[#FFEBEF] text-rose-800',
            )}
          >
            {activeActionDelta
              ? formatSignedDelta(activeActionDelta.amount)
              : `${isPositiveDelta ? '+' : ''}${formatCurrency(diff, baseCurrency)}`}
          </span>
        )}
      </div>

      {hideBaselineNet && isOutsideTimeframe && (
        <span className="hidden md:inline-flex items-center rounded-full bg-amber-100/95 px-2.5 py-1 text-xs font-semibold text-amber-900 shrink-0 whitespace-nowrap">
          No changes in this timeframe
        </span>
      )}

      {hideBaselineNet && !isOutsideTimeframe && activeActionDelta && (
        <span
          className={cn(
            'hidden md:inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums shrink-0 whitespace-nowrap',
            activeActionDelta.amount >= 0
              ? 'bg-[#E7F8F0] text-emerald-800'
              : 'bg-[#FFEBEF] text-rose-800',
          )}
        >
          {formatSignedDelta(activeActionDelta.amount)}
        </span>
      )}

      {hideBaselineNet && isPartialTimeframe && (
        <span className="hidden lg:inline-flex items-center rounded-full bg-amber-100/95 px-2.5 py-1 text-xs font-medium text-amber-900 shrink-0 whitespace-nowrap">
          Some items outside this timeframe
        </span>
      )}
    </div>
  );
}
