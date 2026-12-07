import { useCallback, useMemo } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { resolveRange } from '@/hooks/useCashflowSeries';
import type { AnalyticsFilters, RangePreset } from '@/lib/analytics/types';
import type { Granularity } from '@/lib/analytics/buckets';
import { TimelineControls } from './TimelineControls';

const INCLUDE_KEYS: Array<{
  key: keyof AnalyticsFilters['include'];
  label: string;
  dot: string;
}> = [
  { key: 'expense', label: 'Expenses', dot: 'bg-red-500' },
  { key: 'revenue', label: 'Revenues', dot: 'bg-emerald-500' },
  { key: 'investment', label: 'Investments', dot: 'bg-amber-500' },
  { key: 'projects', label: 'Projects', dot: 'bg-purple-500' },
  { key: 'recurring', label: 'Recurring', dot: 'bg-blue-500' },
  { key: 'ignored', label: 'Ignored', dot: 'bg-zinc-400' },
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface Props {
  filters: AnalyticsFilters;
  onChange: (next: AnalyticsFilters) => void;
  embedded?: boolean;
}

export function ControlBar({ filters, onChange, embedded = false }: Props) {
  const hasCustom = Boolean(filters.customFrom) || Boolean(filters.customTo);

  const resolved = useMemo(() => {
    const r = resolveRange(filters);
    return { fromIso: toIsoDate(r.from), toIso: toIsoDate(r.to) };
  }, [filters]);

  const setPreset = useCallback((p: RangePreset) => {
    onChange({
      ...filters,
      preset: p,
      customFrom: null,
    });
  }, [filters, onChange]);

  const setGranularity = useCallback((g: Granularity) => {
    onChange({ ...filters, granularity: g });
  }, [filters, onChange]);

  const setProjMonths = useCallback((m: number) => {
    onChange({
      ...filters,
      preset: filters.preset === 'CUSTOM' ? '6M' : filters.preset,
      projectionMonths: m,
      customTo: null,
    });
  }, [filters, onChange]);

  const toggleInclude = useCallback((key: keyof AnalyticsFilters['include']) => {
    onChange({
      ...filters,
      include: { ...filters.include, [key]: !filters.include[key] },
    });
  }, [filters, onChange]);

  const toggleCustom = useCallback(() => {
    if (hasCustom) {
      onChange({
        ...filters,
        preset: filters.preset === 'CUSTOM' ? '6M' : filters.preset,
        customFrom: null,
        customTo: null,
      });
    } else {
      onChange({
        ...filters,
        preset: filters.preset === 'CUSTOM' ? '6M' : filters.preset,
        customFrom: resolved.fromIso,
        customTo: resolved.toIso,
      });
    }
  }, [hasCustom, filters, onChange, resolved]);

  const setCustomFrom = useCallback((val: string) => {
    onChange({ ...filters, customFrom: val || null });
  }, [filters, onChange]);

  const setCustomTo = useCallback((val: string) => {
    onChange({ ...filters, customTo: val || null });
  }, [filters, onChange]);

  return (
    <div
      className={cn(
        embedded
          ? 'mb-5 pb-4 border-b border-border/50'
          : 'sticky top-14 z-30 -mx-4 px-4 py-3 bg-background/85 backdrop-blur-md border-b border-border/50',
      )}
    >
      <div className="flex flex-col gap-2.5">
        <TimelineControls
          granularity={filters.granularity}
          onGranularityChange={setGranularity}
          preset={filters.preset}
          onPresetChange={setPreset}
          customFrom={filters.customFrom}
          customTo={filters.customTo}
          resolvedFromIso={resolved.fromIso}
          resolvedToIso={resolved.toIso}
          onToggleCustom={toggleCustom}
          onCustomFromChange={setCustomFrom}
          onCustomToChange={setCustomTo}
          projectionMonths={filters.projectionMonths}
          onProjectionMonthsChange={setProjMonths}
          align="center"
        />

        {/* Row 2: Visibility pills */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground/75 mr-1 select-none">
            Visible
          </span>
          {INCLUDE_KEYS.map(({ key, label, dot }) => {
            const on = filters.include[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                title={on ? `Click to hide ${label.toLowerCase()}` : `Click to show ${label.toLowerCase()}`}
                onClick={() => toggleInclude(key)}
                className={cn(
                  'group inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-all cursor-pointer',
                  on
                    ? 'bg-card border-border/70 text-foreground hover:bg-muted/50'
                    : 'bg-transparent border-dashed border-border/60 text-muted-foreground/55 line-through decoration-muted-foreground/50 hover:text-muted-foreground hover:border-border',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full transition-opacity',
                    dot,
                    on ? 'opacity-100' : 'opacity-25',
                  )}
                />
                <span>{label}</span>
                {on ? (
                  <Eye className="h-3 w-3 text-muted-foreground/55 group-hover:text-foreground transition-colors" />
                ) : (
                  <EyeOff className="h-3 w-3 text-muted-foreground/55 group-hover:text-muted-foreground transition-colors" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
