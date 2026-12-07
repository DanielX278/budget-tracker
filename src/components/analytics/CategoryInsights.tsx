import { useCallback, useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import {
  ChevronDown, ChevronRight, ChevronUp, TrendingUp, TrendingDown,
  X, BarChart3, Table2, Crosshair,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SwitchPill } from '@/components/ui/switch';
import { CHART } from '@/lib/analytics/chartColors';
import { ChartTooltip, type ExtraTooltipRow } from './ChartTooltip';
import { TimelineControls } from './TimelineControls';
import { formatCompact, type Granularity } from '@/lib/analytics/buckets';
import { formatCurrency } from '@/lib/currency-service';
import { cn } from '@/lib/utils';
import { useData } from '@/contexts/DataContext';
import { getCategoryMeta } from '@/lib/categories';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { resolveRange } from '@/hooks/useCashflowSeries';
import type { UseCategoryAggregatesResult, CategoryTotal } from '@/hooks/useCategoryAggregates';
import type { AnalyticsFilters, RangePreset } from '@/lib/analytics/types';

export interface CategoryInsightsFilterState {
  preset: RangePreset;
  customFrom: string | null;
  customTo: string | null;
  granularity: Granularity;
  showProjects: boolean;
  showUncategorised: boolean;
  paidOnly: boolean;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface Props {
  data: UseCategoryAggregatesResult;
  filters: CategoryInsightsFilterState;
  onFiltersChange: (next: CategoryInsightsFilterState) => void;
  onCategoryClick?: (category: string) => void;
  onPeriodClick?: (bucketDate: string, bucketLabel: string, focusedCategory?: string | null) => void;
}

export function CategoryInsights({
  data,
  filters,
  onFiltersChange,
  onCategoryClick,
  onPeriodClick,
}: Props) {
  const { categories, projects, baseCurrency } = useData();
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [focusedCat, setFocusedCat] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const hasCustomFrom = Boolean(filters.customFrom);
  const hasCustomTo = Boolean(filters.customTo);
  const hasCustom = hasCustomFrom || hasCustomTo;

  const resolved = useMemo(() => {
    const r = resolveRange({
      preset: filters.preset,
      customFrom: filters.customFrom,
      customTo: filters.customTo,
      granularity: filters.granularity,
      projectionMonths: 0,
    } as AnalyticsFilters);
    const today = new Date();
    const clampedTo = r.to > today ? today : r.to;
    return { fromIso: toIsoDate(r.from), toIso: toIsoDate(clampedTo) };
  }, [filters.preset, filters.customFrom, filters.customTo, filters.granularity]);

  const setPreset = useCallback((p: RangePreset) => {
    onFiltersChange({
      ...filters,
      preset: p,
      customFrom: null,
      customTo: null,
    });
  }, [filters, onFiltersChange]);

  const setGranularity = useCallback((g: Granularity) => {
    onFiltersChange({ ...filters, granularity: g });
  }, [filters, onFiltersChange]);

  const toggleShowProjects = useCallback(() => {
    onFiltersChange({ ...filters, showProjects: !filters.showProjects });
  }, [filters, onFiltersChange]);

  const toggleShowUncategorised = useCallback(() => {
    onFiltersChange({ ...filters, showUncategorised: !filters.showUncategorised });
  }, [filters, onFiltersChange]);

  const togglePaidOnly = useCallback(() => {
    onFiltersChange({ ...filters, paidOnly: !filters.paidOnly });
  }, [filters, onFiltersChange]);

  const toggleCustom = useCallback(() => {
    if (hasCustom) {
      onFiltersChange({
        ...filters,
        customFrom: null,
        customTo: null,
      });
    } else {
      onFiltersChange({
        ...filters,
        customFrom: resolved.fromIso,
        customTo: resolved.toIso,
      });
    }
  }, [hasCustom, filters, onFiltersChange, resolved]);

  const setCustomFrom = useCallback((val: string) => {
    const clamped = val && val > todayIso ? todayIso : (val || null);
    onFiltersChange({
      ...filters,
      customFrom: clamped,
    });
  }, [filters, onFiltersChange, todayIso]);

  const setCustomTo = useCallback((val: string) => {
    const clamped = val && val > todayIso ? todayIso : (val || null);
    onFiltersChange({
      ...filters,
      customTo: clamped,
    });
  }, [filters, onFiltersChange, todayIso]);

  const ranked = data.totals;
  const colorMap = useMemo(() => {
    const m = new Map<string, string>();
    const allKeys = new Set([
      ...ranked.map(t => t.category),
      ...data.topCategories,
      'Other',
      'Uncategorised',
      'Uncategorized',
    ]);

    const projectNames = new Set(projects.map(p => p.name.trim().toLowerCase()));

    allKeys.forEach((catName) => {
      const lower = catName.toLowerCase();
      if (lower === 'uncategorised' || lower === 'uncategorized' || lower === 'other') {
        m.set(catName, '#64748b');
      } else if (projectNames.has(lower)) {
        m.set(catName, 'var(--foreground)');
      } else {
        const meta = getCategoryMeta(catName, categories, projects);
        m.set(catName, meta.color);
      }
    });
    return m;
  }, [ranked, data.topCategories, categories, projects]);

  const top = ranked.slice(0, 8);
  const remaining = ranked.slice(8);
  const max = top[0]?.total ?? 0;

  const seriesKeys = useMemo(
    () =>
      [...data.topCategories, 'Other'].filter(k =>
        data.timeseries.some(p => typeof p[k] === 'number' && (p[k] as number) > 0),
      ),
    [data.topCategories, data.timeseries],
  );

  // If the user switched ranges and the focused category no longer exists in seriesKeys, ignore it
  const activeFocus = focusedCat && seriesKeys.includes(focusedCat) ? focusedCat : null;
  const displayedKeys = activeFocus ? [activeFocus] : seriesKeys;

  const toggleFocus = useCallback((cat: string) => {
    setFocusedCat(prev => (prev === cat ? null : cat));
  }, []);

  const periodExtraRows = useMemo(() => {
    return (row: Record<string, unknown>): ExtraTooltipRow[] => {
      if (activeFocus) return [];
      let total = 0;
      for (const k of seriesKeys) {
        const v = row[k];
        if (typeof v === 'number') total += v;
      }
      if (total <= 0) return [];
      return [
        {
          label: 'Period total',
          value: formatCurrency(total, baseCurrency),
          separatorAbove: true,
        },
      ];
    };
  }, [activeFocus, seriesKeys, baseCurrency]);

  const renderCategoryRow = (cat: CategoryTotal) => {
    const color = colorMap.get(cat.category) ?? CHART.cash;
    const widthPct = max > 0 ? (cat.total / max) * 100 : 0;
    const Delta = cat.deltaPct > 0 ? TrendingUp : TrendingDown;
    const deltaColor = cat.deltaPct > 0
      ? 'text-red-600 dark:text-red-400'
      : cat.deltaPct < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground';

    // Map row to its chart series key (either itself or 'Other' if outside topCategories)
    const chartKey = seriesKeys.includes(cat.category)
      ? cat.category
      : seriesKeys.includes('Other')
        ? 'Other'
        : null;
    const isFocused = activeFocus !== null && activeFocus === chartKey;
    const isDimmed = (hoveredCat !== null && chartKey !== hoveredCat)
      || (activeFocus !== null && chartKey !== activeFocus);

    return (
      <div
        key={cat.category}
        onMouseEnter={() => chartKey && setHoveredCat(chartKey)}
        onMouseLeave={() => setHoveredCat(null)}
        className={cn(
          'flex items-center gap-1.5 group transition-opacity rounded-md',
          isDimmed && 'opacity-50',
        )}
      >
        <button
          type="button"
          onClick={() => onCategoryClick?.(cat.category)}
          onFocus={() => chartKey && setHoveredCat(chartKey)}
          onBlur={() => setHoveredCat(null)}
          className="flex-1 min-w-0 text-left cursor-pointer rounded-md py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <CategoryIcon name={cat.category} className="h-3.5 w-3.5 shrink-0" style={{ color }} />
              <span className="text-sm font-medium truncate group-hover:underline">{cat.category}</span>
              {cat.prevTotal > 0 && Math.abs(cat.deltaPct) >= 0.5 && (
                <span className={cn('inline-flex items-center gap-0.5 text-[10px] font-medium tabular-nums', deltaColor)}>
                  <Delta className="h-3 w-3" aria-hidden="true" />
                  {cat.deltaPct > 0 ? '+' : '-'}
                  {Math.abs(cat.deltaPct).toFixed(0)}%
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-semibold tabular-nums">{formatCurrency(cat.total, baseCurrency)}</span>
              <span className="text-xs text-muted-foreground tabular-nums w-12 text-right">
                {(cat.share * 100).toFixed(1)}%
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
            </div>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${widthPct}%`,
                backgroundColor: color,
              }}
            />
          </div>
        </button>

        {chartKey && (
          <button
            type="button"
            aria-pressed={isFocused}
            aria-label={isFocused ? `Clear chart focus on ${cat.category}` : `Isolate ${cat.category} in Over time chart`}
            title={isFocused ? `Clear focus` : `Isolate ${cat.category} in chart below`}
            onClick={() => toggleFocus(chartKey)}
            className={cn(
              'inline-flex items-center justify-center h-6 w-6 rounded-md shrink-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isFocused
                ? 'bg-foreground text-background opacity-100'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
            )}
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle>Category insights</CardTitle>
            <CardDescription>
              Where your money went. Click a category to inspect transactions, or isolate it in the chart below.
            </CardDescription>
          </div>

          {/* Show / Hide toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <SwitchPill
              label="Paid only"
              checked={filters.paidOnly}
              onCheckedChange={togglePaidOnly}
              title={filters.paidOnly ? 'Showing paid transactions only' : 'Showing both paid and unpaid transactions'}
            />
            <SwitchPill
              label="Include projects"
              checked={filters.showProjects}
              onCheckedChange={toggleShowProjects}
            />
            <SwitchPill
              label="Include uncategorized"
              checked={filters.showUncategorised}
              onCheckedChange={toggleShowUncategorised}
            />
          </div>
        </div>

        {/* Dedicated past-only timeframe selector */}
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
          maxDateIso={todayIso}
        />
      </CardHeader>

      <CardContent>
        {data.totals.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No categorized expenses in this range.
          </div>
        ) : (
          <>
            {/* Ranked categories list */}
            <div className="space-y-2">
              {top.map(renderCategoryRow)}

              {remaining.length > 0 && showAllCategories && (
                <div className="space-y-2 pt-1">
                  {remaining.map(renderCategoryRow)}
                </div>
              )}

              {remaining.length > 0 && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    aria-expanded={showAllCategories}
                    onClick={() => setShowAllCategories(prev => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                  >
                    {showAllCategories ? (
                      <>
                        <span>Hide {remaining.length} categor{remaining.length === 1 ? 'y' : 'ies'}</span>
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        <span>+ {remaining.length} more categor{remaining.length === 1 ? 'y' : 'ies'}</span>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Over time stacked bar chart (0-based, discrete buckets, spotlighting & isolation) */}
            {seriesKeys.length > 0 && data.timeseries.length > 0 && (
              <div className="mt-6 pt-5 border-t space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                      Over time
                    </span>
                    {activeFocus ? (
                      <button
                        type="button"
                        onClick={() => setFocusedCat(null)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background px-2.5 py-0.5 text-[11px] font-medium cursor-pointer hover:opacity-90 transition-opacity"
                      >
                        <span>Isolated: {activeFocus}</span>
                        <X className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground/80">
                        Click a legend chip to isolate, or a bar to inspect that period
                      </span>
                    )}
                  </div>

                  {/* Chart / Table toggle */}
                  <div
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5"
                    role="group"
                    aria-label="Category over time display mode"
                  >
                    <button
                      type="button"
                      aria-pressed={viewMode === 'chart'}
                      aria-label="Chart view"
                      title="Chart view"
                      onClick={() => setViewMode('chart')}
                      className={cn(
                        'inline-flex items-center justify-center h-6 w-7 rounded-md transition-colors cursor-pointer',
                        viewMode === 'chart'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'table'}
                      aria-label="Table view"
                      title="Table view (keyboard & screen-reader accessible)"
                      onClick={() => setViewMode('table')}
                      className={cn(
                        'inline-flex items-center justify-center h-6 w-7 rounded-md transition-colors cursor-pointer',
                        viewMode === 'table'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {viewMode === 'table' ? (
                  <div className="overflow-x-auto rounded-lg border border-border/60">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40 text-muted-foreground text-left">
                          <th className="py-2 px-3 font-medium">Period</th>
                          {displayedKeys.map(k => (
                            <th key={k} className="py-2 px-2.5 font-medium text-right whitespace-nowrap">
                              {k}
                            </th>
                          ))}
                          {!activeFocus && (
                            <th className="py-2 px-3 font-medium text-right">Total</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 tabular-nums">
                        {data.timeseries.map((pt) => {
                          let rowTotal = 0;
                          for (const k of displayedKeys) {
                            const v = pt[k];
                            if (typeof v === 'number') rowTotal += v;
                          }
                          return (
                            <tr
                              key={pt.date}
                              tabIndex={0}
                              role="button"
                              onClick={() => onPeriodClick?.(pt.date, pt.label, activeFocus)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onPeriodClick?.(pt.date, pt.label, activeFocus);
                                }
                              }}
                              className="hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none cursor-pointer transition-colors"
                            >
                              <td className="py-2 px-3 font-medium whitespace-nowrap">{pt.label}</td>
                              {displayedKeys.map(k => {
                                const v = typeof pt[k] === 'number' ? (pt[k] as number) : 0;
                                return (
                                  <td key={k} className="py-2 px-2.5 text-right text-muted-foreground">
                                    {v > 0 ? formatCurrency(v, baseCurrency) : '—'}
                                  </td>
                                );
                              })}
                              {!activeFocus && (
                                <td className="py-2 px-3 text-right font-semibold">
                                  {rowTotal > 0 ? formatCurrency(rowTotal, baseCurrency) : '—'}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div
                    className="h-[280px] cursor-pointer"
                    role="region"
                    aria-label={`Spending by category over ${data.timeseries.length} periods in ${baseCurrency}. Click any bar to inspect transactions, or switch to Table view for keyboard navigation.`}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.timeseries}
                        margin={{ top: 10, right: 16, left: 4, bottom: 0 }}
                        onClick={(e) => {
                          const idx = typeof e?.activeTooltipIndex === 'number'
                            ? e.activeTooltipIndex
                            : Number(e?.activeTooltipIndex);
                          if (Number.isInteger(idx) && idx >= 0 && idx < data.timeseries.length) {
                            const pt = data.timeseries[idx];
                            onPeriodClick?.(pt.date, pt.label, activeFocus);
                          }
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} opacity={0.35} vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke={CHART.axis}
                          tick={{ fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          stroke={CHART.axis}
                          tick={{ fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => formatCompact(v)}
                          width={48}
                          domain={[0, 'auto']}
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--muted)', opacity: 0.35 }}
                          content={
                            <ChartTooltip
                              extraRows={periodExtraRows}
                              footer={
                                activeFocus
                                  ? `Click bar to inspect ${activeFocus} in this period`
                                  : 'Click bar to inspect this period'
                              }
                            />
                          }
                        />
                        {displayedKeys.map((k, idx) => {
                          const color = colorMap.get(k) ?? CHART.cash;
                          const isTopBar = idx === displayedKeys.length - 1;
                          const dimmed = !activeFocus && hoveredCat !== null && hoveredCat !== k;
                          return (
                            <Bar
                              key={k}
                              dataKey={k}
                              name={k}
                              stackId="cat"
                              fill={color}
                              fillOpacity={dimmed ? 0.18 : 0.92}
                              maxBarSize={36}
                              radius={isTopBar ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                              isAnimationActive={false}
                            />
                          );
                        })}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Interactive Legend: hover to spotlight, click to isolate */}
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Filter or spotlight categories in chart"
                >
                  {seriesKeys.map(k => {
                    const isIsolated = activeFocus === k;
                    const isDimmed = (activeFocus !== null && !isIsolated)
                      || (hoveredCat !== null && hoveredCat !== k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={isIsolated}
                        onMouseEnter={() => setHoveredCat(k)}
                        onMouseLeave={() => setHoveredCat(null)}
                        onFocus={() => setHoveredCat(k)}
                        onBlur={() => setHoveredCat(null)}
                        onClick={() => toggleFocus(k)}
                        title={isIsolated ? `Click to show all categories` : `Click to isolate ${k}`}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isIsolated
                            ? 'bg-foreground text-background border-foreground font-medium'
                            : isDimmed
                              ? 'border-border/50 opacity-45 hover:opacity-100'
                              : 'border-border/70 bg-card hover:bg-muted/60',
                        )}
                      >
                        <CategoryIcon
                          name={k}
                          className="h-3 w-3 shrink-0"
                          style={{ color: isIsolated ? 'currentColor' : (colorMap.get(k) ?? CHART.cash) }}
                        />
                        <span>{k}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
