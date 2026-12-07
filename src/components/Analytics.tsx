import { useCallback, useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { useCashflowSeries, pickDrilldown } from '@/hooks/useCashflowSeries';
import { useCategoryAggregates } from '@/hooks/useCategoryAggregates';
import type {
  AnalyticsFilters,
  BreakdownMode,
  CashflowPoint,
  DashboardProjectionDefaults,
  ForecastMode,
  RangePreset,
} from '@/lib/analytics/types';
import { buildAnalyticsFilters, DEFAULT_FILTERS } from '@/lib/analytics/types';
import { type Granularity } from '@/lib/analytics/buckets';
import { ControlBar } from './analytics/ControlBar';
import { CashflowChart } from './analytics/CashflowChart';
import { CategoryInsights, type CategoryInsightsFilterState } from './analytics/CategoryInsights';
import { RecurringSection } from './analytics/RecurringSection';
import { ProjectsPerformance } from './analytics/ProjectsPerformance';
import { TransactionDrawer, type DrawerPayload } from './analytics/TransactionDrawer';

const FILTERS_KEY = 'budgetTracker_analyticsFilters_v1';
const CATEGORY_FILTERS_KEY = 'budgetTracker_categoryFilters_v1';

const VALID_PRESETS: RangePreset[] = ['1M', '3M', '6M', '1Y', 'YTD', 'ALL'];
const VALID_GRANULARITIES: Granularity[] = ['daily', 'weekly', 'monthly'];

const DEFAULT_CATEGORY_FILTERS: CategoryInsightsFilterState = {
  preset: '6M',
  customFrom: null,
  customTo: null,
  granularity: 'monthly',
  showProjects: true,
  showUncategorised: true,
  paidOnly: true,
};

function loadCategoryFilters(): CategoryInsightsFilterState {
  try {
    const raw = localStorage.getItem(CATEGORY_FILTERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CategoryInsightsFilterState>;
      return {
        preset: parsed.preset && VALID_PRESETS.includes(parsed.preset) ? parsed.preset : DEFAULT_CATEGORY_FILTERS.preset,
        customFrom: typeof parsed.customFrom === 'string' ? parsed.customFrom : null,
        customTo: typeof parsed.customTo === 'string' ? parsed.customTo : null,
        granularity: parsed.granularity && VALID_GRANULARITIES.includes(parsed.granularity)
          ? parsed.granularity
          : DEFAULT_CATEGORY_FILTERS.granularity,
        showProjects: typeof parsed.showProjects === 'boolean'
          ? parsed.showProjects
          : DEFAULT_CATEGORY_FILTERS.showProjects,
        showUncategorised: typeof parsed.showUncategorised === 'boolean'
          ? parsed.showUncategorised
          : DEFAULT_CATEGORY_FILTERS.showUncategorised,
        paidOnly: typeof parsed.paidOnly === 'boolean'
          ? parsed.paidOnly
          : DEFAULT_CATEGORY_FILTERS.paidOnly,
      };
    }
  } catch { /* ignore */ }
  return DEFAULT_CATEGORY_FILTERS;
}

function saveCategoryFilters(f: CategoryInsightsFilterState) {
  try {
    localStorage.setItem(CATEGORY_FILTERS_KEY, JSON.stringify(f));
  } catch { /* ignore */ }
}

function loadFilters(dashboardProjection: DashboardProjectionDefaults): AnalyticsFilters {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AnalyticsFilters>;
      return buildAnalyticsFilters(parsed, dashboardProjection);
    }
  } catch { /* ignore */ }
  return buildAnalyticsFilters(null, dashboardProjection);
}

function saveFilters(f: AnalyticsFilters) {
  try {
    // Persist analytics-specific preferences only; forecast defaults come from Dashboard projection
    const { projectionMonths: _pm, customTo: _ct, ...persisted } = f;
    void _pm;
    void _ct;
    localStorage.setItem(FILTERS_KEY, JSON.stringify(persisted));
  } catch { /* ignore */ }
}

export function Analytics() {
  const data = useData();
  const dashboardKey = `${data.projectionMonths}|${data.projectionDate ?? ''}`;
  const [baseFilters, setBaseFilters] = useState<AnalyticsFilters>(() =>
    loadFilters({
      projectionMonths: data.projectionMonths,
      projectionDate: data.projectionDate,
    }),
  );
  const [forecastOverride, setForecastOverride] = useState<{
    key: string;
    projectionMonths: number;
    customTo: string | null;
  } | null>(null);
  const [categoryFilters, setCategoryFilters] = useState<CategoryInsightsFilterState>(() => loadCategoryFilters());
  const [drawer, setDrawer] = useState<DrawerPayload | null>(null);

  const updateCategoryFilters = useCallback((next: CategoryInsightsFilterState) => {
    setCategoryFilters(next);
    saveCategoryFilters(next);
  }, []);

  const filters = useMemo<AnalyticsFilters>(() => {
    const activeOverride = forecastOverride?.key === dashboardKey ? forecastOverride : null;
    return {
      ...baseFilters,
      projectionMonths: activeOverride ? activeOverride.projectionMonths : data.projectionMonths,
      customTo: activeOverride ? activeOverride.customTo : (data.projectionDate || null),
    };
  }, [baseFilters, forecastOverride, dashboardKey, data.projectionMonths, data.projectionDate]);

  const updateFilters = useCallback((f: AnalyticsFilters) => {
    setBaseFilters(f);
    if (f.projectionMonths !== filters.projectionMonths || f.customTo !== filters.customTo) {
      setForecastOverride({
        key: dashboardKey,
        projectionMonths: f.projectionMonths,
        customTo: f.customTo,
      });
    }
    saveFilters(f);
  }, [dashboardKey, filters.projectionMonths, filters.customTo]);

  const setBreakdownMode = useCallback((mode: BreakdownMode) => {
    updateFilters({ ...filters, breakdownMode: mode });
  }, [filters, updateFilters]);

  const setNetProjects = useCallback((netProjects: boolean) => {
    updateFilters({ ...filters, netProjects });
  }, [filters, updateFilters]);

  const setForecastMode = useCallback((forecastMode: ForecastMode) => {
    updateFilters({ ...filters, forecastMode });
  }, [filters, updateFilters]);

  const categoryAnalyticsFilters = useMemo<AnalyticsFilters>(() => ({
    ...DEFAULT_FILTERS,
    preset: categoryFilters.preset,
    customFrom: categoryFilters.customFrom,
    customTo: categoryFilters.customTo,
    granularity: categoryFilters.granularity,
    projectionMonths: 0,
    include: {
      ...DEFAULT_FILTERS.include,
      projects: categoryFilters.showProjects,
    },
  }), [categoryFilters]);

  const cf = useCashflowSeries(filters);
  const cats = useCategoryAggregates(categoryAnalyticsFilters, {
    types: ['expense'],
    topN: 8,
    includeUncategorised: categoryFilters.showUncategorised,
    paidOnly: categoryFilters.paidOnly,
  });

  const openBucket = useCallback((point: CashflowPoint) => {
    const idx = cf.bucketIndex[point.date];
    const drill = idx
      ? pickDrilldown(idx, data)
      : { transactions: [], projectItems: [], recurring: [] };

    const forecastNote = point.projected && point.expectedExpense > 0
      ? {
          label: filters.forecastMode === 'estimate'
            ? (cf.estimateLabel === 'Estimate' ? 'Spending estimate' : cf.estimateLabel)
            : 'Expected variable spending',
          amount: point.expectedExpense,
          description: filters.forecastMode === 'estimate'
            ? 'Daily-prorated allowance from your active spending estimates in Transactions → Recurring.'
            : 'Statistical forecast from your past non-recurring, non-project spending (damped trend model).',
        }
      : undefined;

    const itemCount = drill.transactions.length + drill.projectItems.length + drill.recurring.length;
    setDrawer({
      title: `Activity · ${point.label}`,
      subtitle: forecastNote
        ? `${itemCount} scheduled item${itemCount !== 1 ? 's' : ''} + forecasted variable spending`
        : `${itemCount} item${itemCount !== 1 ? 's' : ''}`,
      transactions: drill.transactions,
      projectItems: drill.projectItems,
      recurring: drill.recurring,
      forecastNote,
    });
  }, [cf.bucketIndex, cf.estimateLabel, data, filters.forecastMode]);

  const openCategory = useCallback((category: string) => {
    const ids = cats.catIndex[category] ?? [];
    const piIds = cats.catProjectItemIndex[category] ?? [];
    const idSet = new Set(ids);
    const piSet = new Set(piIds);
    const txs = data.transactions.filter(t => idSet.has(t.id));
    const pis = data.projectItems.filter(p => piSet.has(p.id));
    const totalCount = txs.length + pis.length;
    setDrawer({
      title: `Category · ${category}`,
      subtitle: `${totalCount} item${totalCount !== 1 ? 's' : ''} in selected range`,
      transactions: txs,
      projectItems: pis,
      recurring: [],
    });
  }, [cats.catIndex, cats.catProjectItemIndex, data]);

  const openCategoryPeriod = useCallback((bucketDate: string, bucketLabel: string, focusedCategory?: string | null) => {
    const byCat = cats.bucketCategoryIndex[bucketDate] ?? {};
    const txIdSet = new Set<string>();
    const piIdSet = new Set<string>();

    if (focusedCategory) {
      const slice = byCat[focusedCategory];
      slice?.txIds.forEach(id => txIdSet.add(id));
      slice?.projectItemIds.forEach(id => piIdSet.add(id));
    } else {
      for (const slice of Object.values(byCat)) {
        slice.txIds.forEach(id => txIdSet.add(id));
        slice.projectItemIds.forEach(id => piIdSet.add(id));
      }
    }

    const txs = data.transactions.filter(t => txIdSet.has(t.id));
    const pis = data.projectItems.filter(p => piIdSet.has(p.id));
    const totalCount = txs.length + pis.length;

    setDrawer({
      title: focusedCategory ? `${focusedCategory} · ${bucketLabel}` : `Spending · ${bucketLabel}`,
      subtitle: `${totalCount} item${totalCount !== 1 ? 's' : ''} in period`,
      transactions: txs,
      projectItems: pis,
      recurring: [],
    });
  }, [cats.bucketCategoryIndex, data]);

  const openProject = useCallback((projectId: string, projectName: string) => {
    const ignoredEstimateIds = new Set(
      data.projectItems.filter(i => i.isEstimate && i.ignored && i.projectId === projectId).map(i => i.id),
    );
    const pis = data.projectItems.filter(
      pi => pi.projectId === projectId
        && !pi.isEstimate
        && !pi.ignored
        && !pi.linkedTransactionId
        && !(pi.parentEstimateId && ignoredEstimateIds.has(pi.parentEstimateId)),
    );
    const txs = data.transactions.filter(
      tx => tx.projectId === projectId
        && !tx.ignored
        && !(tx.estimateBudgetId && ignoredEstimateIds.has(tx.estimateBudgetId)),
    );
    const totalCount = txs.length + pis.length;
    setDrawer({
      title: `Project · ${projectName}`,
      subtitle: `${totalCount} item${totalCount !== 1 ? 's' : ''}`,
      transactions: txs,
      projectItems: pis,
      recurring: [],
    });
  }, [data.projectItems, data.transactions]);

  const openProjectCategory = useCallback((category: string) => {
    const activeProjectIds = new Set(data.projects.filter(p => !p.ignored).map(p => p.id));
    const estimateById = new Map(
      data.projectItems.filter(i => i.isEstimate).map(i => [i.id, i]),
    );
    const ignoredEstimateIds = new Set(
      data.projectItems.filter(i => i.isEstimate && i.ignored).map(i => i.id),
    );

    const pis = data.projectItems.filter(pi => {
      if (!activeProjectIds.has(pi.projectId) || pi.isEstimate || pi.ignored) return false;
      if (pi.parentEstimateId && ignoredEstimateIds.has(pi.parentEstimateId)) return false;
      if (pi.type !== 'expense' && pi.type !== 'investment') return false;
      const parentEst = pi.parentEstimateId ? estimateById.get(pi.parentEstimateId) : undefined;
      const cat = pi.category?.trim() || parentEst?.category?.trim() || 'Uncategorized';
      return cat === category;
    });

    setDrawer({
      title: `Project category · ${category}`,
      subtitle: `${pis.length} item${pis.length !== 1 ? 's' : ''} across active projects`,
      transactions: [],
      projectItems: pis,
      recurring: [],
    });
  }, [data.projectItems, data.projects]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Track cashflow &amp; forecasts, explore spending patterns, and inspect commitments &amp; projects
        </p>
      </div>

      {/* 1. Cashflow & Balance (macro picture + 4 KPIs + synchronized Balance & Flows + inline What-If) */}
      <CashflowChart
        points={cf.points}
        todayIdx={cf.todayIdx}
        granularity={cf.range.granularity}
        currentCash={cf.currentCash}
        avgMonthlyBurn={cf.avgMonthlyBurn}
        avgMonthlyRevenue={cf.avgMonthlyRevenue}
        accountCount={data.accounts.length}
        breakdownMode={filters.breakdownMode}
        onBreakdownModeChange={setBreakdownMode}
        netProjects={filters.netProjects}
        onNetProjectsChange={setNetProjects}
        forecastMode={filters.forecastMode}
        onForecastModeChange={setForecastMode}
        hasVariableForecast={cf.hasVariableForecast}
        hasEstimates={cf.hasEstimates}
        estimateLabel={cf.estimateLabel}
        expenseCategories={cf.expenseCategories}
        controls={<ControlBar filters={filters} onChange={updateFilters} embedded />}
        onBucketClick={openBucket}
      />

      {/* 2. Category Insights (past-only spending breakdown + stacked bar over time) */}
      <CategoryInsights
        data={cats}
        filters={categoryFilters}
        onFiltersChange={updateCategoryFilters}
        onCategoryClick={openCategory}
        onPeriodClick={openCategoryPeriod}
      />

      {/* 3. Recurring Commitments (Next 90 days + Monthly committed flow) */}
      <RecurringSection />

      {/* 4. Projects Performance (active + archived, drillable) */}
      <ProjectsPerformance
        onProjectClick={openProject}
        onProjectCategoryClick={openProjectCategory}
      />

      <TransactionDrawer
        open={!!drawer}
        onClose={() => setDrawer(null)}
        payload={drawer}
      />
    </div>
  );
}
