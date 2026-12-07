import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { Repeat, Calendar, X, ArrowUpRight, ArrowDownRight, TrendingUp, FolderKanban } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CHART, colorForType } from '@/lib/analytics/chartColors';
import { ChartTooltip, type ExtraTooltipRow } from './ChartTooltip';
import { formatCompact, startOfMonth } from '@/lib/analytics/buckets';
import { getUnfulfilledRecurringOccurrences } from '@/lib/recurring-matcher';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import type { Currency, TransactionType } from '@/lib/types';
import { cn } from '@/lib/utils';

const HEATMAP_DAYS = 90;
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface RecurringDayItem {
  id: string;
  description: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  amountInBase: number;
}

interface ProjectRange {
  id: string;
  name: string;
  startDate: string; // inclusive YYYY-MM-DD
  endDate: string;   // inclusive YYYY-MM-DD
}

interface WeekProjectSegment {
  projectId: string;
  projectName: string;
  startRow: number; // 0..6
  endRow: number;   // 0..6
  hasTop: boolean;
  hasBottom: boolean;
}

interface HeatmapDay {
  date: string;
  dateObj: Date;
  dayNum: number;
  monthIdx: number;
  dayOffset: number;
  revenue: number;
  expense: number;
  investment: number;
  magnitude: number;
  net: number;
  items: RecurringDayItem[];
  projects: ProjectRange[];
}

function normalizeIsoDate(iso?: string): string | null {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function relativeDayLabel(dayOffset: number): string {
  if (dayOffset === 0) return 'Today';
  if (dayOffset === 1) return 'Tomorrow';
  return `In ${dayOffset}d`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function RecurringSection() {
  const { recurringTransactions, transactions, projects, baseCurrency, ratesVersion } = useData();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [listHighlightDate, setListHighlightDate] = useState<string | null>(null);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);

  const { heatmap, dayLookup, upcoming, totals90, monthly, todayKey, activeProjectRanges } = useMemo(() => {
    void ratesVersion;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const horizon = new Date(today);
    horizon.setDate(horizon.getDate() + HEATMAP_DAYS - 1);
    const todayIso = localDateKey(today);
    const horizonIso = localDateKey(horizon);

    const activeProjectRanges: ProjectRange[] = [];
    for (const p of projects) {
      if (p.archived || p.ignored) continue;
      const rawStart = normalizeIsoDate(p.startDate);
      const rawEnd = normalizeIsoDate(p.endDate);
      if (!rawStart && !rawEnd) continue;
      const a = rawStart ?? rawEnd!;
      const b = rawEnd ?? rawStart!;
      const [startDate, endDate] = a <= b ? [a, b] : [b, a];
      if (endDate < todayIso || startDate > horizonIso) continue;
      activeProjectRanges.push({ id: p.id, name: p.name, startDate, endDate });
    }

    // Build per-day map for next 90 days using local calendar dates
    const dayMap: Map<string, Omit<HeatmapDay, 'magnitude' | 'net'>> = new Map();
    const cur = new Date(today);
    for (let offset = 0; offset < HEATMAP_DAYS; offset++) {
      const k = localDateKey(cur);
      dayMap.set(k, {
        date: k,
        dateObj: new Date(cur),
        dayNum: cur.getDate(),
        monthIdx: cur.getMonth(),
        dayOffset: offset,
        revenue: 0,
        expense: 0,
        investment: 0,
        items: [],
        projects: activeProjectRanges.filter((pr) => k >= pr.startDate && k <= pr.endDate),
      });
      cur.setDate(cur.getDate() + 1);
    }

    // Build per-month map for next 6 months
    const monthMap: Map<string, { revenue: number; expense: number; investment: number; label: string }> = new Map();
    const monthHorizon = new Date(today);
    monthHorizon.setMonth(monthHorizon.getMonth() + 6);
    const monthCur = startOfMonth(today);
    while (monthCur <= monthHorizon) {
      const k = monthKey(monthCur);
      monthMap.set(k, {
        revenue: 0,
        expense: 0,
        investment: 0,
        label: monthCur.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }),
      });
      monthCur.setMonth(monthCur.getMonth() + 1);
    }

    for (const rt of recurringTransactions) {
      if (rt.ignored || rt.isEstimate) continue;
      const inBase = convertCurrency(rt.amount, rt.currency, baseCurrency);

      // Day-level heatmap (skip occurrences already fulfilled by linked paid transactions)
      for (const occ of getUnfulfilledRecurringOccurrences(rt, transactions, today, horizon)) {
        const k = localDateKey(occ);
        const day = dayMap.get(k);
        if (day) {
          if (rt.type === 'revenue') day.revenue += inBase;
          else if (rt.type === 'expense') day.expense += inBase;
          else day.investment += inBase;
          day.items.push({
            id: rt.id,
            description: rt.description,
            type: rt.type,
            amount: rt.amount,
            currency: rt.currency,
            amountInBase: inBase,
          });
        }
      }

      // Month chart
      for (const occ of getUnfulfilledRecurringOccurrences(rt, transactions, today, monthHorizon)) {
        const k = localDateKey(occ);
        if (k < localDateKey(today)) continue;
        const mKey = k.slice(0, 7);
        const m = monthMap.get(mKey);
        if (m) {
          if (rt.type === 'revenue') m.revenue += inBase;
          else if (rt.type === 'expense') m.expense += inBase;
          else m.investment += inBase;
        }
      }
    }

    let revTotal = 0;
    let expTotal = 0;
    let invTotal = 0;
    let activeDays = 0;

    const heatmap: HeatmapDay[] = [];
    const dayLookup = new Map<string, HeatmapDay>();
    const upcoming: Array<RecurringDayItem & { key: string; date: string; dateObj: Date; dayOffset: number }> = [];

    for (const v of dayMap.values()) {
      v.items.sort((a, b) => b.amountInBase - a.amountInBase);
      const entry: HeatmapDay = {
        ...v,
        magnitude: v.expense + v.investment + v.revenue,
        net: v.revenue - v.expense - v.investment,
      };
      heatmap.push(entry);
      dayLookup.set(entry.date, entry);

      revTotal += v.revenue;
      expTotal += v.expense;
      invTotal += v.investment;
      if (v.items.length > 0) {
        activeDays++;
        for (let idx = 0; idx < v.items.length; idx++) {
          const it = v.items[idx];
          upcoming.push({
            ...it,
            key: `${entry.date}-${it.id}-${idx}`,
            date: entry.date,
            dateObj: entry.dateObj,
            dayOffset: entry.dayOffset,
          });
        }
      }
    }

    const monthly = Array.from(monthMap.entries()).map(([date, v]) => ({
      date,
      label: v.label,
      revenue: v.revenue,
      expense: -v.expense,
      investment: -v.investment,
      net: v.revenue - v.expense - v.investment,
    }));

    return {
      heatmap,
      dayLookup,
      upcoming,
      totals90: {
        revenue: revTotal,
        expense: expTotal,
        investment: invTotal,
        net: revTotal - expTotal - invTotal,
        activeDays,
      },
      monthly,
      todayKey: todayIso,
      activeProjectRanges,
    };
  }, [recurringTransactions, transactions, projects, baseCurrency, ratesVersion]);

  // Group days into Mon..Sun week columns and compute month header labels + per-column project frames
  const { weeks, monthHeaders, weekProjectSegments } = useMemo(() => {
    type DayCell = HeatmapDay | null;
    const weeks: Array<DayCell[]> = [];
    let week: DayCell[] = [];

    for (let i = 0; i < heatmap.length; i++) {
      const dayOfWeek = heatmap[i].dateObj.getDay(); // 0 = Sun
      if (i === 0) {
        const pad = (dayOfWeek + 6) % 7; // Mon = 0
        week = new Array<DayCell>(pad).fill(null);
      }
      week.push(heatmap[i]);
      if (week.length === 7) {
        weeks.push(week);
        week = [];
      }
    }
    if (week.length > 0) {
      while (week.length < 7) week.push(null);
      weeks.push(week);
    }

    // Place a month label above the week column containing the 1st of a month,
    // plus week 0 unless week 1 already starts a new month (prevents label collision).
    const monthHeaders: Array<string | null> = weeks.map((w) => {
      const firstOfMonth = w.find((d) => d && d.dayNum === 1);
      if (firstOfMonth) {
        return firstOfMonth.dateObj.toLocaleDateString(undefined, { month: 'short' });
      }
      return null;
    });
    if (weeks.length > 0 && !monthHeaders[0] && !monthHeaders[1]) {
      const firstValid = weeks[0].find((d) => d !== null);
      if (firstValid) {
        monthHeaders[0] = firstValid.dateObj.toLocaleDateString(undefined, { month: 'short' });
      }
    }

    // Compute per-column project frame segments:
    // Each project gets one continuous vertical frame per column it occupies.
    // Top stroke is drawn ONLY on the project's actual first day; bottom stroke ONLY on its actual last day.
    const weekProjectSegments: WeekProjectSegment[][] = weeks.map((w) => {
      const segments: WeekProjectSegment[] = [];
      for (const pr of activeProjectRanges) {
        let startRow = -1;
        let endRow = -1;
        for (let di = 0; di < w.length; di++) {
          const d = w[di];
          if (d && d.date >= pr.startDate && d.date <= pr.endDate) {
            if (startRow === -1) startRow = di;
            endRow = di;
          }
        }
        if (startRow !== -1) {
          const firstDay = w[startRow]!;
          const lastDay = w[endRow]!;
          segments.push({
            projectId: pr.id,
            projectName: pr.name,
            startRow,
            endRow,
            hasTop: firstDay.date === pr.startDate,
            hasBottom: lastDay.date === pr.endDate,
          });
        }
      }
      return segments;
    });

    return { weeks, monthHeaders, weekProjectSegments };
  }, [heatmap, activeProjectRanges]);

  if (recurringTransactions.length === 0 && activeProjectRanges.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Repeat className="h-4 w-4" /> Recurring commitments
          </CardTitle>
          <CardDescription>No recurring transactions set up yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const maxMag = Math.max(1, ...heatmap.map((d) => d.magnitude));
  const inspectedKey = hoveredDate ?? selectedDate;
  const inspectedDay = inspectedKey ? dayLookup.get(inspectedKey) ?? null : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4" /> Next 90 days
              </CardTitle>
              <CardDescription>
                Scheduled recurring cashflows and expected projects by day. Hover or click any date to inspect.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              {totals90.revenue > 0 && (
                <span
                  title={`90-day recurring income: ${formatCurrency(totals90.revenue, baseCurrency)}`}
                  className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 font-medium"
                >
                  <ArrowUpRight className="h-3 w-3" style={{ color: CHART.revenue }} />
                  <span style={{ color: CHART.revenue }}>+{formatCompact(totals90.revenue)}</span>
                </span>
              )}
              {totals90.expense > 0 && (
                <span
                  title={`90-day recurring expenses: ${formatCurrency(totals90.expense, baseCurrency)}`}
                  className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 font-medium"
                >
                  <ArrowDownRight className="h-3 w-3" style={{ color: CHART.expense }} />
                  <span style={{ color: CHART.expense }}>-{formatCompact(totals90.expense)}</span>
                </span>
              )}
              {totals90.investment > 0 && (
                <span
                  title={`90-day recurring investments: ${formatCurrency(totals90.investment, baseCurrency)}`}
                  className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 font-medium"
                >
                  <TrendingUp className="h-3 w-3" style={{ color: CHART.investment }} />
                  <span style={{ color: CHART.investment }}>-{formatCompact(totals90.investment)}</span>
                </span>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_230px] gap-5 items-start">
            {/* Left: Labeled calendar heatmap */}
            <div className="min-w-0">
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[340px]">
                  {/* Month headers row */}
                  <div
                    className="grid gap-1 mb-1 items-end"
                    style={{ gridTemplateColumns: `28px repeat(${weeks.length}, minmax(0, 1fr))` }}
                  >
                    <div />
                    {monthHeaders.map((label, wi) => (
                      <div
                        key={wi}
                        className="text-[10px] font-medium text-muted-foreground leading-none truncate"
                      >
                        {label ?? ''}
                      </div>
                    ))}
                  </div>

                  {/* Weekday labels + week columns */}
                  <div
                    className="grid gap-1 p-[2px]"
                    style={{ gridTemplateColumns: `28px repeat(${weeks.length}, minmax(0, 1fr))` }}
                    onMouseLeave={() => setHoveredDate(null)}
                  >
                    {/* Weekday labels column */}
                    <div className="grid grid-rows-7 gap-1">
                      {WEEKDAY_LABELS.map((wd, idx) => (
                        <div
                          key={wd}
                          className={cn(
                            'flex items-center text-[10px] text-muted-foreground/80 leading-none select-none',
                            idx % 2 === 1 && 'opacity-45',
                          )}
                        >
                          {wd.slice(0, 3)}
                        </div>
                      ))}
                    </div>

                    {/* Week columns */}
                    {weeks.map((w, wi) => (
                      <div key={wi} className="relative grid grid-rows-7 gap-1">
                        {w.map((d, di) => {
                          if (!d) {
                            return <div key={di} className="aspect-square w-full" />;
                          }
                          const isToday = d.date === todayKey;
                          const isSelected = d.date === selectedDate;
                          const isHovered = d.date === hoveredDate || d.date === listHighlightDate;
                          const hasActivity = d.items.length > 0;
                          const intensity = hasActivity ? Math.min(1, d.magnitude / maxMag) : 0;
                          const baseColor =
                            d.net > 0
                              ? CHART.revenue
                              : d.investment > d.expense
                                ? CHART.investment
                                : CHART.expense;

                          // Check if day mixes income + outflow
                          const hasMixed = d.revenue > 0 && (d.expense > 0 || d.investment > 0);
                          const secondaryColor = d.net > 0
                            ? (d.investment > d.expense ? CHART.investment : CHART.expense)
                            : CHART.revenue;

                          // Translucent fill keeps day numbers crisp in both light & dark modes
                          const bgAlpha = 0.2 + intensity * 0.56;
                          const borderAlpha = 0.4 + intensity * 0.5;
                          const isYellowCell = baseColor === CHART.investment;
                          const isIncomeCell = baseColor === CHART.revenue;
                          const useWhiteText = hasActivity && intensity > 0.52 && !isYellowCell;
                          const projectAriaSuffix = d.projects.length > 0
                            ? `, project${d.projects.length === 1 ? '' : 's'}: ${d.projects.map((p) => p.name).join(', ')}`
                            : '';

                          return (
                            <button
                              key={di}
                              type="button"
                              onMouseEnter={() => setHoveredDate(d.date)}
                              onFocus={() => setHoveredDate(d.date)}
                              onClick={() => setSelectedDate((prev) => (prev === d.date ? null : d.date))}
                              aria-pressed={isSelected}
                              aria-label={`${d.dateObj.toLocaleDateString()}: ${d.items.length} recurring item${d.items.length === 1 ? '' : 's'}${hasActivity ? `, net ${d.net >= 0 ? '+' : ''}${formatCurrency(d.net, baseCurrency)}` : ''}${projectAriaSuffix}`}
                              className={cn(
                                'relative aspect-square w-full rounded-[5px] flex items-center justify-center text-[10px] tabular-nums leading-none transition-all select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                !hasActivity && 'bg-muted/55 text-muted-foreground/80 hover:bg-muted',
                                hasActivity && 'font-semibold border',
                                useWhiteText && 'text-white',
                                hasActivity && isYellowCell && 'text-amber-950 dark:text-amber-100',
                                isToday && 'ring-2 ring-foreground ring-offset-1 ring-offset-background font-bold',
                                (isSelected || isHovered) && !isToday && 'ring-2 ring-foreground/60 ring-offset-1 ring-offset-background scale-105 z-10',
                                isSelected && isToday && 'scale-105 z-10',
                              )}
                              style={
                                hasActivity
                                  ? {
                                      backgroundColor: hexToRgba(baseColor, bgAlpha),
                                      borderColor: hexToRgba(baseColor, borderAlpha),
                                    }
                                  : undefined
                              }
                            >
                              <span>{d.dayNum}</span>
                              {/* Subtle non-color cue: tiny bottom bar on net-income days */}
                              {hasActivity && isIncomeCell && (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 h-[2px] w-2 rounded-full bg-current opacity-75"
                                />
                              )}
                              {hasMixed && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: secondaryColor }}
                                />
                              )}
                            </button>
                          );
                        })}

                        {/* Project date range frames (one continuous stroke per column, top/bottom only at project start/end) */}
                        {weekProjectSegments[wi].length > 0 && (
                          <div
                            className="pointer-events-none absolute inset-0 grid grid-cols-1 grid-rows-7 gap-1"
                            aria-hidden="true"
                          >
                            {weekProjectSegments[wi].map((seg) => (
                              <div
                                key={seg.projectId}
                                style={{
                                  gridColumn: 1,
                                  gridRow: `${seg.startRow + 1} / ${seg.endRow + 2}`,
                                }}
                                className={cn(
                                  'border-l-[1.5px] border-r-[1.5px] border-foreground -mx-[1px] z-[5]',
                                  seg.hasTop ? 'border-t-[1.5px] -mt-[1px] rounded-t-[6px]' : 'rounded-t-none',
                                  seg.hasBottom ? 'border-b-[1.5px] -mb-[1px] rounded-b-[6px]' : 'rounded-b-none',
                                )}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-border/60 text-[11px] text-muted-foreground">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: CHART.revenue }} />
                    Income
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: CHART.expense }} />
                    Expense
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: CHART.investment }} />
                    Investment
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px] border-[1.5px] border-foreground" />
                    Project
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px]">Less</span>
                  {[0.2, 0.4, 0.65, 0.9].map((o) => (
                    <span
                      key={o}
                      className="w-2.5 h-2.5 rounded-[3px]"
                      style={{ backgroundColor: hexToRgba(CHART.expense, o) }}
                    />
                  ))}
                  <span className="text-[10px]">More</span>
                </div>
              </div>
            </div>

            {/* Right: Selected day breakdown or upcoming chronological list */}
            <div className="border-t pt-3 md:border-t-0 md:pt-0 md:border-l md:pl-4 border-border/60 min-w-0">
              {inspectedDay ? (
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {inspectedDay.dateObj.toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {relativeDayLabel(inspectedDay.dayOffset)}
                        {selectedDate === inspectedDay.date && !hoveredDate ? ' · Pinned' : ''}
                      </div>
                    </div>
                    {selectedDate && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(null)}
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title="Back to upcoming list"
                      >
                        <X className="h-3 w-3" />
                        Clear
                      </button>
                    )}
                  </div>

                  {inspectedDay.projects.length > 0 && (
                    <div className="space-y-1">
                      {inspectedDay.projects.map((pr) => (
                        <div
                          key={pr.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-muted/40 px-2 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-foreground" />
                            <span className="truncate font-medium">{pr.name}</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                            Project
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {inspectedDay.items.length === 0 ? (
                    <div className={cn(
                      'text-xs text-muted-foreground text-center rounded-md bg-muted/30',
                      inspectedDay.projects.length > 0 ? 'py-2.5' : 'py-6',
                    )}>
                      No recurring items scheduled.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
                        {inspectedDay.items.map((it, idx) => {
                          const color = colorForType(it.type);
                          const sign = it.type === 'revenue' ? '+' : '-';
                          return (
                            <div
                              key={`${it.id}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-md bg-muted/35 px-2 py-1.5 text-xs"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="truncate font-medium">{it.description}</span>
                              </div>
                              <span
                                className="tabular-nums font-medium whitespace-nowrap"
                                style={{ color }}
                              >
                                {sign}
                                {formatCurrency(it.amount, it.currency)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {inspectedDay.items.length > 1 && (
                        <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                          <span className="text-muted-foreground">Day net</span>
                          <span
                            className="font-semibold tabular-nums"
                            style={{ color: inspectedDay.net >= 0 ? CHART.revenue : CHART.expense }}
                          >
                            {inspectedDay.net >= 0 ? '+' : ''}
                            {formatCurrency(inspectedDay.net, baseCurrency)}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Upcoming</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {upcoming.length} item{upcoming.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {upcoming.length === 0 ? (
                    <div className="text-xs text-muted-foreground py-6 text-center rounded-md bg-muted/30">
                      Nothing due in the next 90 days.
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-[225px] overflow-y-auto pr-1">
                      {(showAllUpcoming ? upcoming : upcoming.slice(0, 18)).map((it) => {
                        const color = colorForType(it.type);
                        const sign = it.type === 'revenue' ? '+' : '-';
                        return (
                          <button
                            key={it.key}
                            type="button"
                            onMouseEnter={() => setListHighlightDate(it.date)}
                            onMouseLeave={() => setListHighlightDate(null)}
                            onClick={() => {
                              setListHighlightDate(null);
                              setSelectedDate(it.date);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/60 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <div className="min-w-0">
                                <div className="truncate font-medium leading-tight">{it.description}</div>
                                <div className="text-[10px] text-muted-foreground leading-tight mt-0.5">
                                  {it.dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                  {' · '}
                                  {relativeDayLabel(it.dayOffset)}
                                </div>
                              </div>
                            </div>
                            <span
                              className="tabular-nums font-medium whitespace-nowrap shrink-0"
                              style={{ color }}
                            >
                              {sign}
                              {formatCurrency(it.amount, it.currency)}
                            </span>
                          </button>
                        );
                      })}
                      {upcoming.length > 18 && (
                        <button
                          type="button"
                          onClick={() => setShowAllUpcoming(prev => !prev)}
                          className="w-full py-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md transition-colors cursor-pointer"
                        >
                          {showAllUpcoming ? 'Show fewer' : `Show all ${upcoming.length} items`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Repeat className="h-4 w-4" /> Monthly committed flow
          </CardTitle>
          <CardDescription>Locked-in recurring per month.</CardDescription>
        </CardHeader>
        <CardContent className="px-2">
          <div className="h-[225px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} stackOffset="sign">
                <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} opacity={0.4} vertical={false} />
                <XAxis dataKey="label" stroke={CHART.axis} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis stroke={CHART.axis} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompact(v)} width={40} />
                <ReferenceLine y={0} stroke={CHART.axis} strokeOpacity={0.45} />
                <Tooltip
                  cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
                  content={
                    <ChartTooltip
                      absValues
                      include={(k) => ['revenue', 'expense', 'investment'].includes(k)}
                      labelMap={{ revenue: 'Income', expense: 'Expense', investment: 'Investment' }}
                      extraRows={(row): ExtraTooltipRow[] => {
                        const net = typeof row.net === 'number' ? row.net : 0;
                        return [
                          {
                            label: 'Committed net',
                            value: `${net >= 0 ? '+' : ''}${formatCurrency(net, baseCurrency)}`,
                            tone: net > 0 ? 'positive' : net < 0 ? 'negative' : 'default',
                            separatorAbove: true,
                          },
                        ];
                      }}
                    />
                  }
                />
                <Bar dataKey="revenue" stackId="rec" maxBarSize={22} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {monthly.map((_, i) => <Cell key={i} fill={CHART.revenue} />)}
                </Bar>
                <Bar dataKey="expense" stackId="rec" maxBarSize={22} radius={[0, 0, 3, 3]} isAnimationActive={false}>
                  {monthly.map((_, i) => <Cell key={i} fill={CHART.expense} />)}
                </Bar>
                <Bar dataKey="investment" stackId="rec" maxBarSize={22} isAnimationActive={false}>
                  {monthly.map((_, i) => <Cell key={i} fill={CHART.investment} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-3 px-2 mt-2 pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART.revenue }} />
              Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART.expense }} />
              Expense
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART.investment }} />
              Investment
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
