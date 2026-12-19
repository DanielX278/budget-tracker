import { useMemo } from 'react';
import { useData } from '@/contexts/DataContext';
import { convertCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations, getProjectEmergencyAmount } from '@/lib/estimate-utils';
import {
  countUnfulfilledRecurringOccurrences,
  getEstimateDailyRate,
  getProjectionDays,
  getProjectionProjectDays,
  getSkippedProjectionDaysForEstimate,
} from '@/lib/recurring-matcher';
import { getEffectiveCashflowType, isLinkedToVisibleAccount, isUnlinkedSourceToVisibleDest } from '@/lib/transfer-utils';
import type { RecurringTransaction, ProjectItem, Transaction } from '@/lib/types';

export function useProjection(initialMonths?: number) {
  const {
    accounts, projects, projectItems, transactions, recurringTransactions,
    baseCurrency, ratesVersion, projectionMonths, projectionDate,
  } = useData();

  const monthsAhead = initialMonths ?? projectionMonths;
  const targetDate = initialMonths !== undefined ? null : projectionDate;

  const projection = useMemo(() => {
    void ratesVersion;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const futureDateStr = targetDate || (() => {
      const d = new Date(now);
      d.setMonth(d.getMonth() + monthsAhead);
      return d.toISOString().split('T')[0];
    })();

    const lastReconciliationDate = transactions
      .filter(t => (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment')
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date || null;

    const isEffectivelyReconciled = (reconciled: boolean | undefined, date: string | null | undefined) => {
      if (reconciled) return true;
      if (lastReconciliationDate && date && date < lastReconciliationDate) return true;
      return false;
    };

    // 1. Account balances in baseCurrency (excluding accounts opted out of projections)
    const accountById = new Map(accounts.map(a => [a.id, a]));
    const visibleAccounts = accounts.filter(a => !a.excludeFromProjection);
    const isAccountLinked = (t: Transaction) => isLinkedToVisibleAccount(t, accountById);
    const effType = (t: Transaction | RecurringTransaction) => getEffectiveCashflowType(t, accountById);
    const accountBalances = visibleAccounts.reduce((sum, account) => {
      return sum + convertCurrency(account.balance, account.currency, baseCurrency);
    }, 0);

    const ignoredProjectIds = new Set(
      projects.filter(p => p.ignored || p.archived).map(p => p.id)
    );

    const ignoredEstimateIds = new Set(
      projectItems.filter(item => item.isEstimate && (item.ignored || ignoredProjectIds.has(item.projectId))).map(item => item.id)
    );

    const isProjectItemIgnored = (item: ProjectItem) => {
      if (item.ignored) return true;
      if (ignoredProjectIds.has(item.projectId)) return true;
      if (item.parentEstimateId && ignoredEstimateIds.has(item.parentEstimateId)) return true;
      return false;
    };

    // Paid items/transactions already moved money (Current Cash) — toggling a project or budget off-forecast
    // only pauses its future projections and never rewrites Current Cash.
    const isPaidProjectItemIgnored = (item: ProjectItem) => Boolean(item.ignored);
    const isPaidTransactionIgnored = (t: Transaction) => Boolean(t.ignored);

    const isTransactionIgnored = (t: Transaction | RecurringTransaction) => {
      if (t.ignored) return true;
      if (t.projectId && ignoredProjectIds.has(t.projectId)) return true;
      if (t.estimateBudgetId && ignoredEstimateIds.has(t.estimateBudgetId)) return true;
      return false;
    };

    // 2. Paid project items (always reflect real Current Cash even if parent project/budget is off-forecast)
    const paidProjectExpenses = projectItems
      .filter(item => !item.isEstimate && item.paid && item.type === 'expense' && !isPaidProjectItemIgnored(item) && !isEffectivelyReconciled(item.reconciled, item.paidDate) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);
    const paidProjectRevenues = projectItems
      .filter(item => !item.isEstimate && item.paid && item.type === 'revenue' && !isPaidProjectItemIgnored(item) && !isEffectivelyReconciled(item.reconciled, item.paidDate) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);

    // 3. Unpaid project items
    const unpaidDirectExpenses = projectItems
      .filter(item => !item.isEstimate && !item.paid && item.type === 'expense' && !isProjectItemIgnored(item) && (!item.date || item.date <= futureDateStr) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);
    const unpaidDirectRevenues = projectItems
      .filter(item => !item.isEstimate && !item.paid && item.type === 'revenue' && !isProjectItemIgnored(item) && (!item.date || item.date <= futureDateStr) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);

    const estimateBudgets = projectItems.filter(item => item.isEstimate && !isProjectItemIgnored(item) && (!item.date || item.date <= futureDateStr));
    let remainingEstimateExpenses = 0;
    let remainingEstimateRevenues = 0;
    let remainingEstimateInvestments = 0;

    for (const est of estimateBudgets) {
      const calc = getEstimateBudgetCalculations(est, projectItems, baseCurrency);
      if (est.type === 'expense') remainingEstimateExpenses += calc.remainingAmountCHF;
      else if (est.type === 'revenue') remainingEstimateRevenues += calc.remainingAmountCHF;
      else remainingEstimateInvestments += calc.remainingAmountCHF;
    }

    const projectEmergencyExpenses = projects
      .filter(p => !p.ignored && !p.archived && p.emergencyPercent && p.emergencyPercent > 0 && (!p.startDate || p.startDate <= futureDateStr))
      .reduce((sum, p) => sum + getProjectEmergencyAmount(p, projectItems, baseCurrency), 0);

    const unpaidProjectExpenses = unpaidDirectExpenses + remainingEstimateExpenses + projectEmergencyExpenses;
    const unpaidProjectRevenues = unpaidDirectRevenues + remainingEstimateRevenues;

    // 4. Paid expenses (unlinked only; account-linked transactions are already reflected in account.balance)
    const paidExpenses = transactions
      .filter(t => effType(t) === 'expense' && t.paid && !isPaidTransactionIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date) && !isAccountLinked(t))
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);

    // 5. Unpaid expenses
    const unpaidExpenses = transactions
      .filter(t => effType(t) === 'expense' && !t.paid && !isTransactionIgnored(t) && t.date <= futureDateStr)
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);

    // 6. Paid revenues (unlinked only; account-linked transactions are already reflected in account.balance)
    const paidRevenues = transactions
      .filter(t => effType(t) === 'revenue' && t.paid && !isPaidTransactionIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date) && !isAccountLinked(t))
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);

    // 7. Unpaid revenues
    const unpaidRevenues = transactions
      .filter(t => effType(t) === 'revenue' && !t.paid && !isTransactionIgnored(t) && t.date <= futureDateStr)
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);

    // 8. Recurring revenues (cycle-aware: skips occurrences already fulfilled by linked paid transactions)
    const recurringRevenues = recurringTransactions
      .filter(t => !t.isEstimate && effType(t) === 'revenue' && !isTransactionIgnored(t))
      .reduce((sum, t) => {
        const occurrences = countUnfulfilledRecurringOccurrences(t, transactions, targetDate, monthsAhead, now);
        return sum + convertCurrency(t.amount * occurrences, t.currency, baseCurrency);
      }, 0);

    // 9. Recurring expenses
    const recurringExpenses = recurringTransactions
      .filter(t => !t.isEstimate && effType(t) === 'expense' && !isTransactionIgnored(t))
      .reduce((sum, t) => {
        const occurrences = countUnfulfilledRecurringOccurrences(t, transactions, targetDate, monthsAhead, now);
        return sum + convertCurrency(t.amount * occurrences, t.currency, baseCurrency);
      }, 0);

    // 9b. Spending & revenue estimates (prorated daily across the projection horizon)
    const projectionDays = getProjectionDays(targetDate, monthsAhead, now);
    const projectionProjectDays = getProjectionProjectDays(projects, targetDate, monthsAhead, now);
    const nonProjectProjectionDays = Math.max(0, projectionDays - projectionProjectDays);
    const recurringExpenseEstimates = recurringTransactions
      .filter(t => t.isEstimate && effType(t) !== 'revenue' && effType(t) !== null && !isTransactionIgnored(t))
      .reduce((sum, t) => {
        const dailyRate = getEstimateDailyRate(t.amount, t.frequency);
        const skippedDays = getSkippedProjectionDaysForEstimate(t, projects, targetDate, monthsAhead, now);
        const effectiveDays = Math.max(0, projectionDays - skippedDays);
        return sum + convertCurrency(dailyRate * effectiveDays, t.currency, baseCurrency);
      }, 0);
    const recurringRevenueEstimates = recurringTransactions
      .filter(t => t.isEstimate && effType(t) === 'revenue' && !isTransactionIgnored(t))
      .reduce((sum, t) => {
        const dailyRate = getEstimateDailyRate(t.amount, t.frequency);
        const skippedDays = getSkippedProjectionDaysForEstimate(t, projects, targetDate, monthsAhead, now);
        const effectiveDays = Math.max(0, projectionDays - skippedDays);
        return sum + convertCurrency(dailyRate * effectiveDays, t.currency, baseCurrency);
      }, 0);
    const recurringEstimates = recurringExpenseEstimates;

    // 10. Investments
    const paidInvestments = transactions
      .filter(t => effType(t) === 'investment' && t.paid && !isPaidTransactionIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date))
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);
    const unlinkedPaidInvestments = transactions
      .filter(t => effType(t) === 'investment' && t.paid && !isPaidTransactionIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date) && !isAccountLinked(t))
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);
    const unpaidInvestments = transactions
      .filter(t => effType(t) === 'investment' && !t.paid && !isTransactionIgnored(t) && t.date <= futureDateStr)
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);
    const recurringInvestments = recurringTransactions
      .filter(t => !t.isEstimate && effType(t) === 'investment' && !isTransactionIgnored(t))
      .reduce((sum, t) => {
        const occurrences = countUnfulfilledRecurringOccurrences(t, transactions, targetDate, monthsAhead, now);
        return sum + convertCurrency(t.amount * occurrences, t.currency, baseCurrency);
      }, 0);
    const paidProjectInvestments = projectItems
      .filter(item => !item.isEstimate && item.paid && item.type === 'investment' && !isPaidProjectItemIgnored(item) && !isEffectivelyReconciled(item.reconciled, item.paidDate) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);
    const unpaidDirectInvestments = projectItems
      .filter(item => !item.isEstimate && !item.paid && item.type === 'investment' && !isProjectItemIgnored(item) && (!item.date || item.date <= futureDateStr) && !item.linkedTransactionId)
      .reduce((sum, item) => sum + convertCurrency(item.amount, item.currency, baseCurrency), 0);
    const unpaidProjectInvestments = unpaidDirectInvestments + remainingEstimateInvestments;

    const totalInvestments = paidInvestments + paidProjectInvestments + unpaidInvestments + unpaidProjectInvestments + recurringInvestments;

    const unlinkedSourceToVisibleDestOffset = transactions
      .filter(t => t.paid && !isPaidTransactionIgnored(t) && !isEffectivelyReconciled(t.reconciled, t.date) && isUnlinkedSourceToVisibleDest(t, accountById))
      .reduce((sum, t) => sum + convertCurrency(t.amount, t.currency, baseCurrency), 0);

    const currentCash = accountBalances - paidProjectExpenses - paidProjectInvestments + paidProjectRevenues - paidExpenses - unlinkedPaidInvestments - unlinkedSourceToVisibleDestOffset + paidRevenues;
    const unpaidProjectItems = unpaidProjectExpenses + unpaidProjectInvestments - unpaidProjectRevenues;
    const projectedCash = currentCash - unpaidProjectExpenses - unpaidProjectInvestments + unpaidProjectRevenues - unpaidExpenses - unpaidInvestments + unpaidRevenues - recurringExpenses - recurringExpenseEstimates + recurringRevenueEstimates - recurringInvestments + recurringRevenues;

    return {
      currentCash,
      unpaidProjectItems,
      unpaidProjectExpenses,
      projectEmergencyExpenses,
      unpaidProjectRevenues,
      unpaidProjectInvestments,
      unpaidExpenses,
      unpaidRevenues,
      recurringRevenues,
      recurringExpenses,
      recurringEstimates,
      recurringExpenseEstimates,
      recurringRevenueEstimates,
      projectionDays,
      projectionProjectDays,
      nonProjectProjectionDays,
      projectedCash,
      totalInvestments,
      unpaidInvestments,
      recurringInvestments,
      monthsAhead,
      targetDate,
    };
  }, [accounts, projects, projectItems, transactions, recurringTransactions, monthsAhead, targetDate, baseCurrency, ratesVersion]);

  return projection;
}
