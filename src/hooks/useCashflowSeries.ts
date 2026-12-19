import { useMemo } from 'react';
import { useData } from '@/contexts/DataContext';
import { convertCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations, getProjectEmergencyAmount } from '@/lib/estimate-utils';
import {
  bucketKey, bucketLabel, listBuckets,
  stdDev,
  type Granularity,
} from '@/lib/analytics/buckets';
import {
  countProjectDaysInRange,
  getActiveProjectDayIntervals,
  getEstimateDailyRate,
  getSkippedProjectDayIntervalsForEstimate,
  getUnfulfilledRecurringOccurrences,
  parseLocalDate,
} from '@/lib/recurring-matcher';
import {
  daysInMonth,
  fitVariableExpenseForecast,
  isLikelyRecurringExpense,
  type MonthlyExpenseInput,
} from '@/lib/analytics/forecast';
import {
  computeProjectNettingFactors,
  type ProjectFlowTotals,
} from '@/lib/analytics/projectNetting';
import type {
  AnalyticsFilters, CashflowPoint, ResolvedRange,
} from '@/lib/analytics/types';
import { getEffectiveCashflowType, isLinkedToVisibleAccount, isUnlinkedSourceToVisibleDest } from '@/lib/transfer-utils';
import type {
  Transaction, ProjectItem, RecurringTransaction, Currency,
} from '@/lib/types';

export function resolveRange(filters: AnalyticsFilters, today: Date = new Date()): ResolvedRange {
  let from: Date;
  if (filters.customFrom) {
    from = new Date(filters.customFrom);
  } else {
    const back = new Date(today);
    switch (filters.preset) {
      case '1M': back.setMonth(back.getMonth() - 1); break;
      case '3M': back.setMonth(back.getMonth() - 3); break;
      case '6M': back.setMonth(back.getMonth() - 6); break;
      case '1Y': back.setFullYear(back.getFullYear() - 1); break;
      case 'YTD': back.setMonth(0); back.setDate(1); break;
      case 'ALL': back.setFullYear(2000); break;
      default: back.setMonth(back.getMonth() - 6);
    }
    from = back;
  }

  let to: Date;
  if (filters.customTo) {
    to = new Date(filters.customTo);
  } else {
    const forward = new Date(today);
    forward.setMonth(forward.getMonth() + filters.projectionMonths);
    to = forward;
  }

  if (from > to) {
    to = new Date(from);
  }

  const granularity: Granularity = filters.granularity;

  return { from, to, granularity };
}

const UNCATEGORIZED = 'Uncategorised';
const TOP_EXPENSE_CATEGORIES = 7;

interface ProjectBucketFlow {
  revenue: number;
  expense: number;
  paidRevenue: number;
  paidExpense: number;
  expenseByCategory: Record<string, number>;
}

interface BucketAccumulator {
  revenue: number;
  expense: number;
  scheduledExpense: number;
  expectedExpense: number;
  expenseByCategory: Record<string, number>;
  investment: number;
  paidNet: number;      // net of PAID items only (signed: +rev, -exp, -inv) — NEVER altered by project netting
  scheduledNet: number; // net of UNPAID + RECURRING + forecasted variable items
  paidRevenue: number;  // gross paid revenue (post-netting) for KPI averages
  paidBurn: number;     // gross paid expense + investment (post-netting) for KPI averages
  projectFlows: Record<string, ProjectBucketFlow>;
  // Item lists for drill-down
  txIds: string[];
  projectItemIds: string[];
  recurringIds: string[];
}

function emptyAcc(): BucketAccumulator {
  return {
    revenue: 0, expense: 0, scheduledExpense: 0, expectedExpense: 0,
    expenseByCategory: {}, investment: 0,
    paidNet: 0, scheduledNet: 0,
    paidRevenue: 0, paidBurn: 0,
    projectFlows: {},
    txIds: [], projectItemIds: [], recurringIds: [],
  };
}

function getOrCreateProjectFlow(bucket: BucketAccumulator, projectId: string): ProjectBucketFlow {
  let pf = bucket.projectFlows[projectId];
  if (!pf) {
    pf = { revenue: 0, expense: 0, paidRevenue: 0, paidExpense: 0, expenseByCategory: {} };
    bucket.projectFlows[projectId] = pf;
  }
  return pf;
}

interface UseCashflowSeriesResult {
  range: ResolvedRange;
  points: CashflowPoint[];
  todayIdx: number;
  /** Ordered list of top expense categories (+ 'Other' if needed) present in range. */
  expenseCategories: string[];
  /** Standard deviation of historical NET per bucket — fallback for projection band. */
  historicalSigma: number;
  /** Sum of net flow over the in-range period. */
  netInRange: number;
  /** Average monthly burn (expense + investment, paid-only, historical, post-netting). */
  avgMonthlyBurn: number;
  /** Average monthly revenue, paid-only, historical, post-netting. */
  avgMonthlyRevenue: number;
  /** Currently calculated cash balance "now". */
  currentCash: number;
  /** Whether a variable-expense forecast layer (smart ETS or spending estimates) is active & has data. */
  hasVariableForecast: boolean;
  /** Whether any active (non-ignored) spending estimate rules exist. */
  hasEstimates: boolean;
  /** Label for the estimate option in the Analytics forecast toggle (single estimate's name or 'Estimate'). */
  estimateLabel: string;
  /** Per-bucket drill-down indexes (id lists), keyed by bucket-start ISO. */
  bucketIndex: Record<string, { txIds: string[]; projectItemIds: string[]; recurringIds: string[]; }>;
}

export function useCashflowSeries(filters: AnalyticsFilters): UseCashflowSeriesResult {
  const { accounts, transactions, projectItems, projects, recurringTransactions, baseCurrency, ratesVersion } = useData();

  return useMemo(() => {
    void ratesVersion;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const range = resolveRange(filters, today);
    const { from, to, granularity } = range;
    const buckets = listBuckets(from, to, granularity);
    const todayKey = bucketKey(today, granularity);

    const acc: Record<string, BucketAccumulator> = {};
    for (const b of buckets) acc[b] = emptyAcc();

    const categoryTotals = new Map<string, number>();
    const projectNameById = new Map(projects.map(p => [p.id, p.name]));
    const projectRangeTotals = new Map<string, ProjectFlowTotals>();

    const resolveCategory = (rawCategory?: string | null, projectId?: string | null): string => {
      const trimmed = rawCategory?.trim();
      if (trimmed && trimmed.toLowerCase() !== 'uncategorized' && trimmed.toLowerCase() !== 'uncategorised') {
        return trimmed;
      }
      if (projectId) {
        const projName = projectNameById.get(projectId);
        if (projName) return projName;
      }
      return UNCATEGORIZED;
    };

    const recordExpenseCategory = (bucket: BucketAccumulator, cat: string, chf: number) => {
      if (chf <= 0) return;
      bucket.expenseByCategory[cat] = (bucket.expenseByCategory[cat] || 0) + chf;
      categoryTotals.set(cat, (categoryTotals.get(cat) || 0) + chf);
    };

    const includeType = (t: Transaction['type']): boolean => {
      if (t === 'expense') return filters.include.expense;
      if (t === 'revenue') return filters.include.revenue;
      if (t === 'investment') return filters.include.investment;
      return false;
    };

    const accountById = new Map(accounts.map(a => [a.id, a]));
    const visibleAccounts = accounts.filter(a => !a.excludeFromProjection);

    // Set of ignored project IDs and estimate IDs: any item or transaction under a hidden project/budget stops counting for cashflow
    const ignoredProjectIds = new Set(
      projects.filter(p => p.ignored).map(p => p.id)
    );
    const ignoredEstimateIds = new Set(
      projectItems.filter(item => item.isEstimate && (item.ignored || ignoredProjectIds.has(item.projectId))).map(item => item.id)
    );

    const isTxIgnored = (t: Transaction | RecurringTransaction) => {
      if (t.ignored) return true;
      if (t.projectId && ignoredProjectIds.has(t.projectId)) return true;
      if (t.estimateBudgetId && ignoredEstimateIds.has(t.estimateBudgetId)) return true;
      return false;
    };

    const isPiIgnored = (pi: ProjectItem) => {
      if (pi.ignored) return true;
      if (ignoredProjectIds.has(pi.projectId)) return true;
      if (pi.parentEstimateId && ignoredEstimateIds.has(pi.parentEstimateId)) return true;
      return false;
    };

    // 1. Transactions
    for (const tx of transactions) {
      if (!filters.include.ignored && isTxIgnored(tx)) continue;
      const eff = getEffectiveCashflowType(tx, accountById);
      if (!eff || !includeType(eff)) continue;
      const d = new Date(tx.date);
      if (d < from || d > to) continue;
      const key = bucketKey(d, granularity);
      const bucket = acc[key];
      if (!bucket) continue;
      const chf = convertCurrency(tx.amount, tx.currency, baseCurrency);
      const cat = eff === 'expense' ? resolveCategory(tx.category, tx.projectId) : null;
      recordBucketItem(bucket, projectRangeTotals, categoryTotals, eff, chf, tx.paid, tx.projectId, cat);
      bucket.txIds.push(tx.id);
    }

    // 2. Project items (use paidDate if paid, else not dated → distribute to today bucket as future)
    if (filters.include.projects) {
      for (const pi of projectItems) {
        if (pi.linkedTransactionId) continue;
        if (pi.isEstimate && pi.ignored) continue;
        if (!filters.include.ignored && isPiIgnored(pi)) continue;
        if (!includeType(pi.type)) continue;

        if (pi.isEstimate) {
          const calc = getEstimateBudgetCalculations(pi, projectItems, baseCurrency);
          if (calc.remainingAmountCHF <= 0) continue;
          const d = pi.date ? new Date(pi.date) : new Date(today);
          if (d < from || d > to) continue;
          const key = bucketKey(d, granularity);
          const bucket = acc[key];
          if (!bucket) continue;
          const cat = pi.type === 'expense' ? resolveCategory(null, pi.projectId) : null;
          recordBucketItem(bucket, projectRangeTotals, categoryTotals, pi.type, calc.remainingAmountCHF, false, pi.projectId, cat);
          bucket.projectItemIds.push(pi.id);
        } else {
          let d: Date;
          if (pi.paid && pi.paidDate) {
            d = new Date(pi.paidDate);
          } else if (!pi.paid && pi.date) {
            d = new Date(pi.date);
          } else {
            d = new Date(today);
          }
          if (d < from || d > to) continue;
          const key = bucketKey(d, granularity);
          const bucket = acc[key];
          if (!bucket) continue;
          const chf = convertCurrency(pi.amount, pi.currency, baseCurrency);
          const cat = pi.type === 'expense' ? resolveCategory(null, pi.projectId) : null;
          recordBucketItem(bucket, projectRangeTotals, categoryTotals, pi.type, chf, pi.paid, pi.projectId, cat);
          bucket.projectItemIds.push(pi.id);
        }
      }

      // 2b. Project emergency buffers (counted as future unpaid project expenses)
      if (filters.include.expense) {
        for (const proj of projects) {
          if (proj.archived || !proj.emergencyPercent || proj.emergencyPercent <= 0) continue;
          if (!filters.include.ignored && proj.ignored) continue;
          const emergencyAmt = getProjectEmergencyAmount(proj, projectItems, baseCurrency);
          if (emergencyAmt <= 0) continue;
          const rawDate = proj.endDate
            ? parseLocalDate(proj.endDate)
            : proj.startDate
              ? parseLocalDate(proj.startDate)
              : new Date(today);
          const d = rawDate < today ? new Date(today) : rawDate;
          if (d < from || d > to) continue;
          const key = bucketKey(d, granularity);
          const bucket = acc[key];
          if (!bucket) continue;
          const cat = resolveCategory(null, proj.id);
          recordBucketItem(bucket, projectRangeTotals, categoryTotals, 'expense', emergencyAmt, false, proj.id, cat);
        }
      }
    }

    // 3. Recurring transactions — walk unfulfilled occurrences across the full range (skip baseline estimates)
    if (filters.include.recurring) {
      for (const rt of recurringTransactions) {
        if (rt.isEstimate) continue;
        if (!filters.include.ignored && isTxIgnored(rt)) continue;
        const eff = getEffectiveCashflowType(rt, accountById);
        if (!eff || !includeType(eff)) continue;
        for (const occ of getUnfulfilledRecurringOccurrences(rt, transactions, from, to)) {
          const key = bucketKey(occ, granularity);
          const bucket = acc[key];
          if (!bucket) continue;
          const chf = convertCurrency(rt.amount, rt.currency, baseCurrency);
          // recurring items in the past — treat as scheduled (impacts projected balance, not historical paid balance)
          const cat = eff === 'expense' ? resolveCategory(rt.category, rt.projectId) : null;
          recordBucketItem(bucket, projectRangeTotals, categoryTotals, eff, chf, false, rt.projectId, cat);
          if (!bucket.recurringIds.includes(rt.id)) bucket.recurringIds.push(rt.id);
        }
      }
    }

    // 3b. Merge project flows into bucket totals (applying range-wide reimbursement netting if enabled)
    const nettingFactors = filters.netProjects
      ? computeProjectNettingFactors(projectRangeTotals)
      : null;

    for (const key of buckets) {
      const b = acc[key];
      for (const [projectId, pf] of Object.entries(b.projectFlows)) {
        const factor = nettingFactors?.get(projectId);
        const revScale = factor ? factor.revenueScale : 1;
        const expScale = factor ? factor.expenseScale : 1;

        b.revenue += pf.revenue * revScale;
        b.paidRevenue += pf.paidRevenue * revScale;
        b.expense += pf.expense * expScale;
        b.scheduledExpense += pf.expense * expScale;
        b.paidBurn += pf.paidExpense * expScale;

        for (const [cat, amt] of Object.entries(pf.expenseByCategory)) {
          const scaled = amt * expScale;
          if (scaled > 0) recordExpenseCategory(b, cat, scaled);
        }
      }
    }

    // Locate today's bucket index
    const rawTodayIdx = buckets.findIndex(b => b >= todayKey);
    const finalTodayIdx = rawTodayIdx === -1 ? Math.max(0, buckets.length - 1) : rawTodayIdx;

    // 3c. Future variable/everyday expense layer (i > finalTodayIdx):
    //     - 'smart': fit damped ETS model on canonical monthly variable expenses
    //     - 'estimate': apply daily-prorated spending estimates from Recurring
    //     - 'off': scheduled items only
    const activeRecurringExpenses = filters.include.recurring
      ? recurringTransactions.filter(rt => !rt.isEstimate && getEffectiveCashflowType(rt, accountById) === 'expense' && (filters.include.ignored || !isTxIgnored(rt)))
      : [];

    const activeEstimates = recurringTransactions.filter(
      rt => rt.isEstimate && (filters.include.ignored || !isTxIgnored(rt)),
    );
    const activeExpenseEstimates = activeEstimates.filter(rt => rt.type !== 'revenue');
    const estimateLabel = activeExpenseEstimates.length === 1
      ? activeExpenseEstimates[0].description
      : 'Estimate';

    const startOfCurrentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    let variableForecast = fitVariableExpenseForecast([]);

    if (filters.forecastMode === 'smart' && filters.include.expense && buckets.length > finalTodayIdx + 1) {
      const monthlyMap = new Map<string, { year: number; month: number; amount: number; byCategory: Record<string, number> }>();
      let minYearMonth: { year: number; month: number } | null = null;

      // Exclude all project-associated spending from statistical forecasting — projects are
      // one-off / non-recurring and shouldn't be extrapolated into future months.
      const projectNameSet = new Set(
        projects.map(p => p.name.trim().toLowerCase()).filter(Boolean),
      );
      const linkedProjectTxIds = new Set(
        projectItems.map(pi => pi.linkedTransactionId).filter((id): id is string => Boolean(id)),
      );

      for (const tx of transactions) {
        if (!tx.paid || getEffectiveCashflowType(tx, accountById) !== 'expense') continue;
        if (!filters.include.ignored && isTxIgnored(tx)) continue;
        // Exclude project-linked, estimate-linked, or project-named expenses
        if (tx.projectId || tx.estimateBudgetId || linkedProjectTxIds.has(tx.id)) continue;
        if (tx.category && projectNameSet.has(tx.category.trim().toLowerCase())) continue;
        // Exclude recurring-matched expenses when recurring rules are active (avoid double-counting)
        if (activeRecurringExpenses.length > 0 && isLikelyRecurringExpense(tx, activeRecurringExpenses)) continue;

        const d = new Date(tx.date);
        if (Number.isNaN(d.getTime()) || d >= startOfCurrentMonth) continue;

        const y = d.getFullYear();
        const m = d.getMonth();
        const mKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        let entry = monthlyMap.get(mKey);
        if (!entry) {
          entry = { year: y, month: m, amount: 0, byCategory: {} };
          monthlyMap.set(mKey, entry);
        }
        const chf = convertCurrency(tx.amount, tx.currency, baseCurrency);
        entry.amount += chf;
        const cat = resolveCategory(tx.category, null);
        entry.byCategory[cat] = (entry.byCategory[cat] || 0) + chf;

        if (!minYearMonth || y < minYearMonth.year || (y === minYearMonth.year && m < minYearMonth.month)) {
          minYearMonth = { year: y, month: m };
        }
      }

      if (minYearMonth) {
        const lastCompleted = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const lastY = lastCompleted.getFullYear();
        const lastM = lastCompleted.getMonth();

        // Cap lookback to 36 months so the model stays fast and reflects current habits
        const thirtySixBack = new Date(lastY, lastM - 35, 1);
        const startY = (minYearMonth.year > thirtySixBack.getFullYear() ||
          (minYearMonth.year === thirtySixBack.getFullYear() && minYearMonth.month >= thirtySixBack.getMonth()))
          ? minYearMonth.year
          : thirtySixBack.getFullYear();
        const startM = (minYearMonth.year > thirtySixBack.getFullYear() ||
          (minYearMonth.year === thirtySixBack.getFullYear() && minYearMonth.month >= thirtySixBack.getMonth()))
          ? minYearMonth.month
          : thirtySixBack.getMonth();

        const history: MonthlyExpenseInput[] = [];
        let cy = startY;
        let cm = startM;
        while (cy < lastY || (cy === lastY && cm <= lastM)) {
          const mKey = `${cy}-${String(cm + 1).padStart(2, '0')}`;
          const found = monthlyMap.get(mKey);
          history.push({
            monthKey: mKey,
            monthIndex: cm,
            amount: found?.amount ?? 0,
            byCategory: found?.byCategory ?? {},
          });
          cm++;
          if (cm >= 12) {
            cm = 0;
            cy++;
          }
        }

        variableForecast = fitVariableExpenseForecast(history);

        if (variableForecast.hasModel) {
          for (let i = finalTodayIdx + 1; i < buckets.length; i++) {
            const key = buckets[i];
            const b = acc[key];
            const bDate = new Date(key);
            const stepsAhead = Math.max(
              1,
              (bDate.getFullYear() - lastY) * 12 + (bDate.getMonth() - lastM),
            );
            const mf = variableForecast.forMonth(bDate.getMonth(), stepsAhead);
            const dim = daysInMonth(bDate.getFullYear(), bDate.getMonth());
            const frac = granularity === 'monthly'
              ? 1
              : granularity === 'weekly'
                ? 7 / dim
                : 1 / dim;

            const expVar = mf.expected * frac;
            if (expVar > 0) {
              b.expectedExpense += expVar;
              b.expense += expVar;
              b.scheduledNet -= expVar;
              for (const [cat, val] of Object.entries(mf.byCategory)) {
                recordExpenseCategory(b, cat, val * frac);
              }
            }
          }
        }
      }
    } else if (
      filters.forecastMode === 'estimate' &&
      (filters.include.expense || filters.include.revenue) &&
      activeEstimates.length > 0 &&
      buckets.length > finalTodayIdx + 1
    ) {
      const allProjectDayIntervals = activeEstimates.some(e => e.ignoreDuringProjectDays)
        ? getActiveProjectDayIntervals(projects)
        : [];
      const skippedIntervalsByEst = new Map<string, Array<[number, number]>>();
      for (const est of activeEstimates) {
        if (est.ignoreDuringProjectDays) {
          skippedIntervalsByEst.set(est.id, allProjectDayIntervals);
        } else {
          skippedIntervalsByEst.set(est.id, getSkippedProjectDayIntervalsForEstimate(projects, est.id));
        }
      }

      for (let i = finalTodayIdx + 1; i < buckets.length; i++) {
        const key = buckets[i];
        const b = acc[key];
        const bDate = parseLocalDate(key);
        const dim = daysInMonth(bDate.getFullYear(), bDate.getMonth());
        const bucketTotalDays =
          granularity === 'daily' ? 1 : granularity === 'weekly' ? 7 : dim;
        const bucketEndDate =
          granularity === 'daily'
            ? bDate
            : new Date(bDate.getFullYear(), bDate.getMonth(), bDate.getDate() + bucketTotalDays - 1);

        for (const est of activeEstimates) {
          const isRevenueEst = est.type === 'revenue';
          if (isRevenueEst && !filters.include.revenue) continue;
          if (!isRevenueEst && !filters.include.expense) continue;

          const dailyRate = getEstimateDailyRate(est.amount, est.frequency);
          const intervals = skippedIntervalsByEst.get(est.id) ?? [];
          const skippedDays = intervals.length > 0
            ? countProjectDaysInRange(bDate, bucketEndDate, intervals)
            : 0;
          const effectiveDays = Math.max(0, bucketTotalDays - skippedDays);
          const bucketAmtOrig =
            granularity === 'monthly' && est.frequency === 'monthly'
              ? est.amount * (effectiveDays / dim)
              : dailyRate * effectiveDays;
          const bucketAmt = convertCurrency(bucketAmtOrig, est.currency, baseCurrency);
          if (bucketAmt > 0) {
            if (isRevenueEst) {
              b.revenue += bucketAmt;
              b.scheduledNet += bucketAmt;
            } else {
              b.expectedExpense += bucketAmt;
              b.expense += bucketAmt;
              b.scheduledNet -= bucketAmt;
              const resolvedCat = resolveCategory(est.category, null);
              const displayCat = resolvedCat === UNCATEGORIZED ? est.description : resolvedCat;
              recordExpenseCategory(b, displayCat, bucketAmt);
            }
          }
        }
      }
    }

    // 4. Current cash NOW (mirror useProjection's currentCash logic)
    const accountBalances = visibleAccounts.reduce(
      (s, a) => s + convertCurrency(a.balance, a.currency, baseCurrency), 0,
    );

    const lastReconciliationDate = transactions
      .filter(t => (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment')
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date || null;

    const isEffectivelyReconciled = (reconciled: boolean | undefined, date: string | null | undefined) => {
      if (reconciled) return true;
      if (lastReconciliationDate && date && date < lastReconciliationDate) return true;
      return false;
    };

    const paidNet = (items: Array<{ type: string; amount: number; currency: Currency; reconciled?: boolean; date?: string | null }>): number => {
      let s = 0;
      for (const it of items) {
        if (isEffectivelyReconciled(it.reconciled, it.date)) continue;
        const c = convertCurrency(it.amount, it.currency, baseCurrency);
        if (it.type === 'revenue') s += c;
        else s -= c;
      }
      return s;
    };
    const paidTx = transactions
      .filter(t => t.paid && !isTxIgnored(t) && !isLinkedToVisibleAccount(t, accountById))
      .flatMap(t => {
        const eff = getEffectiveCashflowType(t, accountById);
        return eff ? [{ ...t, type: eff }] : [];
      });
    const paidPi = projectItems
      .filter(p => !p.isEstimate && p.paid && !isPiIgnored(p) && !p.linkedTransactionId)
      .map(p => ({ ...p, date: p.paidDate ?? p.date }));
    const unlinkedSourceToVisibleDestOffset = transactions
      .filter(t => t.paid && !isTxIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date) && isUnlinkedSourceToVisibleDest(t, accountById))
      .reduce((s, t) => s + convertCurrency(t.amount, t.currency, baseCurrency), 0);
    const currentCash = accountBalances + paidNet(paidTx) + paidNet(paidPi) - unlinkedSourceToVisibleDestOffset;

    // 5. Walk balance forward & backward from today.
    const points: CashflowPoint[] = [];

    // We define balance at END of each bucket.
    // balance(today_bucket_end) = currentCash
    const balances = new Array(buckets.length).fill(0);
    if (buckets.length > 0) {
      balances[finalTodayIdx] = currentCash;
      // walk backward
      for (let i = finalTodayIdx - 1; i >= 0; i--) {
        const next = buckets[i + 1];
        balances[i] = balances[i + 1] - acc[next].paidNet;
      }
      // walk forward
      for (let i = finalTodayIdx + 1; i < buckets.length; i++) {
        const cur = buckets[i];
        const prevBalance = i === finalTodayIdx + 1
          ? balances[finalTodayIdx] + acc[buckets[finalTodayIdx]].scheduledNet
          : balances[i - 1];
        balances[i] = prevBalance + acc[cur].scheduledNet;
      }
    }

    // 6. Compute top expense categories across the full range
    const sortedCats = Array.from(categoryTotals.entries())
      .filter(([, total]) => total > 0)
      .sort((a, b) => b[1] - a[1]);
    const topCats = sortedCats.slice(0, TOP_EXPENSE_CATEGORIES).map(([name]) => name);
    const topCatSet = new Set(topCats);
    const hasOtherCategory = sortedCats.length > TOP_EXPENSE_CATEGORIES;
    const expenseCategories = hasOtherCategory ? [...topCats, 'Other'] : topCats;

    // 7. Compute historical sigma of net flow (fallback when smartForecast is off)
    const historicalNets: number[] = [];
    for (let i = 0; i <= finalTodayIdx; i++) {
      const k = buckets[i];
      const b = acc[k];
      historicalNets.push(b.paidNet);
    }
    const sigma = stdDev(historicalNets);
    const bucketsPerMonth = granularity === 'daily' ? 30 : granularity === 'weekly' ? 4.33 : 1;

    let netInRange = 0;
    let totalPaidRevenue = 0;
    let totalPaidBurn = 0;
    let paidBucketCount = 0;

    for (let i = 0; i < buckets.length; i++) {
      const key = buckets[i];
      const b = acc[key];
      const projected = i > finalTodayIdx;
      const expenseSigned = -b.expense;
      const investmentSigned = -b.investment;
      const net = b.revenue - b.expense - b.investment;
      netInRange += net;

      if (!projected && i <= finalTodayIdx) {
        totalPaidRevenue += b.paidRevenue;
        totalPaidBurn += b.paidBurn;
        paidBucketCount++;
      }

      // Build confidence band: asymmetric ETS quantiles when smart mode is active, else ±sigma*sqrt(steps)
      let bandLow: number | undefined;
      let bandHigh: number | undefined;
      if (projected) {
        const steps = i - finalTodayIdx;
        if (filters.forecastMode === 'smart' && variableForecast.hasModel) {
          const monthsAhead = steps / bucketsPerMonth;
          const { upside, downside } = variableForecast.cumulativeBalanceBand(monthsAhead);
          bandLow = balances[i] - downside;
          bandHigh = balances[i] + upside;
        } else if (sigma > 0) {
          const widen = sigma * Math.sqrt(steps);
          bandLow = balances[i] - widen;
          bandHigh = balances[i] + widen;
        }
      }

      // Roll up per-bucket expense categories into topCats + 'Other'
      const expenseByCategory: Record<string, number> = {};
      let otherTotal = 0;
      for (const [cat, val] of Object.entries(b.expenseByCategory)) {
        if (val <= 0) continue;
        if (topCatSet.has(cat)) {
          expenseByCategory[cat] = (expenseByCategory[cat] || 0) + val;
        } else {
          otherTotal += val;
        }
      }
      if (otherTotal > 0) {
        expenseByCategory['Other'] = otherTotal;
      }

      points.push({
        date: key,
        label: bucketLabel(key, granularity),
        projected,
        revenue: b.revenue,
        expense: expenseSigned,
        scheduledExpense: b.scheduledExpense,
        expectedExpense: b.expectedExpense,
        expenseByCategory,
        investment: investmentSigned,
        net,
        balance: balances[i],
        bandLow,
        bandHigh,
      });
    }

    // Per-month equivalent averaging (gross paid flows, post-netting)
    const monthsCovered = paidBucketCount === 0 ? 1 : paidBucketCount / bucketsPerMonth;
    const avgMonthlyRevenue = monthsCovered > 0 ? totalPaidRevenue / monthsCovered : 0;
    const avgMonthlyBurn = monthsCovered > 0 ? totalPaidBurn / monthsCovered : 0;

    // bucketIndex for drill-down
    const bucketIndex: Record<string, { txIds: string[]; projectItemIds: string[]; recurringIds: string[]; }> = {};
    for (const key of buckets) {
      bucketIndex[key] = {
        txIds: acc[key].txIds,
        projectItemIds: acc[key].projectItemIds,
        recurringIds: acc[key].recurringIds,
      };
    }

    return {
      range,
      points,
      todayIdx: finalTodayIdx,
      expenseCategories,
      historicalSigma: sigma,
      netInRange,
      avgMonthlyBurn,
      avgMonthlyRevenue,
      currentCash,
      hasVariableForecast:
        (filters.forecastMode === 'smart' && variableForecast.hasModel) ||
        (filters.forecastMode === 'estimate' && activeEstimates.length > 0),
      hasEstimates: activeEstimates.length > 0,
      estimateLabel,
      bucketIndex,
    };
  }, [accounts, transactions, projectItems, projects, recurringTransactions, filters, baseCurrency, ratesVersion]);
}

function recordBucketItem(
  bucket: BucketAccumulator,
  projectRangeTotals: Map<string, ProjectFlowTotals>,
  categoryTotals: Map<string, number>,
  type: Transaction['type'],
  chf: number,
  paid: boolean,
  projectId: string | null | undefined,
  resolvedCategory: string | null,
): void {
  // Cash balance net is NEVER affected by project netting
  addNetToBucket(bucket, type, chf, paid);

  if (projectId && (type === 'revenue' || type === 'expense')) {
    const pf = getOrCreateProjectFlow(bucket, projectId);
    const cur = projectRangeTotals.get(projectId) ?? { revenue: 0, expense: 0 };
    if (type === 'revenue') {
      pf.revenue += chf;
      if (paid) pf.paidRevenue += chf;
      cur.revenue += chf;
    } else {
      pf.expense += chf;
      if (paid) pf.paidExpense += chf;
      if (resolvedCategory) {
        pf.expenseByCategory[resolvedCategory] = (pf.expenseByCategory[resolvedCategory] || 0) + chf;
      }
      cur.expense += chf;
    }
    projectRangeTotals.set(projectId, cur);
    return;
  }

  if (type === 'revenue') {
    bucket.revenue += chf;
    if (paid) bucket.paidRevenue += chf;
  } else if (type === 'expense') {
    bucket.expense += chf;
    bucket.scheduledExpense += chf;
    if (paid) bucket.paidBurn += chf;
    if (resolvedCategory && chf > 0) {
      bucket.expenseByCategory[resolvedCategory] = (bucket.expenseByCategory[resolvedCategory] || 0) + chf;
      categoryTotals.set(resolvedCategory, (categoryTotals.get(resolvedCategory) || 0) + chf);
    }
  } else {
    bucket.investment += chf;
    if (paid) bucket.paidBurn += chf;
  }
}

function addNetToBucket(
  b: BucketAccumulator,
  type: Transaction['type'],
  chf: number,
  paid: boolean,
): void {
  if (type === 'revenue') {
    if (paid) b.paidNet += chf; else b.scheduledNet += chf;
  } else {
    if (paid) b.paidNet -= chf; else b.scheduledNet -= chf;
  }
}

/**
 * Helper used by consumers to look up items from drill-down ids.
 */
export function pickDrilldown(
  ids: { txIds: string[]; projectItemIds: string[]; recurringIds: string[] },
  data: {
    transactions: Transaction[];
    projectItems: ProjectItem[];
    recurringTransactions: RecurringTransaction[];
  },
) {
  const txSet = new Set(ids.txIds);
  const piSet = new Set(ids.projectItemIds);
  const rtSet = new Set(ids.recurringIds);
  return {
    transactions: data.transactions.filter(t => txSet.has(t.id)),
    projectItems: data.projectItems.filter(p => piSet.has(p.id)),
    recurring: data.recurringTransactions.filter(r => rtSet.has(r.id)),
  };
}
