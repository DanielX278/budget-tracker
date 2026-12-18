import type { Currency, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import { convertCurrency, formatCurrency, getBaseCurrency } from '@/lib/currency-service';
import { sortProjectItemsAsc, sortProjectItemsDesc } from '@/lib/utils';
import {
  getProjectRecurringSummary,
  getRecurringGroupedProjectItemIds,
  type ProjectRecurringSummary,
} from '@/lib/project-recurring';

export interface EstimateRecurringContext {
  project?: Pick<Project, 'id' | 'endDate'>;
  recurringTransactions: RecurringTransaction[];
  transactions: Transaction[];
  now?: Date;
}

export interface AbsorbedOverdraftEntry {
  estimateId: string;
  description: string;
  currency: Currency;
  overdraftAmount: number;
  overdraftInEmergencyCur: number;
  overdraftAmountCHF: number;
  /** Amount of this overdraft actually covered by the buffer (FIFO after direct emergency items) */
  coveredInEmergencyCur: number;
  coveredAmountCHF: number;
  coverageStatus: 'full' | 'partial' | 'exhausted';
}

export interface EstimateBudgetCalculation {
  subItems: ProjectItem[];
  activeSubItems: ProjectItem[];
  subItemsCount: number;
  activeSubItemsCount: number;
  nestedRecurringSummaries: ProjectRecurringSummary[];
  activeNestedRecurringCount: number;
  originalAmount: number;
  originalAmountCHF: number;
  subItemsSum: number;
  subItemsSumCHF: number;
  absorbedOverdrafts: AbsorbedOverdraftEntry[];
  absorbedOverdraftSum: number;
  absorbedOverdraftSumCHF: number;
  totalUsedAmount: number;
  totalUsedAmountCHF: number;
  remainingAmount: number;
  remainingAmountCHF: number;
  effectiveAmount: number;
  effectiveAmountCHF: number;
  isOverBudget: boolean;
  overdraftAmount: number;
  overdraftAmountCHF: number;
  isClosed: boolean;
  savedAmount: number;
  savedAmountCHF: number;
  paidSubItemsSum: number;
  paidSubItemsSumCHF: number;
  unpaidSubItemsSum: number;
  unpaidSubItemsSumCHF: number;
  effectivePaidCHF: number;
  effectiveUnpaidCHF: number;
  breakdownFormula: string;
}

export function getEstimateBudgetCalculations(
  estimateItem: ProjectItem,
  allProjectItems: ProjectItem[],
  baseCurrency: Currency = getBaseCurrency(),
  recurringContext?: EstimateRecurringContext,
): EstimateBudgetCalculation {
  const nestedRecurringRules = recurringContext
    ? recurringContext.recurringTransactions.filter(
        rt =>
          !rt.isEstimate &&
          rt.projectId === estimateItem.projectId &&
          rt.estimateBudgetId === estimateItem.id,
      )
    : [];

  const groupedRecurringItemIds =
    recurringContext && nestedRecurringRules.length > 0
      ? getRecurringGroupedProjectItemIds(
          estimateItem.projectId,
          allProjectItems,
          recurringContext.transactions,
          nestedRecurringRules,
        )
      : new Set<string>();

  const nestedRecurringSummaries: ProjectRecurringSummary[] = recurringContext
    ? nestedRecurringRules.map(rt =>
        getProjectRecurringSummary(
          rt,
          recurringContext.project,
          allProjectItems,
          recurringContext.transactions,
          baseCurrency,
          recurringContext.now,
        ),
      )
    : [];

  const activeNestedRecurring = nestedRecurringSummaries.filter(s => !s.rt.ignored);

  // All non-grouped sub-items (including hidden) sorted newest-first so latest entries appear at the top
  const subItems = sortProjectItemsDesc(
    allProjectItems.filter(
      i => i.parentEstimateId === estimateItem.id && !groupedRecurringItemIds.has(i.id),
    ),
  );

  // Hidden sub-items stop being counted in the budget
  const activeSubItems = subItems.filter(i => !i.ignored);

  const originalAmount = estimateItem.amount;
  const originalAmountCHF = convertCurrency(estimateItem.amount, estimateItem.currency, baseCurrency);

  let subItemsSum = 0;
  let subItemsSumCHF = 0;
  let paidSubItemsSum = 0;
  let paidSubItemsSumCHF = 0;
  let unpaidSubItemsSum = 0;
  let unpaidSubItemsSumCHF = 0;

  for (const sub of activeSubItems) {
    const inBase = convertCurrency(sub.amount, sub.currency, baseCurrency);
    const inEstimateCur = sub.currency === estimateItem.currency
      ? sub.amount
      : convertCurrency(inBase, baseCurrency, estimateItem.currency);

    subItemsSum += inEstimateCur;
    subItemsSumCHF += inBase;

    if (sub.paid) {
      paidSubItemsSum += inEstimateCur;
      paidSubItemsSumCHF += inBase;
    } else {
      unpaidSubItemsSum += inEstimateCur;
      unpaidSubItemsSumCHF += inBase;
    }
  }

  // Roll up nested recurring rules (paid + bounded remaining) into the estimate budget
  for (const summary of activeNestedRecurring) {
    const paidInEstCur =
      summary.rt.currency === estimateItem.currency
        ? summary.paidAmountInRuleCur
        : convertCurrency(summary.paidAmountBase, baseCurrency, estimateItem.currency);
    const remainingInEstCur =
      summary.rt.currency === estimateItem.currency
        ? summary.remainingAmountInRuleCur
        : convertCurrency(summary.remainingAmountBase, baseCurrency, estimateItem.currency);

    paidSubItemsSum += paidInEstCur;
    paidSubItemsSumCHF += summary.paidAmountBase;
    unpaidSubItemsSum += remainingInEstCur;
    unpaidSubItemsSumCHF += summary.remainingAmountBase;
    subItemsSum += paidInEstCur + remainingInEstCur;
    subItemsSumCHF += summary.paidAmountBase + summary.remainingAmountBase;
  }

  // If this is an active Emergency buffer, absorb overdrafts from eligible sibling expense estimates
  const absorbedOverdrafts: AbsorbedOverdraftEntry[] = [];
  let absorbedOverdraftSum = 0;
  let absorbedOverdraftSumCHF = 0;

  const isEstimateIgnored = !!estimateItem.ignored;
  if (estimateItem.isEmergency && !isEstimateIgnored) {
    // FIFO order (insertion order in allProjectItems) for absorbing sibling overbudgets
    const siblingEstimates = allProjectItems.filter(
      i =>
        i.projectId === estimateItem.projectId &&
        i.id !== estimateItem.id &&
        i.isEstimate &&
        !i.isEmergency &&
        !i.ignored &&
        i.type === 'expense' &&
        !i.excludeFromEmergency,
    );

    let remainingCapacityCHF = Math.max(0, originalAmountCHF - subItemsSumCHF);

    for (const sib of siblingEstimates) {
      const sibCalc = getEstimateBudgetCalculations(sib, allProjectItems, baseCurrency, recurringContext);
      if (sibCalc.overdraftAmountCHF > 0) {
        const overdraftInEmergencyCur =
          sib.currency === estimateItem.currency
            ? sibCalc.overdraftAmount
            : convertCurrency(sibCalc.overdraftAmountCHF, baseCurrency, estimateItem.currency);

        const coveredAmountCHF = Math.min(sibCalc.overdraftAmountCHF, remainingCapacityCHF);
        remainingCapacityCHF = Math.max(0, remainingCapacityCHF - coveredAmountCHF);

        const coverageStatus: 'full' | 'partial' | 'exhausted' =
          coveredAmountCHF <= 0.005
            ? 'exhausted'
            : coveredAmountCHF + 0.005 >= sibCalc.overdraftAmountCHF
              ? 'full'
              : 'partial';

        const coveredInEmergencyCur =
          coverageStatus === 'exhausted'
            ? 0
            : coverageStatus === 'full'
              ? overdraftInEmergencyCur
              : convertCurrency(coveredAmountCHF, baseCurrency, estimateItem.currency);

        absorbedOverdrafts.push({
          estimateId: sib.id,
          description: sib.description,
          currency: sib.currency,
          overdraftAmount: sibCalc.overdraftAmount,
          overdraftInEmergencyCur,
          overdraftAmountCHF: sibCalc.overdraftAmountCHF,
          coveredInEmergencyCur,
          coveredAmountCHF,
          coverageStatus,
        });
        absorbedOverdraftSum += overdraftInEmergencyCur;
        absorbedOverdraftSumCHF += sibCalc.overdraftAmountCHF;
      }
    }
  }

  const totalUsedAmount = subItemsSum + absorbedOverdraftSum;
  const totalUsedAmountCHF = subItemsSumCHF + absorbedOverdraftSumCHF;

  const isClosed = !!estimateItem.closed;
  const rawRemainingAmount = Math.max(0, originalAmount - totalUsedAmount);
  const rawRemainingAmountCHF = Math.max(0, originalAmountCHF - totalUsedAmountCHF);

  const remainingAmount = isClosed ? 0 : rawRemainingAmount;
  const remainingAmountCHF = isClosed ? 0 : rawRemainingAmountCHF;
  const savedAmount = isClosed ? rawRemainingAmount : 0;
  const savedAmountCHF = isClosed ? rawRemainingAmountCHF : 0;

  // For emergency buffers, absorbed overdrafts are already counted inside their source
  // sibling estimates' effectiveAmount, so emergency only contributes its direct expenses
  // plus its remaining unused reserve (preventing double-counting).
  const effectiveAmount = estimateItem.isEmergency
    ? subItemsSum + remainingAmount
    : isClosed
      ? subItemsSum
      : Math.max(originalAmount, subItemsSum);
  const effectiveAmountCHF = estimateItem.isEmergency
    ? subItemsSumCHF + remainingAmountCHF
    : isClosed
      ? subItemsSumCHF
      : Math.max(originalAmountCHF, subItemsSumCHF);

  const isOverBudget = totalUsedAmount > originalAmount;
  const overdraftAmount = Math.max(0, totalUsedAmount - originalAmount);
  const overdraftAmountCHF = Math.max(0, totalUsedAmountCHF - originalAmountCHF);

  // If the estimate budget itself is hidden (ignored), it stops being counted for cashflow
  const effectivePaidCHF = isEstimateIgnored ? 0 : paidSubItemsSumCHF;
  const effectiveUnpaidCHF = isEstimateIgnored ? 0 : (unpaidSubItemsSumCHF + remainingAmountCHF);

  // Breakdown formula text for active sub-items: e.g. "10 + 15 = EUR 25.00"
  let breakdownFormula = '';
  if (activeNestedRecurring.length > 0) {
    breakdownFormula = formatCurrency(subItemsSum, estimateItem.currency);
  } else if (activeSubItems.length === 1) {
    breakdownFormula = formatCurrency(activeSubItems[0].amount, activeSubItems[0].currency);
  } else if (activeSubItems.length > 1) {
    const parts = activeSubItems.slice(0, 5).map(s => String(Math.round(s.amount * 100) / 100));
    if (activeSubItems.length > 5) {
      parts.push('...');
    }
    breakdownFormula = parts.join(' + ') + ' = ' + formatCurrency(subItemsSum, estimateItem.currency);
  }

  return {
    subItems,
    activeSubItems,
    subItemsCount: subItems.length,
    activeSubItemsCount: activeSubItems.length,
    nestedRecurringSummaries,
    activeNestedRecurringCount: activeNestedRecurring.length,
    originalAmount,
    originalAmountCHF,
    subItemsSum,
    subItemsSumCHF,
    absorbedOverdrafts,
    absorbedOverdraftSum,
    absorbedOverdraftSumCHF,
    totalUsedAmount,
    totalUsedAmountCHF,
    remainingAmount,
    remainingAmountCHF,
    effectiveAmount: isEstimateIgnored ? 0 : effectiveAmount,
    effectiveAmountCHF: isEstimateIgnored ? 0 : effectiveAmountCHF,
    isOverBudget,
    overdraftAmount,
    overdraftAmountCHF,
    isClosed,
    savedAmount,
    savedAmountCHF,
    paidSubItemsSum,
    paidSubItemsSumCHF,
    unpaidSubItemsSum,
    unpaidSubItemsSumCHF,
    effectivePaidCHF,
    effectiveUnpaidCHF,
    breakdownFormula,
  };
}

/**
 * Computes a project's live emergency contingency amount in `baseCurrency`, based on
 * the project's net total (expenses minus revenues, including estimate budgets)
 * multiplied by `project.emergencyPercent / 100`.
 *
 * Returns `0` once a project is locked (`budgetBaseline != null`) or already has
 * a fixed Emergency Estimate Budget (`isEstimate && isEmergency`), preventing double-counting.
 */
export function getProjectEmergencyAmount(
  project: Project,
  allProjectItems: ProjectItem[],
  baseCurrency: Currency = getBaseCurrency(),
): number {
  const pct = project.emergencyPercent;
  if (!pct || pct <= 0) return 0;
  if (project.budgetBaseline != null) return 0;

  const hasFixedEmergencyEstimate = allProjectItems.some(
    i => i.projectId === project.id && i.isEstimate && i.isEmergency && !i.ignored,
  );
  if (hasFixedEmergencyEstimate) return 0;

  const items = allProjectItems.filter(i => i.projectId === project.id && !i.ignored);
  const standaloneItems = items.filter(i => !i.isEstimate && !i.parentEstimateId);
  const estimateBudgets = items.filter(i => i.isEstimate);

  let totalExpenses = 0;
  let totalRevenues = 0;

  for (const item of standaloneItems) {
    const inBase = convertCurrency(item.amount, item.currency, baseCurrency);
    if (item.type === 'revenue') totalRevenues += inBase;
    else totalExpenses += inBase;
  }

  for (const est of estimateBudgets) {
    const calc = getEstimateBudgetCalculations(est, allProjectItems, baseCurrency);
    if (est.type === 'revenue') totalRevenues += calc.effectiveAmountCHF;
    else totalExpenses += calc.effectiveAmountCHF;
  }

  const projectTotal = totalExpenses - totalRevenues;
  return Math.max(0, projectTotal) * (pct / 100);
}

export interface ProjectUnpaidEntry {
  item: ProjectItem;
  amount: number;
  amountInBase: number;
  parentEstimateName?: string;
}

export interface ProjectUnpaidSummary {
  totalActiveCount: number;
  unpaidEntries: ProjectUnpaidEntry[];
  /** Positive = net incoming revenue, negative = net outgoing expense/investment */
  netUnpaidInBase: number;
}

/**
 * Summarizes unpaid non-estimate items (standalone items and estimate sub-items)
 * for a single project, excluding estimate budget envelopes, item-level ignored
 * entries, and sub-items of ignored estimates.
 */
export function getProjectUnpaidSummary(
  projectId: string,
  allProjectItems: ProjectItem[],
  baseCurrency: Currency = getBaseCurrency(),
): ProjectUnpaidSummary {
  const projectOnly = allProjectItems.filter(i => i.projectId === projectId);
  const ignoredEstimateIds = new Set(
    projectOnly.filter(i => i.isEstimate && i.ignored).map(i => i.id),
  );
  const estimateById = new Map(
    projectOnly.filter(i => i.isEstimate).map(i => [i.id, i]),
  );

  const activeItems = projectOnly.filter(
    i => !i.isEstimate && !i.ignored && !(i.parentEstimateId && ignoredEstimateIds.has(i.parentEstimateId)),
  );

  const rawEntries: ProjectUnpaidEntry[] = [];
  for (const item of activeItems) {
    if (!item.paid) {
      rawEntries.push({
        item,
        amount: item.amount,
        amountInBase: convertCurrency(item.amount, item.currency, baseCurrency),
        parentEstimateName: item.parentEstimateId
          ? estimateById.get(item.parentEstimateId)?.description
          : undefined,
      });
    }
  }

  const sortedItems = sortProjectItemsAsc(rawEntries.map(e => e.item));
  const entryById = new Map(rawEntries.map(e => [e.item.id, e]));
  const unpaidEntries = sortedItems.map(i => entryById.get(i.id)!);

  let netUnpaidInBase = 0;
  for (const entry of unpaidEntries) {
    if (entry.item.type === 'revenue') {
      netUnpaidInBase += entry.amountInBase;
    } else if (entry.item.type !== 'transfer') {
      netUnpaidInBase -= entry.amountInBase;
    }
  }

  return {
    totalActiveCount: activeItems.length,
    unpaidEntries,
    netUnpaidInBase,
  };
}
