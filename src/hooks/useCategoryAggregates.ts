import { useMemo } from 'react';
import { useData } from '@/contexts/DataContext';
import { convertCurrency } from '@/lib/currency-service';
import {
  bucketKey, bucketLabel, listBuckets,
} from '@/lib/analytics/buckets';
import {
  computeProjectNettingFactors,
  type ProjectFlowTotals,
} from '@/lib/analytics/projectNetting';
import { parseLocalDate } from '@/lib/recurring-matcher';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import type { AnalyticsFilters, ResolvedRange } from '@/lib/analytics/types';
import { resolveRange } from './useCashflowSeries';

const UNCATEGORIZED = 'Uncategorised';

export interface CategoryTotal {
  category: string;
  total: number;
  prevTotal: number;
  delta: number;
  deltaPct: number;
  share: number;
  /** Transaction ids contributing to this category. */
  txIds: string[];
  /** Project item ids contributing to this category. */
  projectItemIds?: string[];
}

export interface CategoryTimeseriesPoint {
  date: string;
  label: string;
  /** category -> CHF spent in this bucket */
  [category: string]: string | number;
}

export interface BucketCategoryIds {
  txIds: string[];
  projectItemIds: string[];
}

export interface UseCategoryAggregatesResult {
  range: ResolvedRange;
  totals: CategoryTotal[];
  topCategories: string[];
  timeseries: CategoryTimeseriesPoint[];
  grandTotal: number;
  /** Used when looking up transactions for drill-down (includes 'Other'). */
  catIndex: Record<string, string[]>;
  /** Used when looking up project items for drill-down (includes 'Other'). */
  catProjectItemIndex: Record<string, string[]>;
  /** Per-bucket, per-display-category (topN + 'Other') item IDs for period-scoped drill-down. */
  bucketCategoryIndex: Record<string, Record<string, BucketCategoryIds>>;
}

interface Options {
  /** Which transaction types to aggregate. Default: expense. */
  types?: Array<'expense' | 'revenue' | 'investment'>;
  /** How many top categories to keep separately; rest collapse to "Other". */
  topN?: number;
  /** Whether to include uncategorised items. Default: true. */
  includeUncategorised?: boolean;
  /** When true (default), only include paid transactions and paid project items. */
  paidOnly?: boolean;
}

export function useCategoryAggregates(
  filters: AnalyticsFilters,
  opts: Options = {},
): UseCategoryAggregatesResult {
  const {
    accounts, transactions, projectItems, projects, baseCurrency, ratesVersion,
  } = useData();
  const rawTypes = opts.types;
  const topN = opts.topN ?? 8;
  const includeUncategorised = opts.includeUncategorised ?? true;
  const paidOnly = opts.paidOnly ?? true;

  return useMemo(() => {
    void ratesVersion;
    const types = rawTypes ?? ['expense'];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const range = resolveRange(filters, today);
    const { from, to, granularity } = range;

    // We only consider HISTORICAL transactions for category analytics (date <= today)
    const histTo = today < to ? today : to;
    const buckets = listBuckets(from, histTo, granularity);

    const accountById = new Map(accounts.map(a => [a.id, a]));
    const allowed = new Set(types);
    const matchTx = (date: Date) => date >= from && date <= histTo;

    // Aggregate
    const totalsMap = new Map<string, number>();
    const catIndex: Record<string, string[]> = {};
    const catProjectItemIndex: Record<string, string[]> = {};
    const bucketCatMap: Record<string, Record<string, number>> = {};
    const rawBucketCatIds: Record<string, Record<string, BucketCategoryIds>> = {};
    for (const b of buckets) {
      bucketCatMap[b] = {};
      rawBucketCatIds[b] = {};
    }

    // Prior period (same length ending at `from`) for delta comparison
    const prevTo = new Date(from);
    prevTo.setDate(prevTo.getDate() - 1);
    const periodMs = histTo.getTime() - from.getTime();
    const prevFrom = new Date(prevTo.getTime() - periodMs);
    const prevTotals = new Map<string, number>();

    const ignoredProjectIds = new Set(
      projects.filter(p => p.ignored).map(p => p.id)
    );
    const ignoredEstimateIds = new Set(
      projectItems.filter(item => item.isEstimate && (item.ignored || ignoredProjectIds.has(item.projectId))).map(item => item.id)
    );
    const isTxIgnored = (tx: (typeof transactions)[number]) => {
      if (tx.ignored) return true;
      if (tx.projectId && ignoredProjectIds.has(tx.projectId)) return true;
      if (tx.estimateBudgetId && ignoredEstimateIds.has(tx.estimateBudgetId)) return true;
      return false;
    };
    const isPiIgnored = (pi: (typeof projectItems)[number]) => {
      if (pi.ignored) return true;
      if (ignoredProjectIds.has(pi.projectId)) return true;
      if (pi.parentEstimateId && ignoredEstimateIds.has(pi.parentEstimateId)) return true;
      return false;
    };

    // Pre-compute per-project netting scales for current and prior periods when netProjects is enabled
    const curProjTotals = new Map<string, ProjectFlowTotals>();
    const prevProjTotals = new Map<string, ProjectFlowTotals>();
    const addProjFlow = (
      map: Map<string, ProjectFlowTotals>,
      projectId: string,
      type: 'revenue' | 'expense',
      chf: number,
    ) => {
      const cur = map.get(projectId) ?? { revenue: 0, expense: 0 };
      if (type === 'revenue') cur.revenue += chf;
      else cur.expense += chf;
      map.set(projectId, cur);
    };

    if (filters.netProjects && filters.include.projects && allowed.has('expense')) {
      for (const tx of transactions) {
        if (!tx.projectId) continue;
        if (paidOnly && !tx.paid) continue;
        if (!filters.include.ignored && isTxIgnored(tx)) continue;
        const eff = getEffectiveCashflowType(tx, accountById);
        if (eff !== 'expense' && eff !== 'revenue') continue;
        const d = parseLocalDate(tx.date);
        const chf = convertCurrency(tx.amount, tx.currency, baseCurrency);
        if (matchTx(d)) addProjFlow(curProjTotals, tx.projectId, eff, chf);
        else if (d >= prevFrom && d <= prevTo) addProjFlow(prevProjTotals, tx.projectId, eff, chf);
      }
      for (const pi of projectItems) {
        if (pi.linkedTransactionId || pi.isEstimate) continue;
        if (paidOnly && !pi.paid) continue;
        if (!filters.include.ignored && isPiIgnored(pi)) continue;
        if (pi.type !== 'expense' && pi.type !== 'revenue') continue;
        const d = pi.paidDate ? parseLocalDate(pi.paidDate) : (pi.date ? parseLocalDate(pi.date) : new Date(today));
        const chf = convertCurrency(pi.amount, pi.currency, baseCurrency);
        if (matchTx(d)) addProjFlow(curProjTotals, pi.projectId, pi.type, chf);
        else if (d >= prevFrom && d <= prevTo) addProjFlow(prevProjTotals, pi.projectId, pi.type, chf);
      }
    }

    const curNetting = filters.netProjects && filters.include.projects ? computeProjectNettingFactors(curProjTotals) : null;
    const prevNetting = filters.netProjects && filters.include.projects ? computeProjectNettingFactors(prevProjTotals) : null;
    const getScale = (
      factors: ReturnType<typeof computeProjectNettingFactors> | null,
      projectId: string | undefined,
      type: 'expense' | 'revenue' | 'investment',
    ) => {
      if (!factors || !projectId) return 1;
      const f = factors.get(projectId);
      if (!f) return 1;
      if (type === 'expense') return f.expenseScale;
      if (type === 'revenue') return f.revenueScale;
      return 1;
    };

    // 1. Transactions
    for (const tx of transactions) {
      if (!filters.include.ignored && isTxIgnored(tx)) continue;
      if (!filters.include.projects && tx.projectId) continue;
      const eff = getEffectiveCashflowType(tx, accountById);
      if (!eff || !allowed.has(eff)) continue;
      if (paidOnly && !tx.paid) continue;
      const d = parseLocalDate(tx.date);
      const rawChf = convertCurrency(tx.amount, tx.currency, baseCurrency);

      // If a transaction is assigned to a project, the project name always wins in Category Insights
      let cat = '';
      if (tx.projectId) {
        const proj = projects.find(p => p.id === tx.projectId);
        cat = proj ? proj.name : UNCATEGORIZED;
      } else {
        const rawCat = tx.category && tx.category.trim();
        const lowerCat = rawCat ? rawCat.toLowerCase() : '';
        cat = (!rawCat || lowerCat === 'uncategorized' || lowerCat === 'uncategorised') ? UNCATEGORIZED : rawCat;
      }
      if (!includeUncategorised && cat === UNCATEGORIZED) continue;

      if (matchTx(d)) {
        const chf = rawChf * getScale(curNetting, tx.projectId, eff);
        if (chf > 0) {
          totalsMap.set(cat, (totalsMap.get(cat) || 0) + chf);
          if (!catIndex[cat]) catIndex[cat] = [];
          catIndex[cat].push(tx.id);
          const key = bucketKey(d, granularity);
          if (bucketCatMap[key]) {
            bucketCatMap[key][cat] = (bucketCatMap[key][cat] || 0) + chf;
            if (!rawBucketCatIds[key][cat]) {
              rawBucketCatIds[key][cat] = { txIds: [], projectItemIds: [] };
            }
            rawBucketCatIds[key][cat].txIds.push(tx.id);
          }
        }
      } else if (d >= prevFrom && d <= prevTo) {
        const chf = rawChf * getScale(prevNetting, tx.projectId, eff);
        if (chf > 0) prevTotals.set(cat, (prevTotals.get(cat) || 0) + chf);
      }
    }

    // 2. Project items (standalone items)
    if (filters.include.projects) {
      for (const pi of projectItems) {
        if (pi.linkedTransactionId) continue;
        if (pi.isEstimate) continue;
        if (!filters.include.ignored && isPiIgnored(pi)) continue;
        if (pi.type === 'transfer' || !allowed.has(pi.type)) continue;
        if (paidOnly && !pi.paid) continue;

        const d = pi.paidDate ? parseLocalDate(pi.paidDate) : (pi.date ? parseLocalDate(pi.date) : new Date(today));
        const rawChf = convertCurrency(pi.amount, pi.currency, baseCurrency);
        const proj = projects.find(p => p.id === pi.projectId);
        const cat = proj ? proj.name : UNCATEGORIZED;
        if (!includeUncategorised && cat === UNCATEGORIZED) continue;

        if (matchTx(d)) {
          const chf = rawChf * getScale(curNetting, pi.projectId, pi.type);
          if (chf > 0) {
            totalsMap.set(cat, (totalsMap.get(cat) || 0) + chf);
            if (!catProjectItemIndex[cat]) catProjectItemIndex[cat] = [];
            catProjectItemIndex[cat].push(pi.id);
            const key = bucketKey(d, granularity);
            if (bucketCatMap[key]) {
              bucketCatMap[key][cat] = (bucketCatMap[key][cat] || 0) + chf;
              if (!rawBucketCatIds[key][cat]) {
                rawBucketCatIds[key][cat] = { txIds: [], projectItemIds: [] };
              }
              rawBucketCatIds[key][cat].projectItemIds.push(pi.id);
            }
          }
        } else if (d >= prevFrom && d <= prevTo) {
          const chf = rawChf * getScale(prevNetting, pi.projectId, pi.type);
          if (chf > 0) prevTotals.set(cat, (prevTotals.get(cat) || 0) + chf);
        }
      }
    }

    const grandTotal = Array.from(totalsMap.values()).reduce((s, x) => s + x, 0);
    const sorted = Array.from(totalsMap.entries())
      .map(([category, total]) => {
        const prevTotal = prevTotals.get(category) || 0;
        const delta = total - prevTotal;
        const deltaPct = prevTotal > 0 ? (delta / prevTotal) * 100 : (total > 0 ? 100 : 0);
        return {
          category,
          total,
          prevTotal,
          delta,
          deltaPct,
          share: grandTotal > 0 ? total / grandTotal : 0,
          txIds: catIndex[category] || [],
          projectItemIds: catProjectItemIndex[category] || [],
        } as CategoryTotal;
      })
      .sort((a, b) => b.total - a.total);

    const topCategories = sorted.slice(0, topN).map(t => t.category);
    const topSet = new Set(topCategories);

    // Populate 'Other' rollup in catIndex & catProjectItemIndex so clicking 'Other' opens real items
    const otherTxIds: string[] = [];
    const otherPiIds: string[] = [];
    for (const item of sorted.slice(topN)) {
      otherTxIds.push(...(catIndex[item.category] ?? []));
      otherPiIds.push(...(catProjectItemIndex[item.category] ?? []));
    }
    if (otherTxIds.length > 0 || otherPiIds.length > 0) {
      catIndex['Other'] = otherTxIds;
      catProjectItemIndex['Other'] = otherPiIds;
    }

    // Build timeseries with topN + "Other" and bucketCategoryIndex aligned to display keys
    const bucketCategoryIndex: Record<string, Record<string, BucketCategoryIds>> = {};
    const timeseries: CategoryTimeseriesPoint[] = buckets.map(b => {
      const point: CategoryTimeseriesPoint = {
        date: b,
        label: bucketLabel(b, granularity),
      };
      let other = 0;
      const catMap = bucketCatMap[b];
      const bIds: Record<string, BucketCategoryIds> = {};
      for (const [cat, val] of Object.entries(catMap)) {
        const displayKey = topSet.has(cat) ? cat : 'Other';
        if (topSet.has(cat)) point[cat] = val;
        else other += val;

        const src = rawBucketCatIds[b]?.[cat];
        if (src) {
          if (!bIds[displayKey]) bIds[displayKey] = { txIds: [], projectItemIds: [] };
          bIds[displayKey].txIds.push(...src.txIds);
          bIds[displayKey].projectItemIds.push(...src.projectItemIds);
        }
      }
      bucketCategoryIndex[b] = bIds;
      // Ensure every top category key exists for stacking
      for (const cat of topCategories) {
        if (!(cat in point)) point[cat] = 0;
      }
      if (other > 0) point['Other'] = other;
      return point;
    });

    return {
      range,
      totals: sorted,
      topCategories,
      timeseries,
      grandTotal,
      catIndex,
      catProjectItemIndex,
      bucketCategoryIndex,
    };
  }, [accounts, transactions, projectItems, projects, filters, rawTypes, topN, includeUncategorised, paidOnly, baseCurrency, ratesVersion]);
}
