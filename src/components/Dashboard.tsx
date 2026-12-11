import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { Plus, ChevronDown, Mail, Smartphone, EyeOff, Calendar, RefreshCw, Calculator } from 'lucide-react';
import { useProjection } from '@/hooks/useProjection';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations, getProjectEmergencyAmount, getProjectUnpaidSummary } from '@/lib/estimate-utils';
import {
  countUnfulfilledRecurringOccurrences,
  getUnfulfilledRecurringOccurrences,
  parseLocalDate,
} from '@/lib/recurring-matcher';
import {
  findBestFutureMatch,
  findBestRecurringOccurrenceMatch,
  type FutureMatchCandidate,
  type RecurringOccurrenceMatchCandidate,
} from '@/lib/future-matcher';
import type { Currency, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { EmptyLedgerArt, EmptyProjectsArt } from '@/components/ui/SpotIllustrations';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  useRecentlySettled,
} from '@/lib/expense-status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  cn,
  sortTransactionsDesc,
  sortTransactionsAsc,
  sortProjectItemsAsc,
  formatDisplayDate,
} from '@/lib/utils';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TransactionFormDialog } from '@/components/transactions/TransactionFormDialog';
import { LinkRecurringDialog } from '@/components/transactions/LinkRecurringDialog';
import { MergeFutureDialog } from '@/components/transactions/MergeFutureDialog';
import { MergeCurrencyConflictDialog } from '@/components/transactions/MergeCurrencyConflictDialog';
import { ReconcileBalancesDialog } from '@/components/ReconcileBalancesDialog';
import { QuickCalcOverlay } from '@/components/projects/QuickCalcOverlay';
import {
  getInMemoryQuickCalcState,
  setInMemoryQuickCalcState,
  hasInMemoryQuickCalcContent,
  type QuickCalcState,
} from '@/lib/quick-calc';
import {
  findBestProjectItemMatch,
  findBestProjectSuggestion,
  isProjectActiveOnDate,
  type ProjectItemMatch,
  type ProjectSuggestion,
} from '@/lib/project-matcher';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import { CashflowBridgeHero, type SpotlightProjectPreview } from '@/components/dashboard/CashflowBridgeHero';
import { CashflowBreakdownSheet } from '@/components/dashboard/CashflowBreakdownSheet';
import { NeedsReviewBanner } from '@/components/dashboard/NeedsReviewBanner';

const DAY_MS = 86_400_000;

function parseIsoUtcMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function computeProjectBudgetProgress(
  project: Project,
  projectItems: ProjectItem[],
  baseCurrency: Currency,
) {
  const items = projectItems.filter(i => i.projectId === project.id && !i.ignored);
  const standaloneItems = items.filter(i => !i.isEstimate && !i.parentEstimateId && i.type !== 'revenue' && i.type !== 'transfer');
  const estimateBudgets = items.filter(i => i.isEstimate && i.type !== 'revenue');

  let paidBudget = 0;
  let remainingBudget = 0;
  let totalBudget = 0;

  for (const item of standaloneItems) {
    const inBase = convertCurrency(item.amount, item.currency, baseCurrency);
    totalBudget += inBase;
    if (item.paid) paidBudget += inBase;
    else remainingBudget += inBase;
  }

  for (const est of estimateBudgets) {
    const calc = getEstimateBudgetCalculations(est, projectItems, baseCurrency);
    totalBudget += calc.effectiveAmountCHF;
    paidBudget += calc.effectivePaidCHF;
    remainingBudget += calc.effectiveUnpaidCHF;
  }

  const emergencyReserve = getProjectEmergencyAmount(project, projectItems, baseCurrency);
  totalBudget += emergencyReserve;
  remainingBudget += emergencyReserve;

  const budgetProgressPct = totalBudget > 0 ? Math.min(100, Math.round((paidBudget / totalBudget) * 100)) : 0;

  return {
    totalBudget,
    paidBudget,
    remainingBudget,
    budgetProgressPct,
  };
}

export function Dashboard() {
  const { settledIds, triggerIfSettling } = useRecentlySettled();
  const { triggerImpulse, triggerBloom } = useAtmosphere();
  const {
    accounts,
    categories, addCategory,
    projects, addProject, projectItems, updateProjectItem, mergeTransactionWithProjectItem,
    projectCategoriesEnabled,
    transactions, updateTransaction, updateTransactionsBatch, deleteTransaction,
    recurringTransactions,
    baseCurrency, ratesVersion,
    projectionMonths: selectedMonths, setProjectionMonths,
    projectionDate: selectedDate, setProjectionDate,
  } = useData();
  const projection = useProjection();

  // Hovered/focused project preview for the single Runway FluxKnot
  const [spotlightProject, setSpotlightProject] = useState<SpotlightProjectPreview | null>(null);

  // Reconcile Balances dialog state
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);

  // Ephemeral Quick Calc overlay (shared in-memory state with Projects)
  const [quickCalcOpen, setQuickCalcOpen] = useState(false);
  const [quickCalcState, setQuickCalcStateRaw] = useState<QuickCalcState>(() => getInMemoryQuickCalcState());
  const setQuickCalcState: React.Dispatch<React.SetStateAction<QuickCalcState>> = useCallback((action) => {
    setQuickCalcStateRaw(prev => {
      const next = typeof action === 'function' ? action(prev) : action;
      setInMemoryQuickCalcState(next);
      return next;
    });
  }, []);
  const quickCalcHasContent = useMemo(
    () => hasInMemoryQuickCalcContent(quickCalcState),
    [quickCalcState],
  );

  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const visibleAccounts = useMemo(
    () =>
      accounts
        .filter(a => !a.excludeFromProjection)
        .sort(
          (a, b) =>
            convertCurrency(b.balance, b.currency, baseCurrency) -
            convertCurrency(a.balance, a.currency, baseCurrency),
        ),
    [accounts, baseCurrency],
  );
  const totalPositiveAccountBalance = useMemo(
    () =>
      visibleAccounts.reduce(
        (sum, acc) => sum + Math.max(0, convertCurrency(acc.balance, acc.currency, baseCurrency)),
        0,
      ),
    [visibleAccounts, baseCurrency],
  );

  // Transaction dialog state (add + edit)
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Delete transaction dialog state
  const [deleteTxDialogOpen, setDeleteTxDialogOpen] = useState(false);
  const [txToDelete, setTxToDelete] = useState<Transaction | null>(null);

  // Link / Make Recurring dialog state
  const [linkRecurringOpen, setLinkRecurringOpen] = useState(false);
  const [linkRecurringTx, setLinkRecurringTx] = useState<Transaction | null>(null);
  const [linkRecurringInitialRuleId, setLinkRecurringInitialRuleId] = useState<string | undefined>(undefined);

  // Merge with Future Transaction dialog state
  const [mergeFutureOpen, setMergeFutureOpen] = useState(false);
  const [mergeFutureTx, setMergeFutureTx] = useState<Transaction | null>(null);
  const [mergeFutureInitialId, setMergeFutureInitialId] = useState<string | undefined>(undefined);
  const [dismissedFutureMatches, setDismissedFutureMatches] = useState<Set<string>>(new Set());
  const [dismissedRecurringMatches, setDismissedRecurringMatches] = useState<Set<string>>(new Set());
  const [dismissedProjectItemMatches, setDismissedProjectItemMatches] = useState<Set<string>>(new Set());
  const [dismissedProjectSuggestions, setDismissedProjectSuggestions] = useState<Set<string>>(new Set());
  const [pendingProjectMerge, setPendingProjectMerge] = useState<{ tx: Transaction; match: ProjectItemMatch } | null>(null);

  // Active-today spotlight inline drawer toggle
  const [openSpotlightIds, setOpenSpotlightIds] = useState<Set<string>>(new Set());
  const toggleSpotlightDrawer = useCallback((projectId: string) => {
    setOpenSpotlightIds(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId); else next.add(projectId);
      return next;
    });
  }, []);

  const dismissFutureMatch = useCallback((txId: string) => {
    setDismissedFutureMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
  }, []);

  const dismissRecurringMatch = useCallback((txId: string) => {
    setDismissedRecurringMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
  }, []);

  const dismissProjectItemMatch = useCallback((txId: string) => {
    setDismissedProjectItemMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
  }, []);

  const dismissProjectSuggestion = useCallback((txId: string) => {
    setDismissedProjectSuggestions(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
  }, []);

  const recurringById = useMemo(
    () => new Map(recurringTransactions.map(rt => [rt.id, rt])),
    [recurringTransactions],
  );

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => { if (c.name) set.add(c.name); });
    transactions.forEach(t => { if (t.category) set.add(t.category); });
    recurringTransactions.forEach(rt => { if (rt.category) set.add(rt.category); });
    return Array.from(set);
  }, [categories, transactions, recurringTransactions]);

  // Dropdown open state for Cash Flow Breakdown blocks
  const [openBlocks, setOpenBlocks] = useState<Set<string>>(new Set());
  const toggleBlock = useCallback((key: string) => {
    setOpenBlocks(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  // Expanded preview state for Active Projects sheet
  const [openProjects, setOpenProjects] = useState<Set<string>>(new Set());
  const toggleProjectPreview = useCallback((projectId: string) => {
    setOpenProjects(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId); else next.add(projectId);
      return next;
    });
  }, []);

  // Derived dates and unverified queue
  const today = new Date().toISOString().split('T')[0];
  const unverifiedTransactions = useMemo(
    () => sortTransactionsDesc(transactions.filter(t => t.needsReview)),
    [transactions],
  );

  // Track dialog-driven triage resolution (MergeFutureDialog / LinkRecurringDialog) cleanly without double-firing
  const handledTriageSignalRef = useRef(false);
  const prevUnverifiedCountRef = useRef(unverifiedTransactions.length);

  useEffect(() => {
    const prev = prevUnverifiedCountRef.current;
    const curr = unverifiedTransactions.length;
    prevUnverifiedCountRef.current = curr;

    if (handledTriageSignalRef.current) {
      handledTriageSignalRef.current = false;
      return;
    }

    if (prev > 0 && curr < prev) {
      if (curr === 0) {
        triggerBloom({ paletteOverride: 'forest', strength: 0.95 });
      } else {
        triggerImpulse(0.85);
      }
    }
  }, [unverifiedTransactions.length, triggerBloom, triggerImpulse]);

  const activeProjectsSummary = useMemo(() => {
    void ratesVersion;
    return projects
      .filter(p => !p.archived && !p.name.toLowerCase().includes('wishlist'))
      .map(project => ({
        project,
        summary: getProjectUnpaidSummary(project.id, projectItems, baseCurrency),
        budget: computeProjectBudgetProgress(project, projectItems, baseCurrency),
      }));
  }, [projects, projectItems, baseCurrency, ratesVersion]);

  // Context-Adaptive State B: Active Today Projects spanning today's date
  const activeTodayProjects = useMemo(() => {
    void ratesVersion;
    const todayMs = parseIsoUtcMs(today);
    return activeProjectsSummary
      .filter(({ project }) => !project.ignored && isProjectActiveOnDate(project, today))
      .map(({ project, summary, budget }) => {
        const startIso = project.startDate?.slice(0, 10);
        const endIso = project.endDate?.slice(0, 10);
        let dateProgressPct: number | null = null;
        let dayLabel = 'Active today';
        let daysLeftLabel: string | null = null;
        let rangeLabel = '';

        if (startIso && endIso) {
          const low = startIso <= endIso ? startIso : endIso;
          const high = startIso <= endIso ? endIso : startIso;
          const startMs = parseIsoUtcMs(low);
          const endMs = parseIsoUtcMs(high);
          const totalDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
          const elapsedDays = Math.min(totalDays, Math.max(1, Math.round((todayMs - startMs) / DAY_MS) + 1));
          const daysRemaining = Math.max(0, totalDays - elapsedDays);
          dateProgressPct = Math.round((elapsedDays / totalDays) * 100);
          dayLabel = `Day ${elapsedDays} of ${totalDays}`;
          daysLeftLabel = daysRemaining === 0 ? 'Ends today' : `${daysRemaining}d left`;
          rangeLabel = `${formatDisplayDate(low)} – ${formatDisplayDate(high)}`;
        } else if (startIso) {
          rangeLabel = `Started ${formatDisplayDate(startIso)}`;
        } else if (endIso) {
          const endMs = parseIsoUtcMs(endIso);
          const daysRemaining = Math.max(0, Math.round((endMs - todayMs) / DAY_MS));
          daysLeftLabel = daysRemaining === 0 ? 'Ends today' : `${daysRemaining}d left`;
          rangeLabel = `Ends ${formatDisplayDate(endIso)}`;
        }

        return {
          project,
          summary,
          budget,
          dateProgressPct,
          dayLabel,
          daysLeftLabel,
          rangeLabel,
        };
      });
  }, [activeProjectsSummary, today, ratesVersion]);

  const handleMonthsChange = useCallback((months: number) => {
    setProjectionMonths(months);
    triggerBloom({ strength: 0.45 });
  }, [setProjectionMonths, triggerBloom]);

  const handleDateChange = useCallback((dateStr: string) => {
    setProjectionDate(dateStr || null);
    triggerBloom({ strength: 0.45 });
  }, [setProjectionDate, triggerBloom]);

  const openAddTx = useCallback(() => {
    setEditingTx(null);
    setTxDialogOpen(true);
  }, []);

  const openEditTx = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setTxDialogOpen(true);
  }, []);

  const confirmTx = useCallback((id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const wasUnpaid = !tx.paid;
      const isClearingLast = unverifiedTransactions.length === 1 && unverifiedTransactions[0].id === id;
      handledTriageSignalRef.current = true;
      updateTransaction({ ...tx, paid: true, needsReview: false });
      if (isClearingLast) {
        triggerBloom({ paletteOverride: 'forest', strength: 0.95 });
      } else {
        triggerImpulse(0.85);
      }
      toast.success(wasUnpaid ? 'Transaction marked as paid & confirmed' : 'Transaction confirmed');
    }
  }, [transactions, unverifiedTransactions, updateTransaction, triggerBloom, triggerImpulse]);

  const futureMatchByTxId = useMemo(() => {
    const map = new Map<string, FutureMatchCandidate>();
    for (const tx of transactions) {
      if (!tx.needsReview || !tx.paid || tx.recurringId || dismissedFutureMatches.has(tx.id)) continue;
      const match = findBestFutureMatch(tx, transactions);
      if (match) map.set(tx.id, match);
    }
    return map;
  }, [transactions, dismissedFutureMatches]);

  const recurringMatchByTxId = useMemo(() => {
    const map = new Map<string, RecurringOccurrenceMatchCandidate>();
    if (recurringTransactions.length === 0) return map;
    for (const tx of transactions) {
      if (
        !tx.needsReview ||
        !tx.paid ||
        tx.ignored ||
        tx.recurringId ||
        futureMatchByTxId.has(tx.id) ||
        dismissedRecurringMatches.has(tx.id)
      ) {
        continue;
      }
      const match = findBestRecurringOccurrenceMatch(tx, recurringTransactions, transactions);
      if (match) map.set(tx.id, match);
    }
    return map;
  }, [transactions, recurringTransactions, futureMatchByTxId, dismissedRecurringMatches]);

  const projectItemMatchByTxId = useMemo(() => {
    const map = new Map<string, ProjectItemMatch>();
    for (const tx of transactions) {
      if (!tx.needsReview || !tx.paid || tx.ignored || tx.recurringId || dismissedProjectItemMatches.has(tx.id)) continue;
      const match = findBestProjectItemMatch(tx, projects, projectItems, {
        useProjectCategories: projectCategoriesEnabled,
      });
      if (match) map.set(tx.id, match);
    }
    return map;
  }, [transactions, projects, projectItems, projectCategoriesEnabled, dismissedProjectItemMatches]);

  const projectSuggestionByTxId = useMemo(() => {
    const map = new Map<string, ProjectSuggestion>();
    for (const tx of transactions) {
      if (!tx.needsReview || tx.projectId || tx.ignored || dismissedProjectSuggestions.has(tx.id)) continue;
      if (projectItemMatchByTxId.has(tx.id)) continue;
      const suggestion = findBestProjectSuggestion(tx, projects, projectItems, transactions, {
        useProjectCategories: projectCategoriesEnabled,
      });
      if (suggestion) map.set(tx.id, suggestion);
    }
    return map;
  }, [transactions, projects, projectItems, projectCategoriesEnabled, dismissedProjectSuggestions, projectItemMatchByTxId]);

  const executeMergeProjectItem = useCallback((
    tx: Transaction,
    match: ProjectItemMatch,
    useItemAmount: boolean,
  ) => {
    const isClearingLast = tx.needsReview && unverifiedTransactions.length === 1 && unverifiedTransactions[0].id === tx.id;
    handledTriageSignalRef.current = true;
    mergeTransactionWithProjectItem(tx.id, match.item.id, { useItemName: true, useItemAmount });
    if (isClearingLast) {
      triggerBloom({ paletteOverride: 'forest', strength: 0.95 });
    } else {
      triggerImpulse(0.85);
    }
    const path = match.parentEstimate
      ? `${match.project.name} > ${match.parentEstimate.description} > ${match.item.description}`
      : `${match.project.name} > ${match.item.description}`;
    toast.success(`Merged with "${path}" & verified`);
  }, [mergeTransactionWithProjectItem, unverifiedTransactions, triggerBloom, triggerImpulse]);

  const handleMergeProjectItem = useCallback((tx: Transaction, match: ProjectItemMatch) => {
    if (tx.currency !== match.item.currency) {
      setPendingProjectMerge({ tx, match });
      return;
    }
    executeMergeProjectItem(tx, match, false);
  }, [executeMergeProjectItem]);

  const hasMergeCandidates = useMemo(
    () => transactions.filter(t => !t.ignored).length > 1,
    [transactions],
  );

  const handleTransactionCategorySelect = useCallback((tx: Transaction, category: string | undefined) => {
    const trimmed = category?.trim() || undefined;
    updateTransaction({ ...tx, category: trimmed });
    toast.success(trimmed ? `Category set to "${trimmed}"` : 'Category removed');
  }, [updateTransaction]);

  const handleTransactionProjectSelect = useCallback((
    tx: Transaction,
    projectId: string | undefined,
    estimateBudgetId?: string | undefined,
  ) => {
    updateTransaction({ ...tx, projectId, estimateBudgetId });
  }, [updateTransaction]);

  const handleApplyProjectSuggestion = useCallback((
    tx: Transaction,
    projectId: string,
    estimateBudgetId?: string,
  ) => {
    updateTransaction({ ...tx, projectId, estimateBudgetId });
    triggerImpulse(0.65);
    const proj = projects.find(p => p.id === projectId);
    const est = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId) : undefined;
    if (proj && est) {
      toast.success(`Attached to "${proj.name} > ${est.description}"`);
    } else if (proj) {
      toast.success(`Attached to project "${proj.name}"`);
    }
  }, [updateTransaction, projects, projectItems, triggerImpulse]);

  const handleTransactionLinkToProject = useCallback((
    tx: Transaction,
    projectId: string,
    projectName: string,
    estimateBudgetId?: string,
  ) => {
    if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
      addCategory({ name: projectName, color: '#16181D', icon: 'Folder' });
    }
    updateTransaction({ ...tx, category: projectName, projectId, estimateBudgetId });
    const estDesc = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
    toast.success(estDesc ? `Linked to "${projectName} > ${estDesc}"` : `Linked to project "${projectName}"`);
  }, [categories, addCategory, updateTransaction, projectItems]);

  const confirmDeleteTx = useCallback(() => {
    if (txToDelete) {
      deleteTransaction(txToDelete.id);
      toast.success('Transaction deleted');
      setDeleteTxDialogOpen(false);
      setTxToDelete(null);
    }
  }, [txToDelete, deleteTransaction]);

  const toggleTxPaid = useCallback((id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const settling = !tx.paid;
      updateTransaction({ ...tx, paid: settling });
      if (settling) triggerImpulse(0.55);
      toast.success(`Transaction marked as ${tx.paid ? 'unpaid' : 'paid'}`);
    }
  }, [transactions, updateTransaction, triggerImpulse]);

  const toggleProjectItemPaid = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      const settling = !item.paid;
      updateProjectItem({ ...item, paid: settling });
      if (settling) triggerImpulse(0.55);
      toast.success(`Item marked as ${item.paid ? 'unpaid' : 'paid'}`);
    }
  }, [projectItems, updateProjectItem, triggerImpulse]);

  const isBalanceReconciliation = (t: Transaction) =>
    (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment';
  const recentTransactions = sortTransactionsDesc(
    transactions.filter(
      t =>
        t.type !== 'transfer' &&
        !isBalanceReconciliation(t) &&
        (t.date < today || (t.date === today && t.paid) || (t.source === 'todoist' && t.date <= today)),
    ),
  ).slice(0, 6);

  const confirmAllUnverified = useCallback(() => {
    const ids = transactions.filter(t => t.needsReview).map(t => t.id);
    if (ids.length === 0) return;
    handledTriageSignalRef.current = true;
    updateTransactionsBatch(ids, { paid: true, needsReview: false });
    triggerBloom({ paletteOverride: 'forest', strength: 1.0 });
    toast.success(`Confirmed ${ids.length} transaction${ids.length === 1 ? '' : 's'}`);
  }, [transactions, updateTransactionsBatch, triggerBloom]);

  const ignoredProjectIds = new Set(projects.filter(p => p.ignored).map(p => p.id));
  const ignoredEstimateIds = new Set(
    projectItems.filter(i => i.isEstimate && (i.ignored || ignoredProjectIds.has(i.projectId))).map(i => i.id),
  );
  const isTxHidden = (t: { ignored?: boolean; projectId?: string; estimateBudgetId?: string }) =>
    Boolean(t.ignored || (t.projectId && ignoredProjectIds.has(t.projectId)) || (t.estimateBudgetId && ignoredEstimateIds.has(t.estimateBudgetId)));
  const isPiHidden = (i: ProjectItem) =>
    Boolean(i.ignored || ignoredProjectIds.has(i.projectId) || (i.parentEstimateId && ignoredEstimateIds.has(i.parentEstimateId)));

  const allActiveUnpaidProjectItems = sortProjectItemsAsc(
    projectItems.filter(i => !i.paid && !i.isEstimate && !isPiHidden(i)),
  );
  const unpaidItemsCount = allActiveUnpaidProjectItems.length;
  const unpaidItemsTotal = allActiveUnpaidProjectItems
    .reduce((sum, i) => sum + convertCurrency(i.amount, i.currency, baseCurrency), 0);

  // Data for breakdown dropdowns
  const futureDateStr = selectedDate || (() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const d = new Date(now);
    d.setMonth(d.getMonth() + selectedMonths);
    return d.toISOString().split('T')[0];
  })();

  const unpaidExpensesList = sortTransactionsAsc(
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'expense' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr),
  );
  const unpaidRevenuesList = sortTransactionsAsc(
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'revenue' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr),
  );
  const unpaidInvestmentsList = sortTransactionsAsc(
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'investment' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr),
  );

  const buildUnpaidProjectBreakdownList = (type: 'expense' | 'revenue') => {
    const entries: ProjectItem[] = [];
    for (const item of projectItems) {
      if (item.type !== type || isPiHidden(item)) continue;
      if (item.date && item.date > futureDateStr) continue;
      if (item.isEstimate) {
        const calc = getEstimateBudgetCalculations(item, projectItems, baseCurrency);
        if (calc.remainingAmountCHF > 0.005) {
          entries.push({ ...item, amount: calc.remainingAmount });
        }
      } else if (!item.paid && !item.linkedTransactionId) {
        entries.push(item);
      }
    }
    return sortProjectItemsAsc(entries);
  };

  const unpaidProjectExpensesList = buildUnpaidProjectBreakdownList('expense');
  const unpaidProjectRevenuesList = buildUnpaidProjectBreakdownList('revenue');
  const projectEmergencyExpensesList = projects
    .filter(p => !p.ignored && !p.archived && p.emergencyPercent && p.emergencyPercent > 0 && (!p.startDate || p.startDate <= futureDateStr))
    .map(p => ({ project: p, amount: getProjectEmergencyAmount(p, projectItems, baseCurrency) }))
    .filter(entry => entry.amount > 0);

  const recurringRevenuesList = recurringTransactions.filter(t => !t.isEstimate && getEffectiveCashflowType(t, accountById) === 'revenue' && !isTxHidden(t));
  const recurringExpensesList = recurringTransactions.filter(t => !t.isEstimate && getEffectiveCashflowType(t, accountById) === 'expense' && !isTxHidden(t));
  const recurringInvestmentsList = recurringTransactions.filter(t => !t.isEstimate && getEffectiveCashflowType(t, accountById) === 'investment' && !isTxHidden(t));
  const estimateExpensesList = recurringTransactions.filter(t => t.isEstimate && getEffectiveCashflowType(t, accountById) !== 'revenue' && getEffectiveCashflowType(t, accountById) !== null && !isTxHidden(t));
  const estimateRevenuesList = recurringTransactions.filter(t => t.isEstimate && getEffectiveCashflowType(t, accountById) === 'revenue' && !isTxHidden(t));

  const computeOccurrences = (rt: RecurringTransaction): number =>
    countUnfulfilledRecurringOccurrences(rt, transactions, selectedDate, selectedMonths);

  const getOccurrenceDates = (rt: RecurringTransaction): string[] => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const futureDate = selectedDate
      ? parseLocalDate(selectedDate)
      : new Date(now.getFullYear(), now.getMonth() + selectedMonths, now.getDate());
    return getUnfulfilledRecurringOccurrences(rt, transactions, now, futureDate)
      .map(d => {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return formatDisplayDate(iso);
      });
  };

  const totalIncoming =
    projection.unpaidRevenues +
    projection.unpaidProjectRevenues +
    projection.recurringRevenues +
    projection.recurringRevenueEstimates;
  const totalOutgoing =
    projection.unpaidExpenses +
    projection.unpaidProjectExpenses +
    projection.recurringExpenses +
    projection.recurringEstimates +
    projection.unpaidInvestments +
    projection.recurringInvestments;
  const activeRecurringCount = recurringTransactions.filter(r => !r.isEstimate && !r.ignored).length;

  return (
    <div className="space-y-8">
      {/* 1. Asymmetric Runway Hero Stage + Unboxed Flux Knot */}
      <CashflowBridgeHero
        baseCurrency={baseCurrency}
        currentCash={projection.currentCash}
        projectedCash={projection.projectedCash}
        totalIncoming={totalIncoming}
        totalOutgoing={totalOutgoing}
        totalInvestments={projection.totalInvestments}
        activeAccountsCount={visibleAccounts.length}
        activeRecurringCount={activeRecurringCount}
        unverifiedCount={unverifiedTransactions.length}
        selectedDate={selectedDate}
        selectedMonths={selectedMonths}
        onMonthsChange={handleMonthsChange}
        onDateChange={handleDateChange}
        spotlightProject={spotlightProject}
      />

      {/* 2. Context-Adaptive Priority Band */}
      {/* State A: Triage Sunset Banner (when unverified captures await review) */}
      <NeedsReviewBanner
        transactions={unverifiedTransactions}
        accountById={accountById}
        recurringById={recurringById}
        projects={projects}
        projectItems={projectItems}
        existingCategories={existingCategories}
        hasMergeCandidates={hasMergeCandidates}
        futureMatchByTxId={futureMatchByTxId}
        recurringMatchByTxId={recurringMatchByTxId}
        projectItemMatchByTxId={projectItemMatchByTxId}
        projectSuggestionByTxId={projectSuggestionByTxId}
        onConfirm={confirmTx}
        onConfirmAll={confirmAllUnverified}
        onCategorySelect={handleTransactionCategorySelect}
        onLinkToProject={handleTransactionLinkToProject}
        onProjectSelect={handleTransactionProjectSelect}
        onCreateProject={(name) => addProject({ name })}
        onOpenMergeFuture={(tx, initialFutureId) => {
          setMergeFutureTx(tx);
          setMergeFutureInitialId(initialFutureId);
          setMergeFutureOpen(true);
        }}
        onDismissFutureMatch={dismissFutureMatch}
        onOpenLinkRecurring={(tx, initialRuleId) => {
          setLinkRecurringTx(tx);
          setLinkRecurringInitialRuleId(initialRuleId);
          setLinkRecurringOpen(true);
        }}
        onDismissRecurringMatch={dismissRecurringMatch}
        onMergeProjectItem={handleMergeProjectItem}
        onDismissProjectItemMatch={dismissProjectItemMatch}
        onApplyProjectSuggestion={handleApplyProjectSuggestion}
        onDismissProjectSuggestion={dismissProjectSuggestion}
        onEdit={openEditTx}
        onDelete={(tx) => {
          setTxToDelete(tx);
          setDeleteTxDialogOpen(true);
        }}
      />

      {/* State B: Active Today Project Spotlight Capsule (collapses cleanly in State C) */}
      {activeTodayProjects.length > 0 && (
        <section aria-label="Active today projects" className="space-y-4">
          {activeTodayProjects.map(({ project, summary, budget, dateProgressPct, dayLabel, daysLeftLabel, rangeLabel }) => {
            const unpaidCount = summary.unpaidEntries.length;
            const settledCount = Math.max(0, summary.totalActiveCount - unpaidCount);
            const isDrawerOpen = unpaidCount > 0 && openSpotlightIds.has(project.id);
            const barWidth = dateProgressPct !== null ? dateProgressPct : budget.budgetProgressPct;

            return (
              <div
                key={project.id}
                onMouseEnter={() => setSpotlightProject({ name: project.name, progressPct: budget.budgetProgressPct })}
                onMouseLeave={() => setSpotlightProject(null)}
                onFocus={() => setSpotlightProject({ name: project.name, progressPct: budget.budgetProgressPct })}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setSpotlightProject(null);
                  }
                }}
                className="rounded-[32px] bg-[#E8F4FD] px-6 sm:px-7 py-5 sm:py-6 space-y-4 transition-colors duration-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#0369A1] shrink-0" aria-hidden="true" />
                      <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-foreground truncate">
                        {project.name}
                      </h2>
                      <span className="inline-flex items-center rounded-full bg-white/90 px-3 py-0.5 text-xs font-semibold text-sky-800 tabular-nums">
                        {dayLabel}
                        {daysLeftLabel ? ` · ${daysLeftLabel}` : ''}
                      </span>
                    </div>
                    {rangeLabel && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground/75 pl-5 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-sky-800 shrink-0" aria-hidden="true" />
                        <span>{rangeLabel}</span>
                      </p>
                    )}
                  </div>

                  {unpaidCount > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      aria-expanded={isDrawerOpen}
                      onClick={() => toggleSpotlightDrawer(project.id)}
                      className="h-9 rounded-full bg-white/90 hover:bg-white text-foreground px-4 text-xs font-semibold gap-1.5"
                    >
                      <span>{isDrawerOpen ? 'Hide items' : `Inspect ${unpaidCount} unpaid`}</span>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 text-sky-800 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                          isDrawerOpen && 'rotate-180',
                        )}
                      />
                    </Button>
                  )}
                </div>

                {/* Date / Budget Progress Bar */}
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-sky-900/10 overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-[#0369A1] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: `${Math.min(100, Math.max(barWidth, 4))}%` }}
                    />
                  </div>
                </div>

                {/* Concise Raised White Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 rounded-[24px] bg-white/85 px-4 sm:px-5 py-3.5 tabular-nums">
                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-foreground/75">
                      Settled items
                    </span>
                    <span className="block text-[14.5px] font-bold text-foreground">
                      {unpaidCount === 0 && summary.totalActiveCount > 0
                        ? `All settled (${summary.totalActiveCount})`
                        : `${settledCount} of ${summary.totalActiveCount} paid`}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-foreground/75">
                      Spent so far
                    </span>
                    <span className="block text-[14.5px] font-bold text-sky-900">
                      {formatCurrency(budget.paidBudget, baseCurrency)}
                      {budget.totalBudget > 0 && (
                        <span className="text-xs font-medium text-foreground/70">
                          {' '}/ {formatCurrency(budget.totalBudget, baseCurrency)}
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-foreground/75">
                      Remaining budget
                    </span>
                    <span className="block text-[14.5px] font-bold text-emerald-800">
                      {formatCurrency(budget.remainingBudget, baseCurrency)}
                    </span>
                  </div>
                </div>

                {/* Expandable Unpaid Items inside Spotlight */}
                {isDrawerOpen && (
                  <div className="rounded-2xl bg-white/90 p-3 space-y-1">
                    {summary.unpaidEntries.map(entry => {
                      const { item, amount, parentEstimateName } = entry;
                      const itemColor =
                        item.type === 'revenue'
                          ? 'text-emerald-700'
                          : item.type === 'investment'
                            ? 'text-amber-800'
                            : 'text-rose-700';
                      const itemPrefix = item.type === 'revenue' ? '+' : '−';

                      return (
                        <div
                          key={item.id}
                          className={cn(
                            'flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 hover:bg-[#F4F3EF]/80 transition-colors',
                            getExpenseRowStatusClasses({
                              paid: item.paid,
                              date: item.date,
                              ignored: item.ignored,
                              justSettled: settledIds.has(item.id),
                            }),
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <PaidStatusToggle
                              paid={item.paid}
                              date={item.date}
                              ignored={item.ignored}
                              size="sm"
                              onToggle={() => {
                                triggerIfSettling(item.id, item.paid);
                                toggleProjectItemPaid(item.id);
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-1 min-w-0 text-[13.5px]">
                                {parentEstimateName && (
                                  <span className="text-muted-foreground truncate max-w-[40%] shrink-0">
                                    {parentEstimateName} ·
                                  </span>
                                )}
                                <ExpenseDescription
                                  description={item.description}
                                  originalDescription={item.originalDescription}
                                  paid={item.paid}
                                  ignored={item.ignored}
                                />
                              </div>
                              {item.date && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  Expected {formatDisplayDate(item.date)}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={cn('text-[13.5px] font-semibold tabular-nums whitespace-nowrap', itemColor)}>
                            {itemPrefix}{formatCurrency(amount, item.currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* 3. Operational Workspace: Cash Flow Equation + Recent Activity & Accounts/Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-5">
          <CashflowBreakdownSheet
            baseCurrency={baseCurrency}
            projection={projection}
            selectedDate={selectedDate}
            selectedMonths={selectedMonths}
            openBlocks={openBlocks}
            toggleBlock={toggleBlock}
            projects={projects}
            unpaidRevenuesList={unpaidRevenuesList}
            unpaidProjectRevenuesList={unpaidProjectRevenuesList}
            recurringRevenuesList={recurringRevenuesList}
            estimateRevenuesList={estimateRevenuesList}
            unpaidExpensesList={unpaidExpensesList}
            unpaidProjectExpensesList={unpaidProjectExpensesList}
            projectEmergencyExpensesList={projectEmergencyExpensesList}
            recurringExpensesList={recurringExpensesList}
            estimateExpensesList={estimateExpensesList}
            unpaidInvestmentsList={unpaidInvestmentsList}
            recurringInvestmentsList={recurringInvestmentsList}
            computeOccurrences={computeOccurrences}
            getOccurrenceDates={getOccurrenceDates}
          />

          <button
            type="button"
            onClick={() => setQuickCalcOpen(true)}
            title="Open ephemeral quick calculation & comparison scratchpad"
            className="relative inline-flex h-24 w-24 flex-col items-center justify-center gap-2 rounded-[24px] bg-card text-foreground hover:bg-accent active:scale-[0.985] transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Calculator className="h-5 w-5 text-foreground" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-[-0.005em]">Quick Calc</span>
            {quickCalcHasContent && (
              <span
                className="absolute top-3 right-3 h-2 w-2 rounded-full bg-sky-700"
                aria-label="Active scratchpad in memory"
              />
            )}
          </button>
        </div>

        {/* Right Column: Recent Activity, Active Accounts, Active Projects */}
        <div className="lg:col-span-6 space-y-6">
          {/* Recent Activity — Warm-Stone Editorial Row Sheet */}
          <section aria-label="Recent transactions" className="rounded-[32px] bg-card p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Recent Activity</h2>
                <p className="text-sm text-muted-foreground">Latest settled and imported entries</p>
              </div>
              <Button size="sm" onClick={openAddTx}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>

            {recentTransactions.length === 0 ? (
              <div className="py-6 flex flex-col items-center text-center gap-3">
                <EmptyLedgerArt className="w-24 h-auto" />
                <p className="text-sm text-muted-foreground">No recent transactions yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/45">
                {recentTransactions.map(tx => {
                  const eff = getEffectiveCashflowType(tx, accountById);
                  const color =
                    eff === 'revenue'
                      ? 'text-emerald-700'
                      : eff === 'investment'
                        ? 'text-amber-800'
                        : eff === null
                          ? 'text-muted-foreground'
                          : 'text-foreground';
                  const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';

                  return (
                    <div
                      key={tx.id}
                      className={cn(
                        'group py-2.5 px-2.5 -mx-2.5 rounded-xl hover:bg-white/90 has-[[data-state=open]]:bg-white/90 transition-colors duration-150 flex items-center justify-between gap-3',
                        getExpenseRowStatusClasses({
                          paid: tx.paid,
                          date: tx.date,
                          ignored: tx.ignored,
                          justSettled: settledIds.has(tx.id),
                        }),
                        tx.needsReview && 'bg-[#FEF5E4]/85 hover:bg-[#FEF5E4]',
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <PaidStatusToggle
                          paid={tx.paid}
                          date={tx.date}
                          ignored={tx.ignored}
                          size="sm"
                          onToggle={() => {
                            triggerIfSettling(tx.id, tx.paid);
                            toggleTxPaid(tx.id);
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {tx.needsReview && (
                              tx.source === 'email' ? (
                                <span title="Scraped from email receipt">
                                  <Mail className="h-3.5 w-3.5 text-amber-800 shrink-0" />
                                </span>
                              ) : (
                                <span title="Imported from mobile/Todoist">
                                  <Smartphone className="h-3.5 w-3.5 text-amber-800 shrink-0" />
                                </span>
                              )
                            )}
                            <ExpenseDescription
                              description={tx.description}
                              originalDescription={tx.originalDescription}
                              paid={tx.paid}
                              ignored={tx.ignored}
                              className="text-[14.5px] font-medium"
                            />
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatDisplayDate(tx.date)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {(() => {
                          const onlyProject = Boolean(tx.projectId && !tx.category);
                          const revealLeftClasses =
                            'w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-hover:mr-2 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 group-focus-within:mr-2 has-[[data-state=open]]:w-auto has-[[data-state=open]]:overflow-visible has-[[data-state=open]]:opacity-100 has-[[data-state=open]]:mr-2 transition-opacity duration-150';
                          const revealRightClasses =
                            'w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 has-[[data-state=open]]:w-auto has-[[data-state=open]]:overflow-visible has-[[data-state=open]]:opacity-100 transition-opacity duration-150';
                          const projectEl = (
                            <div
                              className={cn(
                                !tx.projectId
                                  ? revealLeftClasses
                                  : !onlyProject && 'mr-2',
                              )}
                            >
                              <ProjectCell
                                projectId={tx.projectId}
                                estimateBudgetId={tx.estimateBudgetId}
                                projects={projects}
                                projectItems={projectItems}
                                onSelect={(projId, estId) => handleTransactionProjectSelect(tx, projId, estId)}
                                onCreateProject={(name) => addProject({ name })}
                                disabled={tx.ignored}
                              />
                            </div>
                          );
                          const categoryEl = (
                            <div
                              className={cn(
                                !tx.category && (onlyProject ? revealLeftClasses : revealRightClasses),
                              )}
                            >
                              <CategoryCell
                                category={tx.category}
                                projectId={tx.projectId}
                                estimateBudgetId={tx.estimateBudgetId}
                                description={tx.description}
                                onSelect={(cat) => handleTransactionCategorySelect(tx, cat)}
                                onLinkToProject={(projId, catName, estId) => handleTransactionLinkToProject(tx, projId, catName, estId)}
                                existingCategories={existingCategories}
                                compactIconOnly={Boolean(tx.projectId)}
                                suppressToast
                              />
                            </div>
                          );
                          return (
                            <div className="flex items-center">
                              {onlyProject ? (
                                <>
                                  {categoryEl}
                                  {projectEl}
                                </>
                              ) : (
                                <>
                                  {projectEl}
                                  {categoryEl}
                                </>
                              )}
                            </div>
                          );
                        })()}
                        <span className="text-[14.5px] whitespace-nowrap tabular-nums">
                          <span className={getExpenseAmountClasses({ paid: tx.paid, ignored: tx.ignored, colorClass: color })}>
                            {prefix}{formatCurrency(tx.amount, tx.currency)}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active Accounts Sheet */}
          <section aria-label="Active accounts" className="rounded-[32px] bg-card p-6 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Active Accounts</h2>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {visibleAccounts.length} {visibleAccounts.length === 1 ? 'account' : 'accounts'} included in forecast
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setReconcileDialogOpen(true)}
                disabled={accounts.length === 0}
                className="bg-white/90 hover:bg-white"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Reconcile
              </Button>
            </div>

            {visibleAccounts.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">No visible accounts yet.</p>
            ) : (
              <div className="divide-y divide-border/45">
                {visibleAccounts.map(account => {
                  const balanceInBase = convertCurrency(account.balance, account.currency, baseCurrency);
                  const sharePct =
                    totalPositiveAccountBalance > 0 && balanceInBase > 0
                      ? Math.min(100, (balanceInBase / totalPositiveAccountBalance) * 100)
                      : 0;

                  return (
                    <div key={account.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[14.5px] font-medium text-foreground truncate">{account.name}</span>
                          <span className="font-mono text-xs font-medium text-foreground/75 rounded-full bg-white/90 px-2 py-0.5 shrink-0">
                            {account.currency}
                          </span>
                        </div>
                        {sharePct > 0 && (
                          <div className="w-28 h-1 rounded-full bg-foreground/[0.07] overflow-hidden" aria-hidden="true">
                            <div
                              className="h-full rounded-full bg-[#0369A1]/70 transition-[width] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
                              style={{ width: `${Math.max(sharePct, 3)}%` }}
                            />
                          </div>
                        )}
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="text-[14.5px] font-semibold text-foreground">
                          {formatCurrency(account.balance, account.currency)}
                        </p>
                        {account.currency !== baseCurrency && (
                          <p className="text-xs text-muted-foreground">
                            ≈ {formatCurrency(balanceInBase, baseCurrency)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active Projects Sheet */}
          <section aria-label="Active projects" className="rounded-[32px] bg-card p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Active Projects</h2>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {activeProjectsSummary.length} active
                  {unpaidItemsCount > 0 && ` · ${unpaidItemsCount} unpaid (${formatCurrency(unpaidItemsTotal, baseCurrency)})`}
                </p>
              </div>
            </div>

            {activeProjectsSummary.length === 0 ? (
              <div className="py-5 flex flex-col items-center text-center gap-3">
                <EmptyProjectsArt className="w-24 h-auto" />
                <p className="text-sm text-muted-foreground">No active projects right now.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/45">
                {activeProjectsSummary.map(({ project, summary, budget }) => {
                  const { totalActiveCount, unpaidEntries, netUnpaidInBase } = summary;
                  const unpaidCount = unpaidEntries.length;
                  const isOpen = unpaidCount > 0 && openProjects.has(project.id);
                  const previewNames = unpaidEntries.slice(0, 3).map(e => e.item.description).join(', ');
                  const extraCount = Math.max(0, unpaidCount - 3);
                  const netToneClass =
                    netUnpaidInBase > 0.005
                      ? 'text-emerald-700'
                      : netUnpaidInBase < -0.005
                        ? 'text-rose-700'
                        : 'text-muted-foreground';
                  const netPrefix =
                    netUnpaidInBase > 0.005 ? '+' : netUnpaidInBase < -0.005 ? '−' : '';

                  if (unpaidCount === 0) {
                    return (
                      <div
                        key={project.id}
                        onMouseEnter={() => setSpotlightProject({ name: project.name, progressPct: budget.budgetProgressPct })}
                        onMouseLeave={() => setSpotlightProject(null)}
                        className={cn(
                          'py-3 flex justify-between items-center gap-3',
                          project.ignored && 'opacity-50',
                        )}
                      >
                        <span className="text-[14.5px] font-medium inline-flex items-center gap-1.5 min-w-0 text-foreground">
                          {project.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                          <span className="truncate">{project.name}</span>
                        </span>
                        <span className="text-xs font-semibold text-emerald-700 tabular-nums shrink-0">
                          All settled ({totalActiveCount})
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={project.id}
                      onMouseEnter={() => setSpotlightProject({ name: project.name, progressPct: budget.budgetProgressPct })}
                      onMouseLeave={() => setSpotlightProject(null)}
                      className={cn('py-1', project.ignored && 'opacity-50')}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        className="w-full rounded-xl px-2.5 py-2.5 -mx-2.5 text-left hover:bg-white/90 transition-colors duration-150 cursor-pointer space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => toggleProjectPreview(project.id)}
                      >
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-[14.5px] font-medium inline-flex items-center gap-1.5 min-w-0 text-foreground">
                            {project.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                            <span className="truncate">{project.name}</span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-medium text-muted-foreground tabular-nums">
                              {unpaidCount}/{totalActiveCount} unpaid
                            </span>
                            <span className={cn('text-sm font-semibold tabular-nums', netToneClass)}>
                              {netPrefix}{formatCurrency(Math.abs(netUnpaidInBase), baseCurrency)}
                            </span>
                            <ChevronDown
                              className={cn(
                                'h-4 w-4 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0',
                                isOpen && 'rotate-180 text-foreground',
                              )}
                            />
                          </div>
                        </div>
                        {!isOpen && (
                          <p className="text-xs text-muted-foreground truncate">
                            {previewNames}
                            {extraCount > 0 && ` +${extraCount} more`}
                          </p>
                        )}
                      </button>

                      {isOpen && (
                        <div className="pl-2 pr-1 pt-1 pb-2.5 space-y-1">
                          {unpaidEntries.map(entry => {
                            const { item, amount, parentEstimateName } = entry;
                            const itemColor =
                              item.type === 'revenue'
                                ? 'text-emerald-700'
                                : item.type === 'investment'
                                  ? 'text-amber-800'
                                  : 'text-rose-700';
                            const itemPrefix = item.type === 'revenue' ? '+' : '−';

                            return (
                              <div
                                key={item.id}
                                className={cn(
                                  'flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/85 transition-colors duration-150',
                                  getExpenseRowStatusClasses({
                                    paid: item.paid,
                                    date: item.date,
                                    ignored: item.ignored,
                                    justSettled: settledIds.has(item.id),
                                  }),
                                )}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <PaidStatusToggle
                                    paid={item.paid}
                                    date={item.date}
                                    ignored={item.ignored}
                                    size="sm"
                                    onToggle={() => {
                                      triggerIfSettling(item.id, item.paid);
                                      toggleProjectItemPaid(item.id);
                                    }}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline gap-1 min-w-0 text-xs">
                                      {parentEstimateName && (
                                        <span className="text-muted-foreground truncate max-w-[40%] shrink-0">
                                          {parentEstimateName} ·
                                        </span>
                                      )}
                                      <ExpenseDescription
                                        description={item.description}
                                        originalDescription={item.originalDescription}
                                        paid={item.paid}
                                        ignored={item.ignored}
                                      />
                                    </div>
                                    {item.date && (
                                      <span className="text-xs text-muted-foreground tabular-nums">
                                        Expected {formatDisplayDate(item.date)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <span className={cn('text-xs font-semibold tabular-nums whitespace-nowrap', itemColor)}>
                                  {itemPrefix}{formatCurrency(amount, item.currency)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Reconcile Balances Dialog */}
      <ReconcileBalancesDialog
        open={reconcileDialogOpen}
        onOpenChange={setReconcileDialogOpen}
      />

      {/* Quick Calc Ephemeral Overlay */}
      <QuickCalcOverlay
        open={quickCalcOpen}
        onOpenChange={setQuickCalcOpen}
        baseCurrency={baseCurrency}
        state={quickCalcState}
        onStateChange={setQuickCalcState}
      />

      {/* Transaction Dialog (Add & Edit) */}
      <TransactionFormDialog
        open={txDialogOpen}
        onOpenChange={(open) => {
          setTxDialogOpen(open);
          if (!open) setEditingTx(null);
        }}
        editingTx={editingTx}
      />

      {/* Delete Transaction Dialog */}
      <Dialog open={deleteTxDialogOpen} onOpenChange={setDeleteTxDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Transaction</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete <strong className="text-foreground">{txToDelete?.description}</strong>? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTxDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteTx}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link / Make Recurring Dialog */}
      <LinkRecurringDialog
        transaction={linkRecurringTx}
        initialRuleId={linkRecurringInitialRuleId}
        open={linkRecurringOpen}
        onOpenChange={(open) => {
          setLinkRecurringOpen(open);
          if (!open) {
            setLinkRecurringTx(null);
            setLinkRecurringInitialRuleId(undefined);
          }
        }}
      />

      {/* Merge with Future Transaction Dialog */}
      <MergeFutureDialog
        transaction={mergeFutureTx}
        initialFutureTxId={mergeFutureInitialId}
        open={mergeFutureOpen}
        onOpenChange={(open) => {
          setMergeFutureOpen(open);
          if (!open) {
            setMergeFutureTx(null);
            setMergeFutureInitialId(undefined);
          }
        }}
      />

      {/* Currency Conflict Dialog for Project Item Merge */}
      {pendingProjectMerge && (
        <MergeCurrencyConflictDialog
          open={Boolean(pendingProjectMerge)}
          onOpenChange={(open) => {
            if (!open) setPendingProjectMerge(null);
          }}
          incomingLabel="Incoming transaction"
          incomingDescription={pendingProjectMerge.tx.description}
          incomingAmount={pendingProjectMerge.tx.amount}
          incomingCurrency={pendingProjectMerge.tx.currency}
          matchedLabel="Planned project item"
          matchedDescription={
            pendingProjectMerge.match.parentEstimate
              ? `${pendingProjectMerge.match.project.name} › ${pendingProjectMerge.match.parentEstimate.description} › ${pendingProjectMerge.match.item.description}`
              : `${pendingProjectMerge.match.project.name} › ${pendingProjectMerge.match.item.description}`
          }
          matchedAmount={pendingProjectMerge.match.item.amount}
          matchedCurrency={pendingProjectMerge.match.item.currency}
          onConfirm={(choice) => {
            executeMergeProjectItem(
              pendingProjectMerge.tx,
              pendingProjectMerge.match,
              choice === 'matched',
            );
            setPendingProjectMerge(null);
          }}
        />
      )}
    </div>
  );
}
