import { Fragment, useEffect, useRef, useState, useCallback, useMemo, type CSSProperties, type ReactNode } from 'react';
import { Plus, Calculator, CalendarPlus, ChevronDown, EyeOff, Repeat, RefreshCw } from 'lucide-react';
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
import type { Currency, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { EmptyLedgerArt, EmptyProjectsArt } from '@/components/ui/SpotIllustrations';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  getTodayIsoDate,
  isExpenseOverdue,
  useRecentlySettled,
} from '@/lib/expense-status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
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
import { AccountsSetupDialog } from '@/components/AccountsSetupDialog';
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
  type ProjectItemMatch,
  type ProjectSuggestion,
} from '@/lib/project-matcher';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import { isTransactionNeedingReview } from '@/lib/review-reasons';
import { ConcaveBridge, CurrentCashCard, DashboardForecastPipeline } from '@/components/dashboard/DashboardForecastPipeline';
import { DashboardSettings } from '@/components/dashboard/DashboardSettings';
import { NeedsReviewBanner } from '@/components/dashboard/NeedsReviewBanner';
import {
  RecentTransactionsSettings,
  loadRecentTxViewConfig,
  saveRecentTxViewConfig,
  type RecentTxViewConfig,
} from '@/components/dashboard/RecentTransactionsSettings';

// Exact Needs Review amber surface and a mostly-yellow end tint with a subtle hint of the emerald-700 confirm button
const REVIEW_SURFACE_AMBER = '#FEF6D8';
const REVIEW_IMPULSE_END_TINT = '#E3EEDD';

export interface DashboardProps {
  onOpenProject?: (projectId: string) => void;
  onAddSpendingEstimate?: () => void;
}

export function Dashboard({ onOpenProject, onAddSpendingEstimate }: DashboardProps = {}) {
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
    dashboardForecastLayout, setDashboardForecastLayout,
    dashboardSeparateCurrentCash, setDashboardSeparateCurrentCash,
    reviewLayout, setReviewLayout, reviewRules,
  } = useData();
  const projection = useProjection();
  const projection12m = useProjection(12);

  // Reconcile, Project & Quick Calc dialog state
  const [reconcileDialogOpen, setReconcileDialogOpen] = useState(false);
  const [setupDialogOpen, setSetupDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectStartDate, setProjectStartDate] = useState('');
  const [projectEndDate, setProjectEndDate] = useState('');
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

  // Recent Transactions card view preferences
  const [recentTxView, setRecentTxView] = useState<RecentTxViewConfig>(loadRecentTxViewConfig);
  const handleRecentTxViewChange = useCallback((next: RecentTxViewConfig) => {
    setRecentTxView(next);
    saveRecentTxViewConfig(next);
  }, []);

  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const projectById = useMemo(() => new Map(projects.map(p => [p.id, p])), [projects]);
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

  // Transaction dialog state (add + plan + edit)
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [txDialogMode, setTxDialogMode] = useState<'add' | 'plan'>('add');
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

  const dismissFutureMatch = useCallback((txId: string, autoConfirm = false) => {
    setDismissedFutureMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
    if (autoConfirm) {
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        updateTransaction({ ...tx, paid: true, needsReview: false });
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction]);

  const dismissRecurringMatch = useCallback((txId: string, autoConfirm = false) => {
    setDismissedRecurringMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
    if (autoConfirm) {
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        updateTransaction({ ...tx, paid: true, needsReview: false });
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction]);

  const dismissProjectItemMatch = useCallback((txId: string, autoConfirm = false) => {
    setDismissedProjectItemMatches(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
    if (autoConfirm) {
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        updateTransaction({ ...tx, paid: true, needsReview: false });
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction]);

  const dismissProjectSuggestion = useCallback((txId: string, autoConfirm = false) => {
    setDismissedProjectSuggestions(prev => {
      const next = new Set(prev);
      next.add(txId);
      return next;
    });
    if (autoConfirm) {
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        updateTransaction({ ...tx, paid: true, needsReview: false });
        toast.success('Confirmed without project');
      }
    }
  }, [transactions, updateTransaction]);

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

  // Derived check for default open/closed drawer state (evaluated on mount by drawers)
  const hasUnverifiedTransactions = useMemo(() => {
    const todayStr = getTodayIsoDate();
    return transactions.some(t => isTransactionNeedingReview(t, todayStr, reviewRules));
  }, [transactions, reviewRules]);

  // Column vertical anchor: centers columns normally, then pins both columns' top offsets
  // once Cash Flow Breakdown is open so inner dropdowns expand strictly downward without shifting the cursor or left column
  const gridRef = useRef<HTMLDivElement>(null);
  const leftColRef = useRef<HTMLDivElement>(null);
  const rightColRef = useRef<HTMLDivElement>(null);
  const isBreakdownOpenRef = useRef(!hasUnverifiedTransactions);
  const [columnAnchor, setColumnAnchor] = useState<{ left: number; right: number } | null>(null);

  const lockColumnAnchor = useCallback(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(min-width: 1024px)').matches) return;
    const grid = gridRef.current;
    const left = leftColRef.current;
    const right = rightColRef.current;
    if (!grid || !left || !right) return;
    const gridTop = grid.getBoundingClientRect().top;
    const leftTop = Math.max(0, Math.round(left.getBoundingClientRect().top - gridTop));
    const rightTop = Math.max(0, Math.round(right.getBoundingClientRect().top - gridTop));
    setColumnAnchor({ left: leftTop, right: rightTop });
  }, []);

  const handleBreakdownOpenChange = useCallback((open: boolean) => {
    isBreakdownOpenRef.current = open;
    if (!open) {
      setColumnAnchor(null);
    }
  }, []);

  const handleBreakdownOpenSettled = useCallback(() => {
    if (isBreakdownOpenRef.current) {
      lockColumnAnchor();
    }
  }, [lockColumnAnchor]);

  const handleBreakdownCloseSettled = useCallback(() => {
    setOpenBlocks(prev => (prev.size > 0 ? new Set() : prev));
  }, []);

  useEffect(() => {
    setColumnAnchor(null);
  }, [dashboardSeparateCurrentCash, dashboardForecastLayout]);

  useEffect(() => {
    const onResize = () => setColumnAnchor(null);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Dropdown open state for Cash Flow Breakdown blocks
  const [openBlocks, setOpenBlocks] = useState<Set<string>>(new Set());
  const toggleBlock = useCallback((key: string) => {
    if (isBreakdownOpenRef.current && !columnAnchor) {
      lockColumnAnchor();
    }
    setOpenBlocks(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, [columnAnchor, lockColumnAnchor]);

  // Expanded preview state for Projects sheet
  const [openProjects, setOpenProjects] = useState<Set<string>>(new Set());
  const toggleProjectPreview = useCallback((projectId: string) => {
    setOpenProjects(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId); else next.add(projectId);
      return next;
    });
  }, []);

  const projectsToPaySummary = useMemo(() => {
    void ratesVersion;
    return projects
      .filter(p => !p.archived && !p.name.toLowerCase().includes('wishlist'))
      .map(project => ({
        project,
        summary: getProjectUnpaidSummary(project.id, projectItems, baseCurrency),
      }))
      .filter(({ summary }) => summary.unpaidEntries.length > 0);
  }, [projects, projectItems, baseCurrency, ratesVersion]);

  const handleMonthsChange = useCallback((months: number) => {
    setProjectionMonths(months);
    triggerBloom({ strength: 0.45 });
  }, [setProjectionMonths, triggerBloom]);

  const handleDateChange = useCallback((dateStr: string) => {
    setProjectionDate(dateStr || null);
    triggerBloom({ strength: 0.45 });
  }, [setProjectionDate, triggerBloom]);

  const handleAddProject = useCallback(() => {
    const trimmed = projectName.trim();
    if (!trimmed) {
      toast.error('Please enter a project name');
      return;
    }
    const startDate = projectStartDate || undefined;
    const endDate = projectEndDate || undefined;
    if (startDate && endDate && endDate < startDate) {
      toast.error('End date must be on or after start date');
      return;
    }
    addProject({ name: trimmed, startDate, endDate });
    toast.success('Project created');
    setProjectDialogOpen(false);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
  }, [projectName, projectStartDate, projectEndDate, addProject]);

  const openAddTx = useCallback(() => {
    setEditingTx(null);
    setTxDialogMode('add');
    setTxDialogOpen(true);
  }, []);

  const openPlanTx = useCallback(() => {
    setEditingTx(null);
    setTxDialogMode('plan');
    setTxDialogOpen(true);
  }, []);

  const openEditTx = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setTxDialogMode('add');
    setTxDialogOpen(true);
  }, []);

  // Contiguous yellow-to-soft-green impulse flowing from Needs Review into Recent Transactions and rebounding back up
  const reviewColumnRef = useRef<HTMLDivElement>(null);
  const recentTxSectionRef = useRef<HTMLElement>(null);
  const [reviewImpulse, setReviewImpulse] = useState<{ id: number } | null>(null);
  const triggerReviewImpulse = useCallback(() => {
    setReviewImpulse((prev) => ({ id: (prev?.id ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!reviewImpulse) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setReviewImpulse(null);
      return;
    }

    const columnEl = reviewColumnRef.current;
    const cardEl = recentTxSectionRef.current;
    if (!columnEl || !cardEl) {
      setReviewImpulse(null);
      return;
    }

    const BRIDGE_H = 26;
    const FEATHER_PX = 64;
    const DURATION_MS = 960;
    const TURN_T = 0.46;
    const hasBridge = columnEl.querySelector('[data-review-bridge="true"]') !== null;
    const bridgeH = hasBridge ? BRIDGE_H : 0;
    const cardH = cardEl.offsetHeight || 360;
    const totalDist = bridgeH + cardH + FEATHER_PX;

    let rafId = 0;
    const startTime = performance.now();

    const applyWave = (frontY: number) => {
      const bridgeY = Math.min(frontY, BRIDGE_H + FEATHER_PX) - (BRIDGE_H + FEATHER_PX);
      const cardFade = frontY - bridgeH;
      const cardSolid = cardFade - FEATHER_PX;
      columnEl.style.setProperty('--review-bridge-y', `${bridgeY.toFixed(2)}px`);
      columnEl.style.setProperty('--review-card-solid', `${cardSolid.toFixed(2)}px`);
      columnEl.style.setProperty('--review-card-fade', `${cardFade.toFixed(2)}px`);
    };

    applyWave(0);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / DURATION_MS);
      let frontY: number;
      if (t <= TURN_T) {
        const u = t / TURN_T;
        const eased = 1 - Math.pow(1 - u, 3);
        frontY = eased * totalDist;
      } else {
        const u = (t - TURN_T) / (1 - TURN_T);
        const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        frontY = (1 - eased) * totalDist;
      }

      applyWave(frontY);

      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setReviewImpulse((current) => (current?.id === reviewImpulse.id ? null : current));
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      columnEl.style.removeProperty('--review-bridge-y');
      columnEl.style.removeProperty('--review-card-solid');
      columnEl.style.removeProperty('--review-card-fade');
    };
  }, [reviewImpulse]);

  const confirmTx = useCallback((id: string, positive = true) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const wasUnpaid = !tx.paid;
      const todayStr = getTodayIsoDate();
      const remaining = transactions.filter(
        t => t.id !== id && isTransactionNeedingReview(t, todayStr, reviewRules),
      ).length;
      updateTransaction({ ...tx, paid: true, needsReview: false });
      if (positive) triggerReviewImpulse();
      toast.success(wasUnpaid ? 'Transaction marked as paid & confirmed' : 'Transaction confirmed');
      if (remaining === 0) {
        triggerBloom({ paletteOverride: 'forest', strength: 0.95 });
      } else {
        triggerImpulse(0.85);
      }
    }
  }, [transactions, reviewRules, updateTransaction, triggerReviewImpulse, triggerBloom, triggerImpulse]);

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
    mergeTransactionWithProjectItem(tx.id, match.item.id, { useItemName: true, useItemAmount });
    triggerReviewImpulse();
    const path = match.parentEstimate
      ? `${match.project.name} > ${match.parentEstimate.description} > ${match.item.description}`
      : `${match.project.name} > ${match.item.description}`;
    toast.success(`Merged with "${path}" & verified`);
  }, [mergeTransactionWithProjectItem, triggerReviewImpulse]);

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

  const handleConfirmWithAmount = useCallback((tx: Transaction, amount: number, description?: string, currency?: Currency, positive = true) => {
    const nextDescription = description?.trim() || tx.description;
    const nextCurrency = currency || tx.currency;
    const amountChanged = Math.abs(amount - tx.amount) > 0.001;
    const currencyChanged = nextCurrency !== tx.currency;
    const descriptionChanged = nextDescription !== tx.description;
    updateTransaction({ ...tx, description: nextDescription, amount, currency: nextCurrency, paid: true, needsReview: false });
    if (positive) triggerReviewImpulse();
    if (amountChanged || currencyChanged) {
      toast.success(`Saved ${formatCurrency(amount, nextCurrency)} & confirmed`);
    } else if (descriptionChanged) {
      toast.success(`Saved "${nextDescription}" & confirmed`);
    } else {
      toast.success('Transaction confirmed');
    }
  }, [updateTransaction, triggerReviewImpulse]);

  const handleDidNotPay = useCallback((tx: Transaction) => {
    deleteTransaction(tx.id);
    toast.success(tx.recurringId ? `Skipped "${tx.description}"` : `Removed "${tx.description}"`);
  }, [deleteTransaction]);

  const handleDeferTransaction = useCallback((tx: Transaction, nextDate: string) => {
    const todayStr = getTodayIsoDate();
    const stillOverdue = nextDate <= todayStr;
    updateTransaction({ ...tx, date: nextDate, paid: false, needsReview: stillOverdue });
    toast.success(`Deferred "${tx.description}" to ${formatDisplayDate(nextDate)}`);
  }, [updateTransaction]);

  const handleTransactionAccountSelect = useCallback((tx: Transaction, accountId: string | undefined, autoConfirm = false) => {
    updateTransaction({
      ...tx,
      accountId,
      ...(autoConfirm ? { paid: true, needsReview: false } : {}),
    });
    if (autoConfirm) {
      if (accountId) triggerReviewImpulse();
      toast.success('Account set & confirmed');
    }
  }, [updateTransaction, triggerReviewImpulse]);

  const handleApplyProjectSuggestion = useCallback((
    tx: Transaction,
    projectId: string,
    estimateBudgetId?: string,
    autoConfirm = false,
  ) => {
    updateTransaction({
      ...tx,
      projectId,
      estimateBudgetId,
      ...(autoConfirm ? { paid: true, needsReview: false } : {}),
    });
    if (autoConfirm) triggerReviewImpulse();
    const proj = projects.find(p => p.id === projectId);
    const est = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId) : undefined;
    if (proj && est) {
      toast.success(`Assigned to "${proj.name} › ${est.description}"`);
    } else if (proj) {
      toast.success(`Assigned to "${proj.name}"`);
    }
  }, [updateTransaction, projects, projectItems, triggerReviewImpulse]);

  const handleTransactionLinkToProject = useCallback((
    tx: Transaction,
    projectId: string,
    projectName: string,
    estimateBudgetId?: string,
  ) => {
    if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
      addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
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
      const nextPaid = !tx.paid;
      const todayStr = getTodayIsoDate();
      const nextNeedsReview = nextPaid ? false : tx.date <= todayStr ? true : tx.needsReview;
      updateTransaction({ ...tx, paid: nextPaid, needsReview: nextNeedsReview });
      toast.success(nextPaid ? 'Transaction confirmed' : 'Transaction moved to Needs Review');
      if (nextPaid) triggerImpulse(0.55);
    }
  }, [transactions, updateTransaction, triggerImpulse]);

  const toggleProjectItemPaid = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      const settling = !item.paid;
      updateProjectItem({ ...item, paid: settling });
      toast.success(`Item marked as ${item.paid ? 'unpaid' : 'paid'}`);
      if (settling) triggerImpulse(0.55);
    }
  }, [projectItems, updateProjectItem, triggerImpulse]);

  // Derived data
  const today = getTodayIsoDate();
  const unverifiedTransactions = sortTransactionsDesc(
    transactions.filter(t => isTransactionNeedingReview(t, today, reviewRules)),
  );
  const isBalanceReconciliation = (t: Transaction) =>
    (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment';
  const recentTxLimit = Math.max(3, 5 - unverifiedTransactions.length);
  const moveAccountsToRightCol = unverifiedTransactions.length >= 5;
  const recentTransactions = sortTransactionsDesc(
    transactions.filter(
      t =>
        t.type !== 'transfer' &&
        !isBalanceReconciliation(t) &&
        t.paid &&
        !t.needsReview &&
        t.date <= today,
    ),
  ).slice(0, recentTxLimit);

  const confirmReadyUnverified = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const todayStr = getTodayIsoDate();
    const remaining = transactions.filter(
      t => !idSet.has(t.id) && isTransactionNeedingReview(t, todayStr, reviewRules),
    ).length;
    updateTransactionsBatch(ids, { paid: true, needsReview: false });
    triggerReviewImpulse();
    toast.success(`Confirmed ${ids.length} ready transaction${ids.length === 1 ? '' : 's'}`);
    if (remaining === 0) {
      triggerBloom({ paletteOverride: 'forest', strength: 1.0 });
    } else {
      triggerImpulse(0.75);
    }
  }, [transactions, reviewRules, updateTransactionsBatch, triggerReviewImpulse, triggerBloom, triggerImpulse]);

  const ignoredProjectIds = new Set(projects.filter(p => p.ignored).map(p => p.id));
  const ignoredEstimateIds = new Set(
    projectItems.filter(i => i.isEstimate && (i.ignored || ignoredProjectIds.has(i.projectId))).map(i => i.id),
  );
  const isTxHidden = (t: { ignored?: boolean; projectId?: string; estimateBudgetId?: string }) =>
    Boolean(t.ignored || (t.projectId && ignoredProjectIds.has(t.projectId)) || (t.estimateBudgetId && ignoredEstimateIds.has(t.estimateBudgetId)));
  const isPiHidden = (i: ProjectItem) =>
    Boolean(i.ignored || ignoredProjectIds.has(i.projectId) || (i.parentEstimateId && ignoredEstimateIds.has(i.parentEstimateId)));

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

  const lastReconciliationDate = useMemo(
    () =>
      transactions
        .filter(t => (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment')
        .sort((a, b) => b.date.localeCompare(a.date))[0]?.date || null,
    [transactions],
  );

  const unaccountedPaidTxCount = useMemo(
    () =>
      transactions.filter(t => {
        if (!t.paid || t.ignored || t.reconciled) return false;
        if (lastReconciliationDate && t.date && t.date < lastReconciliationDate) return false;
        return !t.accountId || !accountById.has(t.accountId);
      }).length,
    [transactions, lastReconciliationDate, accountById],
  );

  const reconcileStepThreshold =
    accounts.length === 0
      ? null
      : unaccountedPaidTxCount > 100
        ? 100
        : unaccountedPaidTxCount > 50
          ? 50
          : unaccountedPaidTxCount > 20
            ? 20
            : null;

  const accountsSection = (
    <section aria-label="Accounts" className="rounded-3xl bg-card px-6 pt-6 pb-3.5 sm:px-7 sm:pt-7 sm:pb-4.5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Accounts</h2>
          {reconcileStepThreshold !== null && (
            <p className="text-xs font-medium text-orange-700 leading-snug tabular-nums">
              Reconciliation suggested
              <br />
              (more than {reconcileStepThreshold} transactions were untracked)
            </p>
          )}
        </div>
        {accounts.length === 0 ? (
          <Button size="sm" onClick={() => setSetupDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Set up
          </Button>
        ) : (
          <Button
            size="sm"
            variant={reconcileStepThreshold !== null ? 'default' : 'secondary'}
            onClick={() => setReconcileDialogOpen(true)}
            className={
              reconcileStepThreshold !== null
                ? 'border-0 bg-orange-700 hover:bg-orange-800 text-white shadow-none'
                : 'bg-white/90 hover:bg-white'
            }
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reconcile
          </Button>
        )}
      </div>

      {visibleAccounts.length === 0 ? (
        <p className="text-sm text-muted-foreground pb-2.5">No visible accounts yet.</p>
      ) : (
        <div className="grid auto-rows-fr divide-y divide-border/45">
          {visibleAccounts.map(account => (
            <div key={account.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[14.5px] font-medium text-foreground truncate">{account.name}</span>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <p className="text-[14.5px] font-semibold text-foreground">
                  {formatCurrency(account.balance, account.currency)}
                </p>
                {account.currency !== baseCurrency && (
                  <p className="text-xs text-muted-foreground">
                    ≈ {formatCurrency(convertCurrency(account.balance, account.currency, baseCurrency), baseCurrency)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="flex-1 flex flex-col gap-6">
      <h1 className="sr-only">Financial Overview</h1>

      {/* Main 6/6 Split: Left Current Cash, Needs Review, Activity, Accounts · Right Sculpted Forecast Pipeline & Active Projects */}
      <div
        ref={gridRef}
        className={cn(
          'flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6',
          columnAnchor ? 'items-start' : 'items-center',
        )}
      >
        {/* Left Column: Current Cash (when separated), Needs Review bridged into Recent Activity & Active Accounts */}
        <div
          ref={leftColRef}
          className={cn('lg:col-span-6 flex flex-col gap-6', columnAnchor && 'lg:mt-[var(--col-anchor-top)]')}
          style={columnAnchor ? ({ '--col-anchor-top': `${columnAnchor.left}px` } as CSSProperties) : undefined}
        >
          {dashboardSeparateCurrentCash && (
            <CurrentCashCard
              currentCash={projection.currentCash}
              totalInvestments={projection.totalInvestments}
              baseCurrency={baseCurrency}
              accountsContent={accountsSection}
              defaultAccountsOpen={!hasUnverifiedTransactions}
            />
          )}
          <div ref={reviewColumnRef} className="flex flex-col">
            <NeedsReviewBanner
              transactions={unverifiedTransactions}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              recurringById={recurringById}
              existingCategories={existingCategories}
              hasMergeCandidates={hasMergeCandidates}
              reviewLayout={reviewLayout}
              reviewRules={reviewRules}
              futureMatchByTxId={futureMatchByTxId}
              recurringMatchByTxId={recurringMatchByTxId}
              projectItemMatchByTxId={projectItemMatchByTxId}
              projectSuggestionByTxId={projectSuggestionByTxId}
              onConfirm={confirmTx}
              onConfirmReady={confirmReadyUnverified}
              onConfirmWithAmount={handleConfirmWithAmount}
              onAccountSelect={handleTransactionAccountSelect}
              onCategorySelect={handleTransactionCategorySelect}
              onLinkToProject={handleTransactionLinkToProject}
              onAssignProject={handleApplyProjectSuggestion}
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
              onDismissProjectSuggestion={dismissProjectSuggestion}
              onDidNotPay={handleDidNotPay}
              onDefer={handleDeferTransaction}
              onEdit={openEditTx}
              onDelete={(tx) => {
                setTxToDelete(tx);
                setDeleteTxDialogOpen(true);
              }}
            />
            {unverifiedTransactions.length > 0 && (
              <div data-review-bridge="true">
                <ConcaveBridge
                  topColor={REVIEW_SURFACE_AMBER}
                  bottomColor="var(--card)"
                  impulseKey={reviewImpulse?.id}
                  impulseColor={REVIEW_SURFACE_AMBER}
                  impulseDirection="down"
                  impulseMode="wave"
                />
              </div>
            )}
            {/* Recent Transactions — Editorial Row Sheet */}
            <section
              ref={recentTxSectionRef}
              aria-label="Recent transactions"
              className="group/recent-tx relative overflow-hidden rounded-3xl bg-card p-6 sm:p-7"
            >
              {reviewImpulse && (
                <div
                  key={reviewImpulse.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 rounded-3xl"
                  style={{
                    background: `linear-gradient(to bottom, ${REVIEW_SURFACE_AMBER} 0%, ${REVIEW_SURFACE_AMBER} 30%, ${REVIEW_IMPULSE_END_TINT} 100%)`,
                    maskImage:
                      'linear-gradient(to bottom, #000 var(--review-card-solid, -64px), transparent var(--review-card-fade, 0px))',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, #000 var(--review-card-solid, -64px), transparent var(--review-card-fade, 0px))',
                  }}
                />
              )}
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Recent Transactions</h2>
                  <div className="flex items-center gap-2">
                    <RecentTransactionsSettings
                      config={recentTxView}
                      onChange={handleRecentTxViewChange}
                      className="opacity-0 pointer-events-none group-hover/recent-tx:opacity-100 group-hover/recent-tx:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto data-[state=open]:opacity-100 data-[state=open]:pointer-events-auto"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      className="bg-white/90 hover:bg-white shrink-0"
                      onClick={openPlanTx}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" /> Plan
                    </Button>
                    <Button size="sm" onClick={openAddTx}>
                      <Plus className="h-3.5 w-3.5" /> Add
                    </Button>
                  </div>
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
                      const txProject = tx.projectId ? projectById.get(tx.projectId) : undefined;
                      const txAccount = tx.accountId ? accountById.get(tx.accountId) : undefined;
                      const trimmedOrig = tx.originalDescription?.trim();
                      const oldName =
                        trimmedOrig && trimmedOrig.toLowerCase() !== tx.description.trim().toLowerCase()
                          ? trimmedOrig
                          : undefined;
                      const typeLabel =
                        eff === 'revenue'
                          ? 'Revenue'
                          : eff === 'investment'
                            ? 'Investment'
                            : 'Expense';

                      const subtitleItems: ReactNode[] = [];
                      if (recentTxView.showSubtitle) {
                        if (recentTxView.showDate) {
                          subtitleItems.push(
                            <span key="date" className="tabular-nums shrink-0">
                              {formatDisplayDate(tx.date)}
                            </span>,
                          );
                        }
                        if (recentTxView.showType) {
                          subtitleItems.push(
                            <span key="type" className="shrink-0">
                              {typeLabel}
                            </span>,
                          );
                        }
                        if (recentTxView.showRecurring && tx.recurringId) {
                          subtitleItems.push(
                            <span
                              key="recurring"
                              className="inline-flex items-center shrink-0"
                              title={`Recurring: ${recurringById.get(tx.recurringId)?.description ?? 'Linked rule'}`}
                            >
                              <Repeat className="h-3 w-3" aria-label="Recurring transaction" />
                            </span>,
                          );
                        }
                        if (recentTxView.showProject && txProject) {
                          subtitleItems.push(
                            <ProjectCell
                              key="project"
                              projectId={tx.projectId}
                              estimateBudgetId={tx.estimateBudgetId}
                              projects={projects}
                              projectItems={projectItems}
                              onSelect={(projId, estId) => handleTransactionProjectSelect(tx, projId, estId)}
                              onCreateProject={(name) => addProject({ name })}
                              disabled={tx.ignored}
                              triggerVariant="inline"
                            />,
                          );
                        }
                        if (recentTxView.showAccount && txAccount) {
                          subtitleItems.push(
                            <span key="account" className="truncate max-w-[110px] shrink-0">
                              {txAccount.name}
                            </span>,
                          );
                        }
                        if (recentTxView.showOldName && oldName) {
                          subtitleItems.push(
                            <span
                              key="oldName"
                              className="line-through decoration-muted-foreground/60 truncate max-w-[140px]"
                              title={`Original name: ${oldName}`}
                            >
                              {oldName}
                            </span>,
                          );
                        }
                      }

                      return (
                        <div
                          key={tx.id}
                          className={cn(
                            'group py-2.5 px-2 -mx-2 rounded-xl hover:bg-white/85 transition-colors flex items-center justify-between gap-3',
                            getExpenseRowStatusClasses({
                              paid: tx.paid,
                              date: tx.date,
                              ignored: tx.ignored,
                              justSettled: settledIds.has(tx.id),
                            }),
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="flex items-center justify-center shrink-0 overflow-hidden transition-[width,opacity,margin] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] w-[22px] opacity-100 sm:w-0 sm:opacity-0 sm:-mr-3 sm:group-hover:w-[22px] sm:group-hover:opacity-100 sm:group-hover:mr-0 sm:group-focus-within:w-[22px] sm:group-focus-within:opacity-100 sm:group-focus-within:mr-0">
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
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <ExpenseDescription
                                  description={tx.description}
                                  paid={tx.paid}
                                  ignored={tx.ignored}
                                  className="text-[15px] font-medium leading-snug"
                                />
                              </div>
                              {subtitleItems.length > 0 && (
                                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                                  {subtitleItems.map((item, idx) => (
                                    <Fragment key={idx}>
                                      {idx > 0 && <span aria-hidden="true" className="shrink-0">·</span>}
                                      {item}
                                    </Fragment>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className={cn(!tx.category && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                              <CategoryCell
                                category={tx.category}
                                projectId={tx.projectId}
                                estimateBudgetId={tx.estimateBudgetId}
                                description={tx.description}
                                onSelect={(cat) => handleTransactionCategorySelect(tx, cat)}
                                onLinkToProject={(projId, catName, estId) => handleTransactionLinkToProject(tx, projId, catName, estId)}
                                existingCategories={existingCategories}
                                suppressToast
                              />
                            </div>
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
              </div>
            </section>
          </div>

          {!dashboardSeparateCurrentCash && !moveAccountsToRightCol && accountsSection}
        </div>

        {/* Right Column: Sculpted Forecast Pipeline (Current Cash, Projected Cash, Cash Flow Breakdown) & Active Projects */}
        <div
          ref={rightColRef}
          className={cn('lg:col-span-6 flex flex-col gap-6', columnAnchor && 'lg:mt-[var(--col-anchor-top)]')}
          style={columnAnchor ? ({ '--col-anchor-top': `${columnAnchor.right}px` } as CSSProperties) : undefined}
        >
          <DashboardForecastPipeline
            layout={dashboardForecastLayout}
            separateCurrentCash={dashboardSeparateCurrentCash}
            baseCurrency={baseCurrency}
            projection={projection}
            referenceProjection={projection12m}
            totalIncoming={totalIncoming}
            totalOutgoing={totalOutgoing}
            selectedDate={selectedDate}
            selectedMonths={selectedMonths}
            onMonthsChange={handleMonthsChange}
            onDateChange={handleDateChange}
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
            onPlanTransaction={openPlanTx}
            onAddSpendingEstimate={onAddSpendingEstimate}
            onBreakdownOpenChange={handleBreakdownOpenChange}
            onBreakdownOpenSettled={handleBreakdownOpenSettled}
            onBreakdownCloseSettled={handleBreakdownCloseSettled}
            defaultBreakdownOpen={!hasUnverifiedTransactions}
          />

          {/* Projects Sheet — planned items to pay only */}
          <section aria-label="Projects" className="rounded-3xl bg-card p-6 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Projects</h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="bg-white/90 hover:bg-white"
                  onClick={() => setQuickCalcOpen(true)}
                  title="Open ephemeral quick calculation & comparison scratchpad"
                >
                  <Calculator className="h-3.5 w-3.5" />
                  <span>Quick Calc</span>
                  {quickCalcHasContent && (
                    <span
                      className="ml-0.5 h-1.5 w-1.5 rounded-full bg-sky-700"
                      aria-label="Active scratchpad in memory"
                    />
                  )}
                </Button>
                <Button size="sm" onClick={() => setProjectDialogOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
            </div>

            {projectsToPaySummary.length === 0 ? (
              <div className="py-5 flex flex-col items-center text-center gap-3">
                <EmptyProjectsArt className="w-24 h-auto" />
                <p className="text-sm text-muted-foreground">No planned items to pay.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/45">
                {projectsToPaySummary.map(({ project, summary }) => {
                  const { unpaidEntries, netUnpaidInBase } = summary;
                  const unpaidCount = unpaidEntries.length;
                  const isOpen = openProjects.has(project.id);
                  const netToneClass =
                    netUnpaidInBase > 0.005
                      ? 'text-emerald-700'
                      : netUnpaidInBase < -0.005
                        ? 'text-foreground'
                        : 'text-muted-foreground';
                  const netPrefix =
                    netUnpaidInBase > 0.005 ? '+' : netUnpaidInBase < -0.005 ? '−' : '';

                  return (
                    <div key={project.id} className={cn('py-1', project.ignored && 'opacity-50')}>
                      <div
                        onClick={() => toggleProjectPreview(project.id)}
                        className="w-[calc(100%+1rem)] -mx-2 rounded-xl px-2 py-2.5 flex items-center justify-between gap-3 hover:bg-white/85 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${project.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleProjectPreview(project.id);
                            }}
                            className="w-[18px] p-0 flex items-center justify-center shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                          >
                            <ChevronDown
                              className={cn(
                                'h-4 w-4 text-muted-foreground transition-transform duration-150 shrink-0',
                                isOpen && 'rotate-180 text-foreground',
                              )}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenProject?.(project.id);
                            }}
                            title={`Open ${project.name}`}
                            className="group/title p-0 inline-flex items-center gap-1.5 min-w-0 text-[15px] font-semibold text-foreground text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                          >
                            {project.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                            <span className="truncate underline decoration-current/0 underline-offset-4 transition-[text-decoration-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/title:decoration-current/70 group-focus-visible/title:decoration-current/70">
                              {project.name}
                            </span>
                          </button>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          {!isOpen && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {unpaidCount} {unpaidCount === 1 ? 'item' : 'items'} to pay
                            </span>
                          )}
                          {!(isOpen && unpaidCount === 1) && (
                            <span className={cn('text-[14.5px] font-semibold tabular-nums', netToneClass)}>
                              {netPrefix}{formatCurrency(Math.abs(netUnpaidInBase), baseCurrency)}
                            </span>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="pt-0.5 pb-2 divide-y divide-border/45">
                          {unpaidEntries.map(entry => {
                            const { item, amount, parentEstimateName } = entry;
                            const itemColor =
                              item.type === 'revenue'
                                ? 'text-emerald-700'
                                : item.type === 'investment'
                                  ? 'text-amber-800'
                                  : 'text-foreground';
                            const itemPrefix = item.type === 'revenue' ? '+' : '−';
                            const hasSubtitle = Boolean(item.date || parentEstimateName);
                            const isOverdue = isExpenseOverdue(item.paid, item.date, item.ignored);

                            return (
                              <div
                                key={item.id}
                                className={cn(
                                  'py-2.5 px-2 -mx-2 rounded-xl hover:bg-white/85 transition-colors flex items-center justify-between gap-3',
                                  getExpenseRowStatusClasses({
                                    paid: item.paid,
                                    date: item.date,
                                    ignored: item.ignored,
                                    justSettled: settledIds.has(item.id),
                                    skipLeftAccent: true,
                                  }),
                                )}
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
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
                                    <ExpenseDescription
                                      description={item.description}
                                      originalDescription={item.originalDescription}
                                      paid={item.paid}
                                      ignored={item.ignored}
                                      className="text-[15px] font-medium leading-snug"
                                    />
                                    {hasSubtitle && (
                                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                                        {item.date && (
                                          <span className="tabular-nums shrink-0">
                                            Planned for{' '}
                                            <span className={cn(isOverdue && 'text-rose-800 font-medium')}>
                                              {formatDisplayDate(item.date)}
                                            </span>
                                          </span>
                                        )}
                                        {item.date && parentEstimateName && (
                                          <span aria-hidden="true" className="shrink-0">·</span>
                                        )}
                                        {parentEstimateName && (
                                          <span className="truncate max-w-[180px]">
                                            {parentEstimateName}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span className="text-[14.5px] whitespace-nowrap tabular-nums shrink-0">
                                  <span className={getExpenseAmountClasses({ paid: item.paid, ignored: item.ignored, colorClass: itemColor })}>
                                    {itemPrefix}{formatCurrency(amount, item.currency)}
                                  </span>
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

          {!dashboardSeparateCurrentCash && moveAccountsToRightCol && accountsSection}
        </div>
      </div>

      {/* Bottom-right Dashboard Customize Settings */}
      <div className="fixed bottom-20 right-4 lg:bottom-5 lg:right-6 z-30">
        <DashboardSettings
          separateCurrentCash={dashboardSeparateCurrentCash}
          onSeparateCurrentCashChange={setDashboardSeparateCurrentCash}
          forecastLayout={dashboardForecastLayout}
          onForecastLayoutChange={setDashboardForecastLayout}
          reviewLayout={reviewLayout}
          onReviewLayoutChange={setReviewLayout}
        />
      </div>

      {/* Add Project Dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={(open) => {
        setProjectDialogOpen(open);
        if (!open) {
          setProjectName('');
          setProjectStartDate('');
          setProjectEndDate('');
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Project</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-project-name">Project Name</Label>
              <Input
                id="dashboard-project-name"
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
                placeholder="e.g. Home Renovation"
                onKeyDown={e => { if (e.key === 'Enter') handleAddProject(); }}
              />
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="dashboard-project-start">Start Date (optional)</Label>
                  <DatePicker
                    id="dashboard-project-start" clearable rangeStart={projectStartDate} rangeEnd={projectEndDate} defaultMonth={projectEndDate}
                    value={projectStartDate}
                    onChange={v => setProjectStartDate(v)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dashboard-project-end">End Date (optional)</Label>
                  <DatePicker
                    id="dashboard-project-end" clearable rangeStart={projectStartDate} rangeEnd={projectEndDate} defaultMonth={projectStartDate}
                    value={projectEndDate}
                    minDate={projectStartDate || undefined}
                    onChange={v => setProjectEndDate(v)}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Optional date range (e.g. for a trip). Unverified transactions during these dates will suggest this project.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProjectDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleAddProject}>Add Project</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transaction Dialog (Add, Plan & Edit) */}
      <TransactionFormDialog
        open={txDialogOpen}
        onOpenChange={(open) => {
          setTxDialogOpen(open);
          if (!open) setEditingTx(null);
        }}
        editingTx={editingTx}
        mode={txDialogMode === 'plan' ? 'plan' : 'default'}
        defaultPaid={txDialogMode === 'add'}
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
      <ReconcileBalancesDialog
        open={reconcileDialogOpen}
        onOpenChange={setReconcileDialogOpen}
      />
      <AccountsSetupDialog open={setupDialogOpen} onOpenChange={setSetupDialogOpen} />
      {/* Quick Calc Ephemeral Overlay */}
      <QuickCalcOverlay
        open={quickCalcOpen}
        onOpenChange={setQuickCalcOpen}
        baseCurrency={baseCurrency}
        state={quickCalcState}
        onStateChange={setQuickCalcState}
      />
    </div>
  );
}
