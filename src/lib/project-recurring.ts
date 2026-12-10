import type {
  Currency,
  Project,
  ProjectItem,
  RecurrenceFrequency,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';
import { convertCurrency, getBaseCurrency } from '@/lib/currency-service';
import {
  countUnfulfilledRecurringOccurrences,
  getNextRecurringOccurrence,
} from '@/lib/recurring-matcher';
import { sortProjectItemsDesc } from '@/lib/utils';

export const FREQUENCY_SHORT_UNITS: Record<RecurrenceFrequency, string> = {
  daily: '/day',
  weekly: '/wk',
  fortnightly: '/2w',
  monthly: '/mo',
  yearly: '/yr',
};

export const FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export interface ProjectRecurringSummary {
  rt: RecurringTransaction;
  /** All linked paid ProjectItems for this rule in the project (including hidden), newest-first */
  paidItems: ProjectItem[];
  /** Active (non-ignored) linked paid ProjectItems */
  activePaidItems: ProjectItem[];
  paidCount: number;
  totalPaidItemsCount: number;
  paidAmountInRuleCur: number;
  paidAmountBase: number;
  /** Whether the rule has a finite end date (its own endDate or inherited from project.endDate) */
  isBounded: boolean;
  effectiveEndDate?: string;
  endDateSource: 'rule' | 'project' | null;
  remainingCount: number;
  remainingAmountInRuleCur: number;
  remainingAmountBase: number;
  /** Total expected payments when bounded (paidCount + remainingCount), or null when open-ended */
  plannedTotalCount: number | null;
  plannedTotalInRuleCur: number;
  plannedTotalBase: number;
  nextPaymentDate: Date | null;
}

/**
 * Returns the set of ProjectItem IDs in a project that are grouped under a
 * project-linked RecurringTransaction rule (so they render inside that rule's
 * collapsible row instead of as duplicate flat rows).
 */
export function getRecurringGroupedProjectItemIds(
  projectId: string,
  projectItems: ProjectItem[],
  transactions: Transaction[],
  recurringTransactions: RecurringTransaction[],
): Set<string> {
  const grouped = new Set<string>();
  const projectRtIds = new Set(
    recurringTransactions
      .filter(rt => !rt.isEstimate && rt.projectId === projectId)
      .map(rt => rt.id),
  );
  if (projectRtIds.size === 0) return grouped;

  const txRecurringIdByTxId = new Map<string, string>();
  for (const tx of transactions) {
    if (tx.recurringId && projectRtIds.has(tx.recurringId)) {
      txRecurringIdByTxId.set(tx.id, tx.recurringId);
    }
  }
  if (txRecurringIdByTxId.size === 0) return grouped;

  for (const item of projectItems) {
    if (item.projectId !== projectId || item.isEstimate || !item.linkedTransactionId) continue;
    if (txRecurringIdByTxId.has(item.linkedTransactionId)) {
      grouped.add(item.id);
    }
  }
  return grouped;
}

/**
 * Computes paid/remaining counts, totals, and next payment date for a recurring
 * rule linked to a project.
 */
export function getProjectRecurringSummary(
  rt: RecurringTransaction,
  project: Pick<Project, 'id' | 'endDate'> | undefined,
  projectItems: ProjectItem[],
  transactions: Transaction[],
  baseCurrency: Currency = getBaseCurrency(),
  referenceNow?: Date,
): ProjectRecurringSummary {
  const projectId = project?.id ?? rt.projectId;

  const matchingTxIds = new Set<string>();
  for (const tx of transactions) {
    if (tx.recurringId === rt.id) {
      matchingTxIds.add(tx.id);
    }
  }

  const paidItems = sortProjectItemsDesc(
    projectItems.filter(
      item =>
        !item.isEstimate &&
        item.projectId === projectId &&
        item.linkedTransactionId != null &&
        matchingTxIds.has(item.linkedTransactionId),
    ),
  );

  const activePaidItems = paidItems.filter(i => !i.ignored);
  const paidCount = activePaidItems.length;
  const totalPaidItemsCount = paidItems.length;

  let paidAmountBase = 0;
  let paidAmountInRuleCur = 0;
  for (const item of activePaidItems) {
    const inBase = convertCurrency(item.amount, item.currency, baseCurrency);
    const inRuleCur =
      item.currency === rt.currency
        ? item.amount
        : convertCurrency(inBase, baseCurrency, rt.currency);
    paidAmountBase += inBase;
    paidAmountInRuleCur += inRuleCur;
  }

  const effectiveEndDate = rt.endDate || project?.endDate || undefined;
  const endDateSource: 'rule' | 'project' | null = rt.endDate
    ? 'rule'
    : project?.endDate
      ? 'project'
      : null;
  const isBounded = Boolean(effectiveEndDate);

  const effectiveRt: RecurringTransaction =
    effectiveEndDate && !rt.endDate ? { ...rt, endDate: effectiveEndDate } : rt;

  const nextPaymentDate = getNextRecurringOccurrence(effectiveRt, transactions, referenceNow);

  let remainingCount = 0;
  let remainingAmountInRuleCur = 0;
  let remainingAmountBase = 0;

  if (isBounded && effectiveEndDate) {
    remainingCount = countUnfulfilledRecurringOccurrences(
      effectiveRt,
      transactions,
      effectiveEndDate,
      undefined,
      referenceNow,
    );
    remainingAmountInRuleCur = rt.amount * remainingCount;
    remainingAmountBase = convertCurrency(remainingAmountInRuleCur, rt.currency, baseCurrency);
  }

  const plannedTotalCount = isBounded ? paidCount + remainingCount : null;
  const plannedTotalInRuleCur = paidAmountInRuleCur + remainingAmountInRuleCur;
  const plannedTotalBase = paidAmountBase + remainingAmountBase;

  return {
    rt,
    paidItems,
    activePaidItems,
    paidCount,
    totalPaidItemsCount,
    paidAmountInRuleCur,
    paidAmountBase,
    isBounded,
    effectiveEndDate,
    endDateSource,
    remainingCount,
    remainingAmountInRuleCur,
    remainingAmountBase,
    plannedTotalCount,
    plannedTotalInRuleCur,
    plannedTotalBase,
    nextPaymentDate,
  };
}
