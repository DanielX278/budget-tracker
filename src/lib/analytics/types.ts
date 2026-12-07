import type { Granularity } from './buckets';

export type RangePreset = '1M' | '3M' | '6M' | '1Y' | 'YTD' | 'ALL';

export type BreakdownMode = 'entry' | 'category';

export type ForecastMode = 'off' | 'estimate' | 'smart';

export interface AnalyticsFilters {
  /** Either a preset (with default forward window) or a fully custom range. */
  preset: RangePreset | 'CUSTOM';
  customFrom: string | null; // ISO date
  customTo: string | null;   // ISO date
  granularity: Granularity;
  breakdownMode: BreakdownMode;
  /** Cancel out matching project revenues & expenses (reimbursements). Default: true. */
  netProjects: boolean;
  /** How to forecast variable/everyday expenses on top of scheduled items: 'smart' (damped ETS), 'estimate' (daily-prorated spending estimates), or 'off' (scheduled only). */
  forecastMode: ForecastMode;
  include: {
    expense: boolean;
    revenue: boolean;
    investment: boolean;
    projects: boolean;
    recurring: boolean;
    ignored: boolean;
  };
  /** Forward projection horizon (months ahead of today; 0 = forecast off). */
  projectionMonths: number;
}

export const DEFAULT_FILTERS: AnalyticsFilters = {
  preset: '6M',
  customFrom: null,
  customTo: null,
  granularity: 'monthly',
  breakdownMode: 'entry',
  netProjects: true,
  forecastMode: 'smart',
  include: {
    expense: true,
    revenue: true,
    investment: true,
    projects: true,
    recurring: true,
    ignored: false,
  },
  projectionMonths: 6,
};

export interface DashboardProjectionDefaults {
  projectionMonths: number;
  projectionDate: string | null;
}

const VALID_GRANULARITIES: Granularity[] = ['daily', 'weekly', 'monthly'];

/**
 * Merges persisted Analytics preferences with the Dashboard's active projection
 * settings so the Dashboard's projection period / custom date always acts as
 * the default forecast horizon and custom forecast end date in Analytics.
 */
export function buildAnalyticsFilters(
  stored: Partial<AnalyticsFilters> | null | undefined,
  dashboardProjection: DashboardProjectionDefaults,
): AnalyticsFilters {
  const granularity: Granularity =
    stored?.granularity && VALID_GRANULARITIES.includes(stored.granularity)
      ? stored.granularity
      : DEFAULT_FILTERS.granularity;

  const breakdownMode: BreakdownMode =
    stored?.breakdownMode === 'category' || stored?.breakdownMode === 'entry'
      ? stored.breakdownMode
      : DEFAULT_FILTERS.breakdownMode;

  const netProjects = typeof stored?.netProjects === 'boolean'
    ? stored.netProjects
    : DEFAULT_FILTERS.netProjects;

  const legacySmart = (stored as { smartForecast?: boolean } | null | undefined)?.smartForecast;
  const forecastMode: ForecastMode =
    stored?.forecastMode === 'off' || stored?.forecastMode === 'estimate' || stored?.forecastMode === 'smart'
      ? stored.forecastMode
      : typeof legacySmart === 'boolean'
        ? (legacySmart ? 'smart' : 'off')
        : DEFAULT_FILTERS.forecastMode;

  return {
    ...DEFAULT_FILTERS,
    ...(stored ?? {}),
    granularity,
    breakdownMode,
    netProjects,
    forecastMode,
    include: { ...DEFAULT_FILTERS.include, ...(stored?.include ?? {}) },
    projectionMonths: dashboardProjection.projectionMonths,
    customTo: dashboardProjection.projectionDate || null,
  };
}

export interface ResolvedRange {
  from: Date;
  to: Date;
  granularity: Granularity;
}

export interface CashflowPoint {
  /** ISO bucket-start date */
  date: string;
  label: string;
  /** True for buckets after today */
  projected: boolean;
  revenue: number;
  /** Negative number (signed) so it stacks below zero (scheduled + expected variable) */
  expense: number;
  /** Positive scheduled (committed) expense in this bucket */
  scheduledExpense: number;
  /** Positive forecasted variable/discretionary expense added in future buckets */
  expectedExpense: number;
  /** Per-category expense totals (positive amounts; top categories + 'Other') */
  expenseByCategory: Record<string, number>;
  investment: number;
  /** Net change in this bucket */
  net: number;
  /** Running cash balance at end of bucket */
  balance: number;
  /** Asymmetric confidence band (only meaningful in projected region) */
  bandLow?: number;
  bandHigh?: number;
}

export interface ScenarioPoint {
  date: string;
  label: string;
  projected: boolean;
  base: number;
  optimistic: number;
  pessimistic: number;
}
