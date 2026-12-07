import { CalendarRange } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RangePreset } from '@/lib/analytics/types';
import type { Granularity } from '@/lib/analytics/buckets';

const PAST_PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'YTD', label: 'YTD' },
  { id: '1Y', label: '1Y' },
  { id: '6M', label: '6M' },
  { id: '3M', label: '3M' },
  { id: '1M', label: '1M' },
];

const FORECAST_OPTIONS: { months: number; label: string }[] = [
  { months: 0, label: 'Off' },
  { months: 1, label: '1M' },
  { months: 3, label: '3M' },
  { months: 6, label: '6M' },
  { months: 12, label: '1Y' },
  { months: 24, label: '2Y' },
];

const GRANULARITIES: { id: Granularity; label: string; title: string }[] = [
  { id: 'daily', label: 'D', title: 'Daily buckets' },
  { id: 'weekly', label: 'W', title: 'Weekly buckets' },
  { id: 'monthly', label: 'M', title: 'Monthly buckets' },
];

interface TimelineControlsProps {
  granularity: Granularity;
  onGranularityChange: (g: Granularity) => void;
  preset: RangePreset | 'CUSTOM';
  onPresetChange: (p: RangePreset) => void;
  customFrom: string | null;
  customTo: string | null;
  resolvedFromIso: string;
  resolvedToIso: string;
  onToggleCustom: () => void;
  onCustomFromChange: (val: string) => void;
  onCustomToChange: (val: string) => void;
  maxDateIso?: string;
  /** Optional forecast controls (when omitted, renders past-only bar) */
  projectionMonths?: number;
  onProjectionMonthsChange?: (months: number) => void;
  align?: 'start' | 'center';
}

export function TimelineControls({
  granularity,
  onGranularityChange,
  preset,
  onPresetChange,
  customFrom,
  customTo,
  resolvedFromIso,
  resolvedToIso,
  onToggleCustom,
  onCustomFromChange,
  onCustomToChange,
  maxDateIso,
  projectionMonths,
  onProjectionMonthsChange,
  align = 'start',
}: TimelineControlsProps) {
  const hasForecast = projectionMonths !== undefined && onProjectionMonthsChange !== undefined;
  const hasCustomFrom = Boolean(customFrom);
  const hasCustomTo = Boolean(customTo);
  const hasCustom = hasCustomFrom || hasCustomTo;

  return (
    <div className={cn('flex flex-wrap items-center gap-2', align === 'center' && 'justify-center')}>
      {/* Granularity D / W / M */}
      <div
        className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5 shrink-0"
        role="group"
        aria-label="Bucket granularity"
      >
        {GRANULARITIES.map((g) => {
          const active = granularity === g.id;
          return (
            <button
              key={g.id}
              type="button"
              title={g.title}
              aria-pressed={active}
              onClick={() => onGranularityChange(g.id)}
              className={cn(
                'w-7 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                active
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {g.label}
            </button>
          );
        })}
      </div>

      {/* Unified Timeline Bar */}
      <div className="inline-flex items-stretch rounded-xl border border-border/60 bg-card/80 overflow-x-auto max-w-full">
        {/* Past segment */}
        <div
          className={cn(
            'inline-flex items-center gap-0.5 py-1 pl-1 pr-2',
            !hasForecast && 'border-r border-border/60',
          )}
          role="group"
          aria-label="Historical range"
        >
          <span className="text-[11px] font-medium text-muted-foreground/75 pl-2 pr-1.5 select-none">
            Past
          </span>
          {PAST_PRESETS.map((p) => {
            const active = hasForecast ? !hasCustomFrom && preset === p.id : !hasCustom && preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPresetChange(p.id)}
                className={cn(
                  'px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  active
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/70',
                )}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Optional Forecast segment */}
        {hasForecast && (
          <div
            className="inline-flex items-center gap-0.5 py-1 pl-2 pr-1.5 border-l border-l-blue-500/35 dark:border-l-blue-400/35 border-r border-r-border/60 rounded-r-xl bg-blue-500/[0.06] dark:bg-blue-400/[0.08]"
            role="group"
            aria-label="Forecast horizon"
          >
            {FORECAST_OPTIONS.map((opt) => {
              const active = !hasCustomTo && projectionMonths === opt.months;
              return (
                <button
                  key={opt.months}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onProjectionMonthsChange(opt.months)}
                  className={cn(
                    'px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                    active
                      ? opt.months === 0
                        ? 'bg-foreground/85 text-background'
                        : 'bg-blue-600 text-white'
                      : 'text-muted-foreground hover:text-foreground hover:bg-blue-500/10',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
            <span className="text-[11px] font-medium text-blue-600/80 dark:text-blue-400/80 pl-1.5 pr-1.5 select-none">
              Forecast
            </span>
          </div>
        )}

        {/* Inline expanding Custom date range pill */}
        <div className="inline-flex items-center p-1 shrink-0">
          <div
            className={cn(
              'inline-flex items-center rounded-md transition-colors duration-300 ease-out shrink-0',
              hasCustom
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70',
            )}
          >
            <button
              type="button"
              onClick={onToggleCustom}
              title={hasCustom ? 'Close custom dates and restore previous range' : 'Set custom date range'}
              aria-label={hasCustom ? 'Close custom dates and restore previous range' : 'Set custom date range'}
              aria-pressed={hasCustom}
              className={cn(
                'inline-flex items-center justify-center h-7 w-7 rounded-md shrink-0 transition-colors cursor-pointer',
                hasCustom ? 'text-background hover:bg-background/15' : 'text-inherit',
              )}
            >
              <CalendarRange className="h-3.5 w-3.5" />
            </button>

            <div
              className={cn(
                'grid transition-[grid-template-columns,opacity] duration-300 ease-out',
                hasCustom
                  ? 'grid-cols-[1fr] opacity-100'
                  : 'grid-cols-[0fr] opacity-0 pointer-events-none',
              )}
              aria-hidden={!hasCustom}
            >
              <div className="overflow-hidden">
                <div className="inline-flex items-center gap-1 pl-0.5 pr-2 whitespace-nowrap">
                  <input
                    type="date"
                    max={maxDateIso}
                    aria-label="Custom start date"
                    tabIndex={hasCustom ? 0 : -1}
                    className={cn(
                      'h-7 text-xs w-auto bg-transparent border-0 px-1 rounded outline-none focus-visible:ring-1 focus-visible:ring-background/50 [color-scheme:dark] dark:[color-scheme:light] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-85 hover:[&::-webkit-calendar-picker-indicator]:opacity-100 transition-opacity',
                      hasCustomFrom ? 'text-background font-medium' : 'text-background/55',
                    )}
                    value={customFrom ?? resolvedFromIso}
                    onChange={(e) => onCustomFromChange(e.target.value)}
                  />
                  <span className="text-xs text-background/60 select-none">→</span>
                  <input
                    type="date"
                    max={maxDateIso}
                    aria-label="Custom end date"
                    tabIndex={hasCustom ? 0 : -1}
                    className={cn(
                      'h-7 text-xs w-auto bg-transparent border-0 px-1 rounded outline-none focus-visible:ring-1 focus-visible:ring-background/50 [color-scheme:dark] dark:[color-scheme:light] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-85 hover:[&::-webkit-calendar-picker-indicator]:opacity-100 transition-opacity',
                      hasCustomTo ? 'text-background font-medium' : 'text-background/55',
                    )}
                    value={customTo ?? resolvedToIso}
                    onChange={(e) => onCustomToChange(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
