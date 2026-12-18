import { convertCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations, getProjectEmergencyAmount } from '@/lib/estimate-utils';
import { countUnfulfilledRecurringOccurrences } from '@/lib/recurring-matcher';
import {
  getProjectRecurringSummary,
  getRecurringGroupedProjectItemIds,
  type ProjectRecurringSummary,
} from '@/lib/project-recurring';
import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
  TransactionType,
} from '@/lib/types';
import type { CashPreviewDelta } from '@/contexts/CashPreviewContext';

export interface ProjectStatsSummary {
  total: number;
  paid: number;
  unpaid: number;
  paidExpenses: number;
  paidRevenues: number;
  unpaidExpenses: number;
  unpaidRevenues: number;
  count: number;
  totalExpenses: number;
  totalRevenues: number;
  emergencyAmount: number;
  effectiveTotal: number;
}

function getCashSign(type: TransactionType): number {
  if (type === 'revenue') return 1;
  if (type === 'transfer') return 0;
  return -1;
}

export function getProjectionHorizonDateStr(
  projectionDate: string | null,
  projectionMonths: number,
): string {
  if (projectionDate) return projectionDate;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const d = new Date(now);
  d.setMonth(d.getMonth() + projectionMonths);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLastReconciliationDate(transactions: Transaction[]): string | null {
  return (
    transactions
      .filter(
        t =>
          (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') &&
          t.category === 'Adjustment',
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date || null
  );
}

function isEffectivelyReconciled(
  reconciled: boolean | undefined,
  date: string | null | undefined,
  lastRecDate: string | null,
): boolean {
  if (reconciled) return true;
  if (lastRecDate && date && date < lastRecDate) return true;
  return false;
}

/**
 * When a sibling budget or one of its items changes, an active Safety Buffer may
 * absorb more or release less overdraft. Because the buffer's contribution to Planned
 * & Projected Cash equals `subItemsSum + remainingAmount`, any shift in its
 * `remainingAmountCHF` ripples into Planned · Future and Projected Cash.
 */
function computeEmergencyBufferRipple(params: {
  project: Project;
  beforeItems: ProjectItem[];
  afterItems: ProjectItem[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): {
  plannedDelta: number;
  inHorizonProjectedDelta: number;
  outsideHorizonProjectedDelta: number;
} {
  const { project, beforeItems, afterItems, baseCurrency, horizonDateStr } = params;
  const activeEmergency = beforeItems.find(
    i => i.projectId === project.id && i.isEstimate && i.isEmergency && !i.ignored,
  );
  if (!activeEmergency) {
    return { plannedDelta: 0, inHorizonProjectedDelta: 0, outsideHorizonProjectedDelta: 0 };
  }

  const beforeCalc = getEstimateBudgetCalculations(activeEmergency, beforeItems, baseCurrency);
  const afterCalc = getEstimateBudgetCalculations(activeEmergency, afterItems, baseCurrency);
  const remainingDiff = afterCalc.remainingAmountCHF - beforeCalc.remainingAmountCHF;
  if (Math.abs(remainingDiff) < 0.005) {
    return { plannedDelta: 0, inHorizonProjectedDelta: 0, outsideHorizonProjectedDelta: 0 };
  }

  const sign = getCashSign(activeEmergency.type); // -1 for expense buffer
  const plannedDelta = remainingDiff * -sign;
  const projectedDelta = remainingDiff * sign;
  const inHorizon = !activeEmergency.date || activeEmergency.date <= horizonDateStr;

  return {
    plannedDelta,
    inHorizonProjectedDelta: inHorizon ? projectedDelta : 0,
    outsideHorizonProjectedDelta: inHorizon ? 0 : projectedDelta,
  };
}

export function computeProjectStats(params: {
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  baseCurrency: Currency;
}): ProjectStatsSummary {
  const { project, projectItems, transactions, recurringTransactions, baseCurrency } = params;
  const groupedRecurringItemIds = getRecurringGroupedProjectItemIds(
    project.id,
    projectItems,
    transactions,
    recurringTransactions,
  );
  const items = projectItems.filter(i => i.projectId === project.id && !i.ignored);
  const standaloneItems = items.filter(
    i => !i.isEstimate && !i.parentEstimateId && !groupedRecurringItemIds.has(i.id),
  );
  const estimateBudgets = items.filter(i => i.isEstimate);
  const topLevelRecurring = recurringTransactions.filter(
    rt => !rt.isEstimate && rt.projectId === project.id && !rt.estimateBudgetId && !rt.ignored,
  );
  const recurringContext = { project, recurringTransactions, transactions };

  let totalExpenses = 0;
  let totalRevenues = 0;
  let paidExpenses = 0;
  let unpaidExpenses = 0;
  let paidRevenues = 0;
  let unpaidRevenues = 0;

  for (const item of standaloneItems) {
    const inBase = convertCurrency(item.amount, item.currency, baseCurrency);
    if (item.type === 'revenue') {
      totalRevenues += inBase;
      if (item.paid) paidRevenues += inBase;
      else unpaidRevenues += inBase;
    } else {
      totalExpenses += inBase;
      if (item.paid) paidExpenses += inBase;
      else unpaidExpenses += inBase;
    }
  }

  for (const rt of topLevelRecurring) {
    if (rt.type === 'transfer') continue;
    const summary = getProjectRecurringSummary(
      rt,
      project,
      projectItems,
      transactions,
      baseCurrency,
    );
    if (rt.type === 'revenue') {
      totalRevenues += summary.plannedTotalBase;
      paidRevenues += summary.paidAmountBase;
      unpaidRevenues += summary.remainingAmountBase;
    } else {
      totalExpenses += summary.plannedTotalBase;
      paidExpenses += summary.paidAmountBase;
      unpaidExpenses += summary.remainingAmountBase;
    }
  }

  for (const est of estimateBudgets) {
    const calc = getEstimateBudgetCalculations(est, projectItems, baseCurrency, recurringContext);
    if (est.type === 'revenue') {
      totalRevenues += calc.effectiveAmountCHF;
      paidRevenues += calc.effectivePaidCHF;
      unpaidRevenues += calc.effectiveUnpaidCHF;
    } else {
      totalExpenses += calc.effectiveAmountCHF;
      paidExpenses += calc.effectivePaidCHF;
      unpaidExpenses += calc.effectiveUnpaidCHF;
    }
  }

  const total = totalExpenses - totalRevenues;
  const paid = paidExpenses - paidRevenues;
  const unpaid = unpaidExpenses - unpaidRevenues;

  const isLocked = project.budgetBaseline != null;
  const hasEmergencyEst = items.some(i => i.isEstimate && i.isEmergency);
  const emergencyPct =
    !isLocked && !hasEmergencyEst && project.emergencyPercent && project.emergencyPercent > 0
      ? project.emergencyPercent
      : 0;
  const emergencyAmount = emergencyPct > 0 ? Math.max(0, total) * (emergencyPct / 100) : 0;

  return {
    total,
    paid,
    unpaid: unpaid + emergencyAmount,
    paidExpenses,
    paidRevenues,
    unpaidExpenses: unpaidExpenses + emergencyAmount,
    unpaidRevenues,
    count: items.length + topLevelRecurring.length,
    totalExpenses,
    totalRevenues,
    emergencyAmount,
    effectiveTotal: total + emergencyAmount,
  };
}

/**
 * Exact Current vs Projected cash preview when toggling Paid on a ProjectItem.
 * Note: Paid items ALWAYS affect Current Cash even if the parent project/budget is off-forecast.
 */
export function previewToggleItemPaid(params: {
  item: ProjectItem;
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { item, project, projectItems, transactions, baseCurrency, horizonDateStr } = params;
  if (item.ignored && item.paid) {
    return { currentDelta: 0, projectedDelta: 0 };
  }
  const parentBudget = item.parentEstimateId
    ? projectItems.find(i => i.id === item.parentEstimateId)
    : undefined;
  const parentForecastActive = !project.ignored && !parentBudget?.ignored;

  const sign = getCashSign(item.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };
  const amountBase = convertCurrency(item.amount, item.currency, baseCurrency) * sign;
  const costBase = -amountBase;
  const lastRec = getLastReconciliationDate(transactions);
  const inHorizon = !item.date || item.date <= horizonDateStr;

  // Untoggled/ignored unpaid item -> directly mark paid (equivalent to un-ignoring + marking paid in one step).
  if (item.ignored && !item.paid) {
    if (parentBudget && parentBudget.isEstimate) {
      const budgetInHorizon = !parentBudget.date || parentBudget.date <= horizonDateStr;
      const before = getEstimateBudgetCalculations(parentBudget, projectItems, baseCurrency);
      const simulatedItems = projectItems.map(pi =>
        pi.id === item.id ? { ...pi, paid: true, ignored: false } : pi,
      );
      const after = getEstimateBudgetCalculations(parentBudget, simulatedItems, baseCurrency);
      const parentSign = getCashSign(parentBudget.type);
      const parentCostSign = -parentSign;
      const remainingDiff = after.remainingAmountCHF - before.remainingAmountCHF;
      const ripple = !parentBudget.isEmergency
        ? computeEmergencyBufferRipple({
            project,
            beforeItems: projectItems,
            afterItems: simulatedItems,
            baseCurrency,
            horizonDateStr,
          })
        : { plannedDelta: 0, inHorizonProjectedDelta: 0, outsideHorizonProjectedDelta: 0 };
      const projectedDelta =
        item.linkedTransactionId
          ? 0
          : parentForecastActive && budgetInHorizon
            ? amountBase + remainingDiff * parentSign + ripple.inHorizonProjectedDelta
            : amountBase + (parentForecastActive ? ripple.inHorizonProjectedDelta : 0);

      return {
        currentDelta: item.linkedTransactionId ? 0 : amountBase,
        projectedDelta,
        projectPaidDelta: parentBudget.ignored
          ? 0
          : (after.effectivePaidCHF - before.effectivePaidCHF) * parentCostSign,
        projectPlannedDelta: parentBudget.ignored
          ? 0
          : (after.effectiveUnpaidCHF - before.effectiveUnpaidCHF) * parentCostSign +
            ripple.plannedDelta,
        source: `Pay ${item.description}`,
      };
    }

    return {
      currentDelta: item.linkedTransactionId ? 0 : amountBase,
      projectedDelta: item.linkedTransactionId ? 0 : amountBase,
      projectPaidDelta: costBase,
      projectPlannedDelta: 0,
      source: `Pay ${item.description}`,
    };
  }

  // Compute card-local Paid / Planned deltas (always horizon-independent)
  let projectPaidDelta = !item.paid ? costBase : -costBase;
  let projectPlannedDelta = !item.paid ? -costBase : costBase;
  if (parentBudget && parentBudget.isEstimate) {
    if (parentBudget.ignored) {
      projectPaidDelta = 0;
      projectPlannedDelta = 0;
    } else {
      const before = getEstimateBudgetCalculations(parentBudget, projectItems, baseCurrency);
      const simulatedItems = projectItems.map(pi =>
        pi.id === item.id ? { ...pi, paid: !pi.paid } : pi,
      );
      const after = getEstimateBudgetCalculations(parentBudget, simulatedItems, baseCurrency);
      const parentCostSign = -getCashSign(parentBudget.type);
      projectPaidDelta = (after.effectivePaidCHF - before.effectivePaidCHF) * parentCostSign;
      projectPlannedDelta = (after.effectiveUnpaidCHF - before.effectiveUnpaidCHF) * parentCostSign;
    }
  }

  // Items linked to a bank transaction don't shift Current/Projected cash when toggled,
  // but they DO move between the project's Paid and Planned summary cards.
  if (item.linkedTransactionId) {
    return {
      currentDelta: 0,
      projectedDelta: 0,
      projectPaidDelta,
      projectPlannedDelta,
      source: !item.paid ? `Pay ${item.description}` : `Unpay ${item.description}`,
    };
  }

  if (!item.paid) {
    // Planned -> Paid: always hits Current Cash now.
    // If the item was already projected (parent forecast active & in horizon), Projected Cash stays unchanged (0).
    // If parent was off-forecast (e.g. buying a Wishlist item), it also lowers Projected Cash.
    return {
      currentDelta: amountBase,
      projectedDelta: parentForecastActive && inHorizon ? 0 : amountBase,
      projectPaidDelta,
      projectPlannedDelta,
      source: `Pay ${item.description}`,
    };
  } else {
    // Paid -> Planned
    const wasReconciled = isEffectivelyReconciled(item.reconciled, item.paidDate, lastRec);
    const currentDelta = wasReconciled ? 0 : -amountBase;
    const projectedDelta = parentForecastActive && inHorizon ? currentDelta + amountBase : currentDelta;
    return {
      currentDelta,
      projectedDelta,
      projectPaidDelta,
      projectPlannedDelta,
      horizonStatus: wasReconciled && parentForecastActive && !inHorizon ? 'outside' : undefined,
      source: `Unpay ${item.description}`,
    };
  }
}

/**
 * Exact Current vs Projected cash preview when toggling Forecast inclusion (`ignored`) on a standalone or sub-item.
 */
export function previewToggleItemForecast(params: {
  item: ProjectItem;
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { item, project, projectItems, transactions, baseCurrency, horizonDateStr } = params;
  if (project.ignored) return { currentDelta: 0, projectedDelta: 0 };
  if (item.parentEstimateId) {
    const parent = projectItems.find(i => i.id === item.parentEstimateId);
    if (parent?.ignored) return { currentDelta: 0, projectedDelta: 0 };
  }

  const sign = getCashSign(item.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };
  const amountBase = convertCurrency(item.amount, item.currency, baseCurrency) * sign;
  const costBase = -amountBase;
  const lastRec = getLastReconciliationDate(transactions);
  const turningOn = Boolean(item.ignored); // ignored: true -> false means turning forecast ON
  const dir = turningOn ? 1 : -1;

  if (item.paid) {
    if (item.linkedTransactionId || isEffectivelyReconciled(item.reconciled, item.paidDate, lastRec)) {
      return { currentDelta: 0, projectedDelta: 0, projectPaidDelta: costBase * dir, projectPlannedDelta: 0 };
    }
    return {
      currentDelta: amountBase * dir,
      projectedDelta: amountBase * dir,
      projectPaidDelta: costBase * dir,
      projectPlannedDelta: 0,
      source: turningOn ? `Include ${item.description}` : `Exclude ${item.description}`,
    };
  }

  // Compute card-local Planned delta regardless of horizon.
  let projectPlannedDelta = costBase * dir;
  let projectedIfInHorizon = amountBase * dir;
  let bufferRipple = {
    plannedDelta: 0,
    inHorizonProjectedDelta: 0,
    outsideHorizonProjectedDelta: 0,
  };

  // If nested under an open budget, toggling an unpaid sub-item only changes projectedCash / planned total
  // to the extent it overflows/underflows the parent budget cap (and may ripple into the Safety Buffer).
  if (item.parentEstimateId) {
    const parent = projectItems.find(i => i.id === item.parentEstimateId);
    if (parent && parent.isEstimate) {
      const simulatedItems = projectItems.map(pi =>
        pi.id === item.id ? { ...pi, ignored: !pi.ignored } : pi,
      );
      if (!parent.closed) {
        const before = getEstimateBudgetCalculations(parent, projectItems, baseCurrency);
        const after = getEstimateBudgetCalculations(parent, simulatedItems, baseCurrency);
        const unpaidDiff = after.effectiveUnpaidCHF - before.effectiveUnpaidCHF;
        projectedIfInHorizon = unpaidDiff * sign;
        projectPlannedDelta = unpaidDiff * (-getCashSign(parent.type));
      }
      if (!parent.isEmergency) {
        bufferRipple = computeEmergencyBufferRipple({
          project,
          beforeItems: projectItems,
          afterItems: simulatedItems,
          baseCurrency,
          horizonDateStr,
        });
      }
    }
  }

  // Unpaid item: Current Cash is untouched; Projected Cash shifts if inside horizon.
  const inHorizon = !item.date || item.date <= horizonDateStr;
  const totalProjectPlannedDelta = projectPlannedDelta + bufferRipple.plannedDelta;
  const totalInHorizonProjected =
    (inHorizon ? projectedIfInHorizon : 0) + bufferRipple.inHorizonProjectedDelta;
  const totalOutsideHorizonProjected =
    (inHorizon ? 0 : projectedIfInHorizon) + bufferRipple.outsideHorizonProjectedDelta;
  const hasIn = Math.abs(totalInHorizonProjected) >= 0.005;
  const hasOut = Math.abs(totalOutsideHorizonProjected) >= 0.005;

  if (!inHorizon && !hasIn) {
    if (Math.abs(totalProjectPlannedDelta) >= 0.005 || hasOut) {
      return {
        currentDelta: 0,
        projectedDelta: 0,
        projectPaidDelta: 0,
        projectPlannedDelta: totalProjectPlannedDelta,
        horizonStatus: 'outside',
        source: turningOn ? `Include ${item.description}` : `Exclude ${item.description}`,
      };
    }
    return { currentDelta: 0, projectedDelta: 0 };
  }

  return {
    currentDelta: 0,
    projectedDelta: totalInHorizonProjected,
    projectPaidDelta: 0,
    projectPlannedDelta: totalProjectPlannedDelta,
    horizonStatus: hasIn && hasOut ? 'partial' : undefined,
    source: turningOn ? `Include ${item.description}` : `Exclude ${item.description}`,
  };
}

/**
 * Exact Projected Cash preview when clicking Done / Reopen on a Budget (`isEstimate`).
 */
export function previewToggleBudgetDone(params: {
  budget: ProjectItem;
  project: Project;
  projectItems: ProjectItem[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { budget, project, projectItems, baseCurrency, horizonDateStr } = params;
  if (project.ignored || budget.ignored) return { currentDelta: 0, projectedDelta: 0 };

  const sign = getCashSign(budget.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };

  const calc = getEstimateBudgetCalculations(budget, projectItems, baseCurrency);
  const effectiveDelta = !budget.closed
    ? -calc.remainingAmountCHF * sign
    : calc.savedAmountCHF * sign;
  const projectPlannedDelta = -effectiveDelta;

  if (budget.date && budget.date > horizonDateStr) {
    if (Math.abs(effectiveDelta) >= 0.005) {
      return {
        currentDelta: 0,
        projectedDelta: 0,
        projectPaidDelta: 0,
        projectPlannedDelta,
        horizonStatus: 'outside',
        source: !budget.closed ? `Finish ${budget.description}` : `Reopen ${budget.description}`,
      };
    }
    return { currentDelta: 0, projectedDelta: 0 };
  }

  return {
    currentDelta: 0,
    projectedDelta: effectiveDelta,
    projectPaidDelta: 0,
    projectPlannedDelta,
    source: !budget.closed ? `Finish ${budget.description}` : `Reopen ${budget.description}`,
  };
}

/**
 * Exact Projected Cash preview when toggling Forecast ON/OFF on a Budget (`isEstimate`).
 * Paid receipts inside the budget stay in Current Cash, so currentDelta is always 0.
 */
export function previewToggleBudgetForecast(params: {
  budget: ProjectItem;
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { budget, project, projectItems, baseCurrency, horizonDateStr } = params;
  if (project.ignored) return { currentDelta: 0, projectedDelta: 0 };

  const sign = getCashSign(budget.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };

  const turningOn = Boolean(budget.ignored);
  const dir = turningOn ? 1 : -1;

  const calc = getEstimateBudgetCalculations(budget, projectItems, baseCurrency);
  let inHorizonDelta = 0;
  let outsideHorizonDelta = 0;

  for (const sub of calc.activeSubItems) {
    if (sub.paid || sub.linkedTransactionId) continue;
    const subSign = getCashSign(sub.type);
    const subBase = convertCurrency(sub.amount, sub.currency, baseCurrency) * subSign * dir;
    if (!sub.date || sub.date <= horizonDateStr) {
      inHorizonDelta += subBase;
    } else {
      outsideHorizonDelta += subBase;
    }
  }

  const remainingSigned = calc.remainingAmountCHF * sign * dir;
  if (!budget.date || budget.date <= horizonDateStr) {
    inHorizonDelta += remainingSigned;
  } else {
    outsideHorizonDelta += remainingSigned;
  }

  // If toggling a regular budget on/off forecast changes how much the Safety Buffer absorbs,
  // include the buffer's opposite remaining-reserve shift.
  if (!budget.isEmergency) {
    const simulatedItems = projectItems.map(pi =>
      pi.id === budget.id ? { ...pi, ignored: !pi.ignored } : pi,
    );
    const ripple = computeEmergencyBufferRipple({
      project,
      beforeItems: projectItems,
      afterItems: simulatedItems,
      baseCurrency,
      horizonDateStr,
    });
    inHorizonDelta += ripple.inHorizonProjectedDelta;
    outsideHorizonDelta += ripple.outsideHorizonProjectedDelta;
  }

  const hasIn = Math.abs(inHorizonDelta) >= 0.005;
  const hasOut = Math.abs(outsideHorizonDelta) >= 0.005;
  const projectPlannedDelta = -(inHorizonDelta + outsideHorizonDelta);

  return {
    currentDelta: 0,
    projectedDelta: inHorizonDelta,
    projectPaidDelta: 0,
    projectPlannedDelta,
    horizonStatus: !hasIn && hasOut ? 'outside' : hasIn && hasOut ? 'partial' : undefined,
    source: turningOn ? `Include ${budget.description}` : `Exclude ${budget.description}`,
  };
}

/**
 * Exact Projected Cash & Planned preview when toggling whether an overbudget estimate
 * is covered by the project's Safety Buffer (`excludeFromEmergency`).
 */
export function previewToggleExcludeFromEmergency(params: {
  budget: ProjectItem;
  project: Project;
  projectItems: ProjectItem[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { budget, project, projectItems, baseCurrency, horizonDateStr } = params;
  if (project.ignored || budget.ignored || budget.isEmergency) {
    return { currentDelta: 0, projectedDelta: 0 };
  }

  const simulatedItems = projectItems.map(pi =>
    pi.id === budget.id
      ? { ...pi, excludeFromEmergency: !pi.excludeFromEmergency }
      : pi,
  );
  const ripple = computeEmergencyBufferRipple({
    project,
    beforeItems: projectItems,
    afterItems: simulatedItems,
    baseCurrency,
    horizonDateStr,
  });

  const hasIn = Math.abs(ripple.inHorizonProjectedDelta) >= 0.005;
  const hasOut = Math.abs(ripple.outsideHorizonProjectedDelta) >= 0.005;
  const willCover = Boolean(budget.excludeFromEmergency);

  if (!hasIn && hasOut) {
    return {
      currentDelta: 0,
      projectedDelta: 0,
      projectPaidDelta: 0,
      projectPlannedDelta: ripple.plannedDelta,
      horizonStatus: 'outside',
      source: willCover
        ? `Cover ${budget.description} with buffer`
        : `Remove ${budget.description} from buffer`,
    };
  }

  return {
    currentDelta: 0,
    projectedDelta: ripple.inHorizonProjectedDelta,
    projectPaidDelta: 0,
    projectPlannedDelta: ripple.plannedDelta,
    source: willCover
      ? `Cover ${budget.description} with buffer`
      : `Remove ${budget.description} from buffer`,
  };
}

/**
 * Exact preview for Pay Today on a project recurring rule.
 */
export function previewPayRecurringToday(params: {
  summary: ProjectRecurringSummary;
  project: Project;
  baseCurrency: Currency;
}): CashPreviewDelta {
  const { summary, project, baseCurrency } = params;
  if (project.ignored || summary.rt.ignored || !summary.nextPaymentDate) {
    return { currentDelta: 0, projectedDelta: 0 };
  }
  const sign = getCashSign(summary.rt.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };
  const amountBase = convertCurrency(summary.rt.amount, summary.rt.currency, baseCurrency) * sign;
  const costBase = -amountBase;

  return {
    currentDelta: amountBase,
    projectedDelta: 0,
    projectPaidDelta: costBase,
    projectPlannedDelta: summary.isBounded ? -costBase : 0,
    source: `Pay ${summary.rt.description} today`,
  };
}

/**
 * Exact preview for toggling Forecast ON/OFF on a project recurring rule,
 * accounting for how many occurrences fall inside vs outside the current horizon.
 */
export function previewToggleRecurringForecast(params: {
  summary: ProjectRecurringSummary;
  project: Project;
  transactions: Transaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { summary, project, transactions, baseCurrency, horizonDateStr } = params;
  if (project.ignored) return { currentDelta: 0, projectedDelta: 0 };
  const sign = getCashSign(summary.rt.type);
  if (sign === 0) return { currentDelta: 0, projectedDelta: 0 };

  const turningOn = Boolean(summary.rt.ignored);
  const dir = turningOn ? 1 : -1;

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const effectiveRt: RecurringTransaction =
    summary.effectiveEndDate && !summary.rt.endDate
      ? { ...summary.rt, endDate: summary.effectiveEndDate }
      : summary.rt;

  const horizonOccurrences = countUnfulfilledRecurringOccurrences(
    effectiveRt,
    transactions,
    horizonDateStr,
    undefined,
    now,
  );
  const inHorizonDelta =
    convertCurrency(summary.rt.amount * horizonOccurrences, summary.rt.currency, baseCurrency) *
    sign *
    dir;

  const hasOutside = summary.isBounded
    ? summary.remainingCount > horizonOccurrences
    : Boolean(summary.nextPaymentDate);
  const hasIn = Math.abs(inHorizonDelta) >= 0.005;
  const projectPlannedDelta = summary.isBounded
    ? summary.remainingAmountBase * -sign * dir
    : 0;

  return {
    currentDelta: 0,
    projectedDelta: inHorizonDelta,
    projectPaidDelta: 0,
    projectPlannedDelta,
    horizonStatus: !hasIn && hasOutside ? 'outside' : hasIn && hasOutside ? 'partial' : undefined,
    source: turningOn ? `Include ${summary.rt.description}` : `Exclude ${summary.rt.description}`,
  };
}

/**
 * Exact Projected Cash preview when toggling Forecast ON/OFF on an entire Project.
 * Toggling a project off only excludes its future projections — Current Cash is never affected.
 */
export function previewToggleProjectForecast(params: {
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
}): CashPreviewDelta {
  const { project, projectItems, transactions, recurringTransactions, baseCurrency, horizonDateStr } = params;
  const turningOn = Boolean(project.ignored); // ignored: true -> false means turning project forecast ON
  const dir = turningOn ? 1 : -1;

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const items = projectItems.filter(i => i.projectId === project.id && !i.ignored);
  const ignoredEstIds = new Set(
    projectItems.filter(i => i.projectId === project.id && i.isEstimate && i.ignored).map(i => i.id),
  );

  let inHorizonDelta = 0;
  let outsideHorizonDelta = 0;

  for (const item of items) {
    if (item.isEstimate) {
      const calc = getEstimateBudgetCalculations(item, projectItems, baseCurrency);
      const signed = calc.remainingAmountCHF * getCashSign(item.type) * dir;
      if (!item.date || item.date <= horizonDateStr) {
        inHorizonDelta += signed;
      } else {
        outsideHorizonDelta += signed;
      }
      continue;
    }
    if (item.paid) continue;
    if (item.parentEstimateId && ignoredEstIds.has(item.parentEstimateId)) continue;
    if (item.linkedTransactionId) continue;

    const sign = getCashSign(item.type);
    const amt = convertCurrency(item.amount, item.currency, baseCurrency) * sign * dir;
    if (!item.date || item.date <= horizonDateStr) {
      inHorizonDelta += amt;
    } else {
      outsideHorizonDelta += amt;
    }
  }

  // Unpaid transactions linked directly to this project
  for (const tx of transactions) {
    if (tx.paid || tx.ignored || tx.projectId !== project.id) continue;
    if (tx.estimateBudgetId && ignoredEstIds.has(tx.estimateBudgetId)) continue;
    const sign = getCashSign(tx.type);
    const amt = convertCurrency(tx.amount, tx.currency, baseCurrency) * sign * dir;
    if (tx.date <= horizonDateStr) {
      inHorizonDelta += amt;
    } else {
      outsideHorizonDelta += amt;
    }
  }

  // Project-level recurring rules (occurrences inside vs outside horizon)
  const projectRecurring = recurringTransactions.filter(
    rt => !rt.isEstimate && rt.projectId === project.id && !rt.ignored,
  );
  for (const rt of projectRecurring) {
    if (rt.estimateBudgetId && ignoredEstIds.has(rt.estimateBudgetId)) continue;
    const summary = getProjectRecurringSummary(rt, project, projectItems, transactions, baseCurrency);
    const sign = getCashSign(rt.type);
    const effectiveRt: RecurringTransaction =
      summary.effectiveEndDate && !rt.endDate ? { ...rt, endDate: summary.effectiveEndDate } : rt;
    const horizonOcc = countUnfulfilledRecurringOccurrences(
      effectiveRt,
      transactions,
      horizonDateStr,
      undefined,
      now,
    );
    const perOccBase = convertCurrency(rt.amount, rt.currency, baseCurrency) * sign * dir;
    inHorizonDelta += perOccBase * horizonOcc;
    if (summary.isBounded) {
      const outsideOcc = Math.max(0, summary.remainingCount - horizonOcc);
      outsideHorizonDelta += perOccBase * outsideOcc;
    } else if (summary.nextPaymentDate) {
      outsideHorizonDelta += perOccBase;
    }
  }

  // Unconverted emergency % on project
  if (!project.archived && project.emergencyPercent && project.emergencyPercent > 0) {
    const emergencyAmt = getProjectEmergencyAmount(project, projectItems, baseCurrency);
    if (!project.startDate || project.startDate <= horizonDateStr) {
      inHorizonDelta += -emergencyAmt * dir;
    } else {
      outsideHorizonDelta += -emergencyAmt * dir;
    }
  }

  const hasIn = Math.abs(inHorizonDelta) >= 0.005;
  const hasOut = Math.abs(outsideHorizonDelta) >= 0.005;

  return {
    currentDelta: 0,
    projectedDelta: inHorizonDelta,
    horizonStatus: !hasIn && hasOut ? 'outside' : hasIn && hasOut ? 'partial' : undefined,
    source: turningOn ? `Include ${project.name}` : `Exclude ${project.name}`,
  };
}
