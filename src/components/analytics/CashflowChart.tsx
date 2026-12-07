import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  ComposedChart, Area, Bar, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Brush, Cell,
} from 'recharts';
import {
  TrendingUp, TrendingDown, SlidersHorizontal, AlertTriangle,
  RotateCcw, Table2, BarChart3, Info, ArrowDownToLine,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SwitchPill } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useData } from '@/contexts/DataContext';
import { CHART, ChartGradients, GRADIENT_IDS } from '@/lib/analytics/chartColors';
import { getCategoryMeta } from '@/lib/categories';
import { ChartTooltip, type ExtraTooltipRow } from './ChartTooltip';
import { formatCompact, type Granularity } from '@/lib/analytics/buckets';
import { formatCurrency } from '@/lib/currency-service';
import { cn } from '@/lib/utils';
import type { BreakdownMode, CashflowPoint, ForecastMode } from '@/lib/analytics/types';

export interface CashflowHighlight {
  label: string;
  value: string;
  unit?: string;
  subValue?: string;
  dotColor?: string;
  featured?: boolean;
  delta?: number;
  invertDelta?: boolean;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

interface Props {
  points: CashflowPoint[];
  todayIdx: number;
  granularity: Granularity;
  currentCash: number;
  avgMonthlyBurn: number;
  avgMonthlyRevenue: number;
  accountCount: number;
  breakdownMode: BreakdownMode;
  onBreakdownModeChange: (mode: BreakdownMode) => void;
  netProjects: boolean;
  onNetProjectsChange: (next: boolean) => void;
  forecastMode: ForecastMode;
  onForecastModeChange: (next: ForecastMode) => void;
  hasVariableForecast?: boolean;
  hasEstimates?: boolean;
  estimateLabel?: string;
  expenseCategories: string[];
  controls?: ReactNode;
  onBucketClick?: (point: CashflowPoint) => void;
}

const CAT_PREFIX = 'cat__';

function roundNiceUpper(val: number): number {
  if (val <= 1000) return 1000;
  const mag = Math.pow(10, Math.floor(Math.log10(val)));
  const norm = val / mag;
  const nice = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : 10;
  return Math.round(nice * mag);
}

export function CashflowChart({
  points,
  todayIdx,
  granularity,
  currentCash,
  avgMonthlyBurn,
  avgMonthlyRevenue,
  accountCount,
  breakdownMode,
  onBreakdownModeChange,
  netProjects,
  onNetProjectsChange,
  forecastMode,
  onForecastModeChange,
  hasVariableForecast = false,
  hasEstimates = false,
  estimateLabel = 'Estimate',
  expenseCategories,
  controls,
  onBucketClick,
}: Props) {
  const { baseCurrency, categories, projects, transactions, recurringTransactions } = useData();
  const [brushState, setBrushState] = useState<{ len: number; start: number; end: number } | null>(null);
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [discretionaryDelta, setDiscretionaryDelta] = useState(0); // %
  const [extraMonthlySaving, setExtraMonthlySaving] = useState(0); // baseCurrency / month
  const [hoveredSeries, setHoveredSeries] = useState<string | null>(null);
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(() => new Set());

  const hasProjected = useMemo(() => points.some(p => p.projected), [points]);
  const showSmartBand = hasProjected && forecastMode === 'smart' && hasVariableForecast;
  const whatIfActive = whatIfOpen && hasProjected;
  const hasSimulationDelta = whatIfActive && (discretionaryDelta !== 0 || extraMonthlySaving !== 0);

  // Dynamic What-If slider range scaled to user's actual burn/income scale
  const { maxExtraSaving, savingStep } = useMemo(() => {
    const refScale = Math.max(avgMonthlyBurn, avgMonthlyRevenue * 0.5, 1000);
    const max = roundNiceUpper(refScale * 1.5);
    const rawStep = max / 40;
    const step = rawStep >= 500 ? Math.round(rawStep / 500) * 500
      : rawStep >= 100 ? Math.round(rawStep / 100) * 100
      : rawStep >= 50 ? 50
      : 25;
    return { maxExtraSaving: max, savingStep: Math.max(25, step) };
  }, [avgMonthlyBurn, avgMonthlyRevenue]);

  const clampedExtraSaving = Math.min(extraMonthlySaving, maxExtraSaving);

  const toggleSeries = (key: string) => {
    setHiddenSeries(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Consistent category colors matching CategoryInsights
  const categoryColors = useMemo(() => {
    const map = new Map<string, string>();
    const projectNames = new Set(projects.map(p => p.name.trim().toLowerCase()));
    const projectLinked = new Set<string>();
    transactions.forEach(t => {
      if (t.projectId && t.category) projectLinked.add(t.category.trim().toLowerCase());
    });
    recurringTransactions.forEach(r => {
      if (r.projectId && r.category) projectLinked.add(r.category.trim().toLowerCase());
    });

    expenseCategories.forEach((cat) => {
      const lower = cat.toLowerCase();
      if (lower === 'uncategorised' || lower === 'uncategorized' || lower === 'other') {
        map.set(cat, '#64748b');
      } else if (projectNames.has(lower) || projectLinked.has(lower)) {
        map.set(cat, 'var(--foreground)');
      } else {
        map.set(cat, getCategoryMeta(cat, categories, projects).color);
      }
    });
    return map;
  }, [expenseCategories, categories, projects, transactions, recurringTransactions]);

  // Build full series with honest Smart-only band + optional What-If simulation
  const { data, crossesZero, simEndpoint, baseEndpoint } = useMemo(() => {
    const bucketsPerMonth = granularity === 'daily' ? 30 : granularity === 'weekly' ? 4.33 : 1;
    const fallbackDiscretionaryPerBucket = avgMonthlyBurn / bucketsPerMonth;

    let cumulativeSliderOffset = 0;
    let firstZeroCross: { label: string; balance: number } | null = null;
    const rows: Array<Record<string, unknown>> = [];

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      let simBal: number | null = null;
      let simDelta = 0;

      if (i === todayIdx && hasSimulationDelta) {
        simBal = p.balance;
      } else if (i > todayIdx && hasSimulationDelta) {
        const bucketDiscretionary = p.expectedExpense > 0
          ? p.expectedExpense
          : fallbackDiscretionaryPerBucket;
        const deltaSaving = clampedExtraSaving / bucketsPerMonth;
        const deltaSpend = bucketDiscretionary * (discretionaryDelta / 100);
        cumulativeSliderOffset += deltaSaving - deltaSpend;
        simDelta = cumulativeSliderOffset;
        simBal = p.balance + cumulativeSliderOffset;
      }

      const effectiveProjBalance = simBal ?? p.balance;
      if (i > todayIdx && !firstZeroCross && effectiveProjBalance < 0) {
        firstZeroCross = { label: p.label, balance: effectiveProjBalance };
      }

      let activeBand: [number, number] | null = null;
      if (showSmartBand && i >= todayIdx) {
        if (i === todayIdx) {
          activeBand = [p.balance, p.balance];
        } else if (p.bandHigh !== undefined && p.bandLow !== undefined) {
          const upside = Math.max(0, p.bandHigh - p.balance);
          const downside = Math.max(0, p.balance - p.bandLow);
          const center = hasSimulationDelta && simBal !== null ? simBal : p.balance;
          activeBand = [center - downside, center + upside];
        }
      }

      const row: Record<string, unknown> = {
        ...p,
        idx: i,
        scheduledExpenseSigned: p.scheduledExpense > 0 ? -p.scheduledExpense : 0,
        expectedExpenseSigned: p.expectedExpense > 0 ? -p.expectedExpense : 0,
        histBalance: i <= todayIdx ? p.balance : null,
        projBalance: hasProjected && i >= todayIdx ? p.balance : null,
        simBalance: simBal,
        simDelta,
        activeBand,
      };
      for (const cat of expenseCategories) {
        const val = p.expenseByCategory[cat] ?? 0;
        row[`${CAT_PREFIX}${cat}`] = val > 0 ? -val : 0;
      }
      rows.push(row);
    }

    const lastPoint = points[points.length - 1];
    const lastRow = rows[rows.length - 1];
    return {
      data: rows,
      crossesZero: firstZeroCross,
      baseEndpoint: lastPoint ? { label: lastPoint.label, balance: lastPoint.balance } : null,
      simEndpoint: lastRow && lastPoint
        ? {
            label: lastPoint.label,
            balance: hasSimulationDelta && typeof lastRow.simBalance === 'number'
              ? lastRow.simBalance
              : lastPoint.balance,
            delta: hasSimulationDelta && typeof lastRow.simDelta === 'number' ? lastRow.simDelta : 0,
          }
        : null,
    };
  }, [
    points,
    todayIdx,
    granularity,
    avgMonthlyBurn,
    hasProjected,
    showSmartBand,
    hasSimulationDelta,
    clampedExtraSaving,
    discretionaryDelta,
    expenseCategories,
  ]);

  const activeBrush = useMemo(() => {
    if (brushState && brushState.len === points.length) {
      return { start: brushState.start, end: brushState.end };
    }
    if (points.length > 24) {
      return { start: Math.max(0, points.length - 24), end: Math.max(0, points.length - 1) };
    }
    return { start: 0, end: Math.max(0, points.length - 1) };
  }, [brushState, points.length]);

  const isZoomed = points.length > 0 && (activeBrush.start > 0 || activeBrush.end < points.length - 1);

  const visibleData = useMemo(
    () => data.slice(activeBrush.start, activeBrush.end + 1),
    [data, activeBrush.start, activeBrush.end],
  );
  const visiblePoints = useMemo(
    () => points.slice(activeBrush.start, activeBrush.end + 1),
    [points, activeBrush.start, activeBrush.end],
  );

  // KPI highlights react to the visible brushed window (while Current Cash stays exact)
  const highlights = useMemo<CashflowHighlight[]>(() => {
    const visHist = visiblePoints.filter(p => !p.projected);
    const bucketsPerMonth = granularity === 'daily' ? 30 : granularity === 'weekly' ? 4.33 : 1;

    let windowBurn = avgMonthlyBurn;
    let windowRev = avgMonthlyRevenue;
    if (isZoomed && visHist.length > 0) {
      const months = visHist.length / bucketsPerMonth;
      const totRev = visHist.reduce((s, p) => s + p.revenue, 0);
      const totBurn = visHist.reduce((s, p) => s + Math.abs(p.expense) + Math.abs(p.investment), 0);
      windowRev = months > 0 ? totRev / months : 0;
      windowBurn = months > 0 ? totBurn / months : 0;
    }

    const monthlyNet = windowRev - windowBurn;
    const savingsRate = windowRev > 0 ? ((windowRev - windowBurn) / windowRev) * 100 : 0;
    const runwayMonths = windowBurn > 0 ? currentCash / windowBurn : Infinity;

    let netDelta: number | undefined;
    if (visHist.length >= 4) {
      const mid = Math.floor(visHist.length / 2);
      const firstHalf = visHist.slice(0, mid).reduce((s, p) => s + p.net, 0);
      const secondHalf = visHist.slice(mid).reduce((s, p) => s + p.net, 0);
      netDelta = firstHalf !== 0 ? ((secondHalf - firstHalf) / Math.abs(firstHalf)) * 100 : 0;
    }

    const finiteRunway = Number.isFinite(runwayMonths) && runwayMonths < 999;
    const formatWhole = (n: number) =>
      Math.round(n).toLocaleString(undefined, { maximumFractionDigits: 0 });

    return [
      {
        label: 'Current cash',
        value: formatWhole(currentCash),
        unit: baseCurrency,
        subValue: `Across ${accountCount} account${accountCount !== 1 ? 's' : ''}`,
        dotColor: CHART.cash,
        featured: true,
      },
      {
        label: isZoomed ? 'Window burn / mo' : 'Avg monthly burn',
        value: formatWhole(windowBurn),
        unit: `${baseCurrency} / mo`,
        subValue: isZoomed ? 'Visible historical window' : 'Paid expenses & investments',
        dotColor: CHART.expense,
      },
      {
        label: 'Savings rate',
        value: savingsRate.toFixed(1),
        unit: '%',
        subValue: `${monthlyNet >= 0 ? '+' : ''}${formatCompact(monthlyNet)} ${baseCurrency} / mo net`,
        dotColor: savingsRate >= 0 ? CHART.revenue : CHART.expense,
        delta: netDelta,
        tone: savingsRate < 0 ? 'negative' : 'default',
      },
      {
        label: 'Runway',
        value: finiteRunway ? runwayMonths.toFixed(1) : '∞',
        unit: finiteRunway ? 'mo' : undefined,
        subValue: finiteRunway ? 'At current burn rate' : 'No net burn',
        dotColor: !finiteRunway || runwayMonths >= 12 ? CHART.revenue : runwayMonths >= 6 ? CHART.investment : CHART.expense,
        tone: !finiteRunway || runwayMonths >= 12 ? 'default' : runwayMonths >= 6 ? 'warning' : 'negative',
      },
    ];
  }, [visiblePoints, granularity, isZoomed, avgMonthlyBurn, avgMonthlyRevenue, currentCash, baseCurrency, accountCount]);

  const expectedExpenseLabel = forecastMode === 'estimate'
    ? (estimateLabel === 'Estimate' ? 'Spending estimate' : estimateLabel)
    : 'Expected variable';

  const balanceTooltipLabelMap = useMemo<Record<string, string>>(() => ({
    histBalance: 'Balance',
    projBalance: hasSimulationDelta ? 'Baseline forecast' : 'Projected balance',
    simBalance: 'What-if balance',
  }), [hasSimulationDelta]);

  const flowTooltipLabelMap = useMemo(() => {
    const map: Record<string, string> = {
      revenue: 'Revenue',
      scheduledExpenseSigned: 'Expense',
      expectedExpenseSigned: expectedExpenseLabel,
      investment: 'Investment',
    };
    for (const cat of expenseCategories) {
      map[`${CAT_PREFIX}${cat}`] = cat;
    }
    return map;
  }, [expenseCategories, expectedExpenseLabel]);

  const flowTooltipInclude = useMemo(() => {
    if (breakdownMode === 'category') {
      return (k: string) =>
        k === 'revenue' ||
        k === 'investment' ||
        k.startsWith(CAT_PREFIX);
    }
    return (k: string) =>
      k === 'revenue' ||
      k === 'scheduledExpenseSigned' ||
      k === 'expectedExpenseSigned' ||
      k === 'investment';
  }, [breakdownMode]);

  const balanceExtraRows = useMemo(() => {
    return (row: Record<string, unknown>): ExtraTooltipRow[] => {
      const extras: ExtraTooltipRow[] = [];
      if (hasSimulationDelta && row.projected === true && typeof row.simDelta === 'number' && Math.abs(row.simDelta) >= 1) {
        const d = row.simDelta;
        extras.push({
          label: 'What-if impact',
          value: `${d > 0 ? '+' : ''}${formatCurrency(d, baseCurrency)}`,
          tone: d > 0 ? 'positive' : 'negative',
          separatorAbove: true,
        });
      }
      if (showSmartBand && Array.isArray(row.activeBand) && row.projected === true) {
        const [lo, hi] = row.activeBand as [number, number];
        if (typeof lo === 'number' && typeof hi === 'number') {
          extras.push({
            label: 'P15–P85 range',
            value: `${formatCompact(lo)} – ${formatCompact(hi)} ${baseCurrency}`,
            separatorAbove: extras.length === 0,
          });
        }
      }
      return extras;
    };
  }, [hasSimulationDelta, showSmartBand, baseCurrency]);

  const flowExtraRows = useMemo(() => {
    return (row: Record<string, unknown>): ExtraTooltipRow[] => {
      const net = typeof row.net === 'number' ? row.net : 0;
      return [
        {
          label: 'Net flow',
          value: `${net >= 0 ? '+' : ''}${formatCurrency(net, baseCurrency)}`,
          tone: net > 0 ? 'positive' : net < 0 ? 'negative' : 'default',
          separatorAbove: true,
        },
      ];
    };
  }, [baseCurrency]);

  const todayDate = points[todayIdx]?.label;
  const todayInVisible = Boolean(todayDate && visiblePoints.some(p => p.label === todayDate));
  const anyVisibleNegativeBalance = visibleData.some(
    r => (typeof r.histBalance === 'number' && r.histBalance < 0)
      || (typeof r.projBalance === 'number' && r.projBalance < 0)
      || (typeof r.simBalance === 'number' && r.simBalance < 0),
  );

  const seriesOpacity = (key: string, base: number) => {
    if (hoveredSeries && hoveredSeries !== key) return Math.min(base, 0.18);
    return base;
  };

  const handleChartClick = (e: { activeTooltipIndex?: number | string | null } | null | undefined) => {
    if (e?.activeTooltipIndex == null) return;
    const idx = typeof e.activeTooltipIndex === 'number'
      ? e.activeTooltipIndex
      : Number(e.activeTooltipIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < visiblePoints.length) {
      onBucketClick?.(visiblePoints[idx]);
    }
  };

  const resetWhatIf = () => {
    setDiscretionaryDelta(0);
    setExtraMonthlySaving(0);
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <CardTitle>Cashflow &amp; balance</CardTitle>
            <span className="text-[11px] font-medium text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-md">
              {baseCurrency}
            </span>
          </div>

          {/* Right-aligned chart controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Net projects switch + accessible info popover */}
            <div className="inline-flex items-center gap-0.5">
              <SwitchPill
                label="Net projects"
                checked={netProjects}
                onCheckedChange={onNetProjectsChange}
              />
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="About Net projects"
                    className="inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground/70 hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 text-xs leading-relaxed">
                  <div className="font-semibold text-foreground mb-1">Net projects (reimbursements)</div>
                  <p className="text-muted-foreground">
                    Cancels out matching revenues and expenses within each project (e.g. 100 spent + 100 reimbursed = 0) so reimbursed projects don&apos;t inflate your cashflow bars. Your cash balance line always stays exact.
                  </p>
                </PopoverContent>
              </Popover>
            </div>

            {/* 3-way Forecast mode selector (Off / Estimate / Smart) */}
            {hasProjected && (
              <div className="inline-flex items-center gap-0.5">
                <div
                  className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5"
                  role="group"
                  aria-label="Future spending forecast mode"
                >
                  <button
                    type="button"
                    aria-pressed={forecastMode === 'off'}
                    onClick={() => onForecastModeChange('off')}
                    className={cn(
                      'px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      forecastMode === 'off'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Off
                  </button>
                  <button
                    type="button"
                    aria-pressed={forecastMode === 'estimate'}
                    onClick={() => onForecastModeChange('estimate')}
                    title={
                      hasEstimates
                        ? `Use your daily-prorated spending estimate (${estimateLabel})`
                        : 'No active spending estimates yet — add one in Transactions → Recurring'
                    }
                    className={cn(
                      'px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer max-w-[110px] truncate',
                      forecastMode === 'estimate'
                        ? 'bg-sky-100 text-sky-900 dark:bg-sky-900/80 dark:text-sky-100 shadow-xs'
                        : hasEstimates
                          ? 'text-muted-foreground hover:text-foreground'
                          : 'text-muted-foreground/60 hover:text-muted-foreground',
                    )}
                  >
                    {estimateLabel}
                  </button>
                  <button
                    type="button"
                    aria-pressed={forecastMode === 'smart'}
                    onClick={() => onForecastModeChange('smart')}
                    className={cn(
                      'px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      forecastMode === 'smart'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Smart
                  </button>
                </div>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="About forecast modes"
                      className="inline-flex items-center justify-center h-6 w-6 rounded-md text-muted-foreground/70 hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 text-xs leading-relaxed">
                    <div className="font-semibold text-foreground mb-1">Future spending forecast</div>
                    <ul className="space-y-1 text-muted-foreground">
                      <li><strong className="text-foreground">Off:</strong> Scheduled recurring &amp; unpaid items only.</li>
                      <li>
                        <strong className="text-sky-700 dark:text-sky-300">{estimateLabel}:</strong>{' '}
                        {hasEstimates
                          ? 'Uses your daily-prorated spending estimates from Recurring.'
                          : 'No active spending estimates yet — add one in Transactions → Recurring.'}
                      </li>
                      <li><strong className="text-blue-600 dark:text-blue-400">Smart:</strong> Damped-trend statistical forecast from past variable spending with P15–P85 bands.</li>
                    </ul>
                  </PopoverContent>
                </Popover>
              </div>
            )}

            {/* What-if simulator toggle */}
            <button
              type="button"
              disabled={!hasProjected}
              aria-pressed={whatIfActive}
              onClick={() => setWhatIfOpen(prev => !prev)}
              title={hasProjected ? 'Simulate spending & saving changes on your forecast' : 'Enable a forecast horizon (1M–2Y) to run what-if scenarios'}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors',
                !hasProjected
                  ? 'border-border/40 text-muted-foreground/45 cursor-not-allowed'
                  : whatIfActive
                    ? 'border-blue-500/60 bg-blue-500/12 text-blue-700 dark:text-blue-300 cursor-pointer'
                    : 'border-border/60 bg-muted/40 text-muted-foreground hover:text-foreground cursor-pointer',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>What-if</span>
              {hasSimulationDelta && (
                <span className="h-1.5 w-1.5 rounded-full bg-blue-500" aria-hidden="true" />
              )}
            </button>

            {/* Breakdown mode switch */}
            <div
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5"
              role="group"
              aria-label="Cashflow breakdown mode"
            >
              <button
                type="button"
                aria-pressed={breakdownMode === 'entry'}
                onClick={() => onBreakdownModeChange('entry')}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  breakdownMode === 'entry'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                By entry
              </button>
              <button
                type="button"
                aria-pressed={breakdownMode === 'category'}
                onClick={() => onBreakdownModeChange('category')}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  breakdownMode === 'category'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                By category
              </button>
            </div>

            {/* Chart / Table view toggle */}
            <div
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5"
              role="group"
              aria-label="Cashflow display mode"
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
        </div>
      </CardHeader>

      <CardContent>
        {/* Embedded control bar & visibility filters */}
        {controls}

        {/* Integrated What-If Simulator Panel */}
        {whatIfActive && (
          <div className="mb-4 rounded-xl border border-blue-500/25 bg-blue-500/[0.04] dark:bg-blue-400/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>What-if forecast simulator</span>
                <span className="font-normal text-muted-foreground hidden sm:inline">
                  — adjust sliders to bend your projected balance against the baseline
                </span>
              </div>
              {hasSimulationDelta && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetWhatIf}
                  className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-3 w-3 mr-1" />
                  Reset
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <SliderControl
                label="Discretionary spending"
                value={discretionaryDelta}
                onChange={setDiscretionaryDelta}
                min={-50}
                max={50}
                step={5}
                format={(v) => `${v > 0 ? '+' : ''}${v}%`}
                hint={
                  discretionaryDelta === 0
                    ? 'Baseline variable spending'
                    : discretionaryDelta > 0
                      ? 'Spending more than baseline'
                      : 'Cutting variable spending'
                }
              />
              <SliderControl
                label="Extra monthly saving"
                value={clampedExtraSaving}
                onChange={setExtraMonthlySaving}
                min={0}
                max={maxExtraSaving}
                step={savingStep}
                format={(v) => `+${formatCompact(v)} ${baseCurrency}`}
                hint="Side income, bonus, or lower fixed bills"
              />
              <div className="flex flex-col gap-1.5 md:border-l md:border-border/60 md:pl-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                    <ArrowDownToLine className="h-3 w-3" />
                    Endpoint ({simEndpoint?.label})
                  </span>
                  {hasSimulationDelta && simEndpoint && Math.abs(simEndpoint.delta) >= 1 && (
                    <span
                      className={cn(
                        'text-[11px] font-medium tabular-nums',
                        simEndpoint.delta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400',
                      )}
                    >
                      {simEndpoint.delta > 0 ? '+' : ''}
                      {formatCompact(simEndpoint.delta)} vs base
                    </span>
                  )}
                </div>
                <div
                  className={cn(
                    'text-lg font-semibold tabular-nums leading-tight',
                    (simEndpoint?.balance ?? 0) >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400',
                  )}
                >
                  {formatCurrency(simEndpoint?.balance ?? 0, baseCurrency)}
                </div>
                {crossesZero ? (
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    Crosses zero in {crossesZero.label}
                  </div>
                ) : baseEndpoint && (
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    Baseline: {formatCurrency(baseEndpoint.balance, baseCurrency)}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Chart or Table */}
        {points.length === 0 ? (
          <div className="h-[260px] flex items-center justify-center text-sm text-muted-foreground">
            No data in this range yet. Add transactions or widen the range.
          </div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground text-left">
                  <th className="py-2 px-3 font-medium">Period</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium text-right">Balance</th>
                  <th className="py-2 px-3 font-medium text-right">Revenue</th>
                  <th className="py-2 px-3 font-medium text-right">Expense</th>
                  <th className="py-2 px-3 font-medium text-right">Investment</th>
                  <th className="py-2 px-3 font-medium text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 tabular-nums">
                {visiblePoints.map((p) => {
                  const isToday = p.label === todayDate;
                  return (
                    <tr
                      key={p.date}
                      tabIndex={0}
                      role="button"
                      onClick={() => onBucketClick?.(p)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onBucketClick?.(p);
                        }
                      }}
                      className="hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3 font-medium whitespace-nowrap">
                        {p.label}
                        {isToday && (
                          <span className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400">
                            Today
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-muted-foreground">
                        {p.projected ? 'Forecast' : 'Actual'}
                      </td>
                      <td className={cn('py-2 px-3 text-right font-medium', p.balance < 0 && 'text-red-600 dark:text-red-400')}>
                        {formatCurrency(p.balance, baseCurrency)}
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400">
                        {p.revenue > 0 ? `+${formatCurrency(p.revenue, baseCurrency)}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-red-600 dark:text-red-400">
                        {Math.abs(p.expense) > 0 ? `-${formatCurrency(Math.abs(p.expense), baseCurrency)}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-amber-600 dark:text-amber-400">
                        {Math.abs(p.investment) > 0 ? `-${formatCurrency(Math.abs(p.investment), baseCurrency)}` : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2 px-3 text-right font-semibold',
                          p.net > 0 ? 'text-emerald-600 dark:text-emerald-400'
                            : p.net < 0 ? 'text-red-600 dark:text-red-400'
                            : 'text-muted-foreground',
                        )}
                      >
                        {p.net >= 0 ? '+' : ''}
                        {formatCurrency(p.net, baseCurrency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            role="region"
            aria-label={`Cashflow and balance chart across ${visiblePoints.length} periods in ${baseCurrency}. Click any period to inspect transactions, or switch to Table view for keyboard navigation.`}
          >
            {/* Zoom indicator banner when brushed */}
            {isZoomed && (
              <div className="flex items-center justify-between gap-2 mb-2 px-1 text-[11px] text-muted-foreground">
                <span>
                  Showing <strong className="text-foreground">{visiblePoints[0]?.label}</strong> –{' '}
                  <strong className="text-foreground">{visiblePoints[visiblePoints.length - 1]?.label}</strong>{' '}
                  ({visiblePoints.length} of {points.length} periods)
                </span>
                <button
                  type="button"
                  onClick={() => setBrushState({ len: points.length, start: 0, end: points.length - 1 })}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                >
                  Show all {points.length}
                </button>
              </div>
            )}

            {/* PANEL 1: Cash Balance (Stock — dedicated Y-axis) */}
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/85">
                Cash balance
              </span>
              {showSmartBand && (
                <span className="text-[10px] text-muted-foreground">
                  Shaded band: P15–P85 forecast range
                </span>
              )}
            </div>
            <div className="h-[185px] -mx-2 cursor-pointer">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={visibleData}
                  syncId="cashflow-sync"
                  margin={{ top: 8, right: 16, left: 4, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <ChartGradients />
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} opacity={0.4} vertical={false} />
                  <XAxis dataKey="label" hide />
                  <YAxis
                    stroke={CHART.axis}
                    tick={{ fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatCompact(v)}
                    width={54}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    cursor={{ stroke: CHART.cash, strokeOpacity: 0.35, strokeDasharray: '3 3' }}
                    content={
                      <ChartTooltip
                        include={(k) => k === 'histBalance' || k === 'projBalance' || k === 'simBalance'}
                        labelMap={balanceTooltipLabelMap}
                        extraRows={balanceExtraRows}
                        footer="Click period to inspect items"
                      />
                    }
                  />
                  <ReferenceLine
                    y={0}
                    stroke={anyVisibleNegativeBalance ? CHART.expense : CHART.axis}
                    strokeOpacity={anyVisibleNegativeBalance ? 0.55 : 0.3}
                    strokeDasharray={anyVisibleNegativeBalance ? '4 3' : undefined}
                  />
                  {hasProjected && todayInVisible && todayDate && (
                    <ReferenceLine
                      x={todayDate}
                      stroke={CHART.cash}
                      strokeDasharray="2 4"
                      strokeOpacity={0.6}
                      label={{ value: 'Today', position: 'insideTopRight', fill: CHART.cash, fontSize: 10 }}
                    />
                  )}

                  {/* Honest P15-P85 confidence band (Smart forecast mode only) */}
                  {showSmartBand && !hiddenSeries.has('band') && (
                    <Area
                      type="monotone"
                      dataKey="activeBand"
                      stroke="none"
                      fill={`url(#${GRADIENT_IDS.cashBand})`}
                      fillOpacity={seriesOpacity('band', 1)}
                      isAnimationActive={false}
                      activeDot={false}
                      connectNulls
                    />
                  )}

                  {/* Historical balance — solid */}
                  {!hiddenSeries.has('balance') && (
                    <Line
                      type="monotone"
                      dataKey="histBalance"
                      stroke={CHART.cash}
                      strokeWidth={2.25}
                      strokeOpacity={seriesOpacity('balance', 1)}
                      dot={false}
                      activeDot={{ r: 4, fill: CHART.cash, stroke: 'var(--background)', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                  )}

                  {/* Projected balance — dashed (fades to ghost baseline when What-If is active) */}
                  {hasProjected && !hiddenSeries.has('forecast') && (
                    <Line
                      type="monotone"
                      dataKey="projBalance"
                      stroke={CHART.cash}
                      strokeWidth={hasSimulationDelta ? 1.75 : 2.25}
                      strokeOpacity={hasSimulationDelta ? 0.35 : seriesOpacity('forecast', 1)}
                      strokeDasharray={hasSimulationDelta ? '3 4' : '5 4'}
                      dot={false}
                      activeDot={{ r: 3.5, fill: CHART.cash, stroke: 'var(--background)', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                  )}

                  {/* Live What-If simulated balance */}
                  {hasSimulationDelta && (
                    <Line
                      type="monotone"
                      dataKey="simBalance"
                      stroke={CHART.cashSoft}
                      strokeWidth={2.5}
                      strokeDasharray="6 3"
                      dot={false}
                      activeDot={{ r: 4.5, fill: CHART.cashSoft, stroke: 'var(--background)', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* PANEL 2: Periodic Cashflows (Flows — dedicated Y-axis, never squashed) */}
            <div className="flex items-center justify-between px-1 mt-3 mb-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/85">
                Periodic cashflows
              </span>
              <span className="text-[10px] text-muted-foreground">
                Click any period to inspect items
              </span>
            </div>
            <div className="h-[215px] -mx-2 cursor-pointer">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={visibleData}
                  syncId="cashflow-sync"
                  stackOffset="sign"
                  margin={{ top: 6, right: 16, left: 4, bottom: 0 }}
                  onClick={handleChartClick}
                >
                  <defs>
                    <pattern id="cf-hatch-rev" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                      <rect width="6" height="6" fill={CHART.revenue} fillOpacity="0.22" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={CHART.revenue} strokeWidth="2" strokeOpacity="0.55" />
                    </pattern>
                    <pattern id="cf-hatch-exp" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                      <rect width="6" height="6" fill={CHART.expense} fillOpacity="0.22" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={CHART.expense} strokeWidth="2" strokeOpacity="0.55" />
                    </pattern>
                    <pattern id="cf-hatch-expected" width="6" height="6" patternTransform="rotate(-45 0 0)" patternUnits="userSpaceOnUse">
                      <rect width="6" height="6" fill={CHART.expense} fillOpacity="0.1" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={CHART.expense} strokeWidth="1.5" strokeOpacity="0.4" />
                    </pattern>
                    <pattern id="cf-hatch-inv" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                      <rect width="6" height="6" fill={CHART.investment} fillOpacity="0.22" />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={CHART.investment} strokeWidth="2" strokeOpacity="0.55" />
                    </pattern>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} opacity={0.4} vertical={false} />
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
                    width={54}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--muted)', opacity: 0.35 }}
                    content={
                      <ChartTooltip
                        include={flowTooltipInclude}
                        labelMap={flowTooltipLabelMap}
                        extraRows={flowExtraRows}
                        absValues
                        footer="Click period to inspect items"
                      />
                    }
                  />
                  <ReferenceLine y={0} stroke={CHART.axis} strokeOpacity={0.45} />
                  {hasProjected && todayInVisible && todayDate && (
                    <ReferenceLine
                      x={todayDate}
                      stroke={CHART.cash}
                      strokeDasharray="2 4"
                      strokeOpacity={0.6}
                    />
                  )}

                  {/* Revenue bar (positive) */}
                  {!hiddenSeries.has('revenue') && (
                    <Bar dataKey="revenue" stackId="flow" radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                      {visiblePoints.map((entry, i) => (
                        <Cell
                          key={`r-${i}`}
                          fill={entry.projected ? 'url(#cf-hatch-rev)' : CHART.revenue}
                          fillOpacity={seriesOpacity('revenue', entry.projected ? 0.9 : 0.92)}
                        />
                      ))}
                    </Bar>
                  )}

                  {/* Expense bars */}
                  {breakdownMode === 'entry' ? (
                    <>
                      {!hiddenSeries.has('expense') && (
                        <Bar dataKey="scheduledExpenseSigned" name="Expense" stackId="flow" radius={[0, 0, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                          {visiblePoints.map((entry, i) => (
                            <Cell
                              key={`e-${i}`}
                              fill={entry.projected ? 'url(#cf-hatch-exp)' : CHART.expense}
                              fillOpacity={seriesOpacity('expense', entry.projected ? 0.9 : 0.92)}
                            />
                          ))}
                        </Bar>
                      )}
                      {hasProjected && hasVariableForecast && !hiddenSeries.has('expected') && (
                        <Bar dataKey="expectedExpenseSigned" name={expectedExpenseLabel} stackId="flow" radius={[0, 0, 3, 3]} maxBarSize={34} isAnimationActive={false}>
                          {visiblePoints.map((_, i) => (
                            <Cell
                              key={`ev-${i}`}
                              fill="url(#cf-hatch-expected)"
                              fillOpacity={seriesOpacity('expected', 0.95)}
                            />
                          ))}
                        </Bar>
                      )}
                    </>
                  ) : (
                    expenseCategories.map((cat) => {
                      const seriesKey = `${CAT_PREFIX}${cat}`;
                      if (hiddenSeries.has(seriesKey)) return null;
                      const color = categoryColors.get(cat) ?? CHART.expense;
                      return (
                        <Bar
                          key={cat}
                          dataKey={seriesKey}
                          name={cat}
                          stackId="flow"
                          fill={color}
                          maxBarSize={34}
                          isAnimationActive={false}
                        >
                          {visiblePoints.map((entry, i) => (
                            <Cell
                              key={`${cat}-${i}`}
                              fill={color}
                              fillOpacity={seriesOpacity(seriesKey, entry.projected ? 0.45 : 0.9)}
                            />
                          ))}
                        </Bar>
                      );
                    })
                  )}

                  {/* Investment bar (negative) */}
                  {!hiddenSeries.has('investment') && (
                    <Bar dataKey="investment" stackId="flow" radius={[0, 0, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                      {visiblePoints.map((entry, i) => (
                        <Cell
                          key={`i-${i}`}
                          fill={entry.projected ? 'url(#cf-hatch-inv)' : CHART.investment}
                          fillOpacity={seriesOpacity('investment', entry.projected ? 0.9 : 0.88)}
                        />
                      ))}
                    </Bar>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Dedicated full-range Brush navigator (drives BOTH panels identically) */}
            {points.length > 24 && (
              <div className="h-[34px] mt-1 -mx-2">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data} margin={{ top: 2, right: 16, left: 58, bottom: 0 }}>
                    <Brush
                      dataKey="label"
                      height={26}
                      stroke={CHART.cash}
                      fill="var(--card)"
                      travellerWidth={8}
                      startIndex={activeBrush.start}
                      endIndex={activeBrush.end}
                      onChange={(e: { startIndex?: number; endIndex?: number } | null) => {
                        if (e && typeof e.startIndex === 'number' && typeof e.endIndex === 'number') {
                          setBrushState({ len: points.length, start: e.startIndex, end: e.endIndex });
                        }
                      }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Interactive legend (hover to spotlight, click to toggle) */}
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-1.5 mt-3 text-[11px] text-muted-foreground"
              role="group"
              aria-label="Toggle or highlight chart series"
            >
              <InteractiveLegendItem
                seriesKey="revenue"
                color={CHART.revenue}
                label="Revenue"
                hidden={hiddenSeries.has('revenue')}
                active={hoveredSeries === 'revenue'}
                onHover={setHoveredSeries}
                onToggle={toggleSeries}
              />
              {breakdownMode === 'entry' ? (
                <>
                  <InteractiveLegendItem
                    seriesKey="expense"
                    color={CHART.expense}
                    label="Expense"
                    hidden={hiddenSeries.has('expense')}
                    active={hoveredSeries === 'expense'}
                    onHover={setHoveredSeries}
                    onToggle={toggleSeries}
                  />
                  {hasProjected && hasVariableForecast && (
                    <InteractiveLegendItem
                      seriesKey="expected"
                      color={CHART.expense}
                      label={expectedExpenseLabel}
                      hatched
                      hidden={hiddenSeries.has('expected')}
                      active={hoveredSeries === 'expected'}
                      onHover={setHoveredSeries}
                      onToggle={toggleSeries}
                    />
                  )}
                </>
              ) : (
                expenseCategories.map(cat => {
                  const key = `${CAT_PREFIX}${cat}`;
                  return (
                    <InteractiveLegendItem
                      key={cat}
                      seriesKey={key}
                      color={categoryColors.get(cat) ?? CHART.expense}
                      label={cat}
                      hidden={hiddenSeries.has(key)}
                      active={hoveredSeries === key}
                      onHover={setHoveredSeries}
                      onToggle={toggleSeries}
                    />
                  );
                })
              )}
              <InteractiveLegendItem
                seriesKey="investment"
                color={CHART.investment}
                label="Investment"
                hidden={hiddenSeries.has('investment')}
                active={hoveredSeries === 'investment'}
                onHover={setHoveredSeries}
                onToggle={toggleSeries}
              />
              <InteractiveLegendItem
                seriesKey="balance"
                color={CHART.cash}
                label="Balance"
                line
                hidden={hiddenSeries.has('balance')}
                active={hoveredSeries === 'balance'}
                onHover={setHoveredSeries}
                onToggle={toggleSeries}
              />
              {hasProjected && (
                <InteractiveLegendItem
                  seriesKey="forecast"
                  color={CHART.cash}
                  label={hasSimulationDelta ? 'Baseline' : 'Forecast'}
                  dashedLine
                  hidden={hiddenSeries.has('forecast')}
                  active={hoveredSeries === 'forecast'}
                  onHover={setHoveredSeries}
                  onToggle={toggleSeries}
                />
              )}
              {hasSimulationDelta && (
                <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-foreground font-medium">
                  <span className="h-0 w-3 border-t-2 border-dashed" style={{ borderColor: CHART.cashSoft }} />
                  What-if
                </span>
              )}
              {showSmartBand && (
                <InteractiveLegendItem
                  seriesKey="band"
                  color={CHART.cash}
                  label="P15–P85 band"
                  band
                  hidden={hiddenSeries.has('band')}
                  active={hoveredSeries === 'band'}
                  onHover={setHoveredSeries}
                  onToggle={toggleSeries}
                />
              )}
              {hasProjected && (
                <span className="ml-auto text-[10px] text-muted-foreground/75">
                  Hatched bars = forecast
                </span>
              )}
            </div>
          </div>
        )}

        {/* Integrated 4 highlights strip (reacts to brush zoom) */}
        {highlights.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-5 pt-7 items-end">
            {highlights.map((item) => {
              const hasDelta = item.delta !== undefined && Math.abs(item.delta) >= 0.1;
              const deltaUp = (item.delta ?? 0) > 0;
              const isGood = item.invertDelta ? !deltaUp : deltaUp;
              const DeltaIcon = deltaUp ? TrendingUp : TrendingDown;

              return (
                <div key={item.label} className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {item.dotColor && (
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/85 truncate">
                      {item.label}
                    </span>
                    {hasDelta && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ml-auto shrink-0',
                          isGood
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400',
                        )}
                      >
                        <DeltaIcon className="h-3 w-3" aria-hidden="true" />
                        {deltaUp ? '+' : '-'}
                        {Math.abs(item.delta!).toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-1.5">
                    <span
                      className={cn(
                        'tracking-tight tabular-nums leading-none',
                        item.featured
                          ? 'text-[28px] font-semibold'
                          : 'text-2xl font-medium',
                        item.tone === 'negative' && 'text-red-600 dark:text-red-400',
                        item.tone === 'warning' && 'text-amber-600 dark:text-amber-400',
                        (!item.tone || item.tone === 'default' || item.tone === 'positive') && 'text-foreground',
                      )}
                    >
                      {item.value}
                    </span>
                    {item.unit && (
                      <span className="text-xs font-normal text-muted-foreground/80">
                        {item.unit}
                      </span>
                    )}
                  </div>
                  {item.subValue && (
                    <div className="text-xs text-muted-foreground/75 mt-1.5 truncate">
                      {item.subValue}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function InteractiveLegendItem({
  seriesKey,
  color,
  label,
  line,
  dashedLine,
  hatched,
  band,
  hidden,
  active,
  onHover,
  onToggle,
}: {
  seriesKey: string;
  color: string;
  label: string;
  line?: boolean;
  dashedLine?: boolean;
  hatched?: boolean;
  band?: boolean;
  hidden: boolean;
  active: boolean;
  onHover: (k: string | null) => void;
  onToggle: (k: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={!hidden}
      onMouseEnter={() => onHover(seriesKey)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(seriesKey)}
      onBlur={() => onHover(null)}
      onClick={() => onToggle(seriesKey)}
      title={hidden ? `Show ${label}` : `Hide ${label}`}
      className={cn(
        'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        hidden
          ? 'opacity-40 line-through'
          : active
            ? 'bg-muted/80 text-foreground'
            : 'hover:bg-muted/50 hover:text-foreground',
      )}
    >
      {line ? (
        <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
      ) : dashedLine ? (
        <span className="h-0 w-3 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : band ? (
        <span
          className="h-2.5 w-3 rounded-xs border border-blue-500/30"
          style={{ backgroundColor: color, opacity: 0.28 }}
        />
      ) : hatched ? (
        <span
          className="h-2.5 w-2.5 rounded-xs border"
          style={{
            borderColor: color,
            backgroundImage: `repeating-linear-gradient(-45deg, ${color}55 0 2px, transparent 2px 4px)`,
          }}
        />
      ) : (
        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
      )}
      <span>{label}</span>
    </button>
  );
}

function SliderControl({
  label,
  value,
  onChange,
  min,
  max,
  step,
  format,
  hint,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
          {label}
        </label>
        <Badge variant="outline" className="text-xs font-mono tabular-nums">
          {format(value)}
        </Badge>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full appearance-none bg-muted cursor-pointer accent-blue-500"
      />
      {hint && <div className="text-[10px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
