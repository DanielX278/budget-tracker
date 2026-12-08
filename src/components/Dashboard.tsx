import { useState, useCallback, useMemo } from 'react';
import {
  Wallet, TrendingUp,
  FolderOpen, Plus, Receipt, ChevronDown, Info,
  Mail, Smartphone, Check, CheckCheck, Pencil, Trash2, Repeat, GitMerge, EyeOff, CalendarClock
} from 'lucide-react';
import { useProjection } from '@/hooks/useProjection';
import { useData } from '@/contexts/DataContext';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations, getProjectEmergencyAmount, getProjectUnpaidSummary } from '@/lib/estimate-utils';
import {
  countUnfulfilledRecurringOccurrences,
  getEstimateDailyRate,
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
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  useRecentlySettled,
} from '@/lib/expense-status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  evaluateMathExpression,
  cn,
  sortTransactionsDesc,
  sortTransactionsAsc,
  sortProjectItemsAsc,
  formatDisplayDate,
} from '@/lib/utils';
import { MathInput } from '@/components/ui/MathInput';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TransactionFormDialog } from '@/components/transactions/TransactionFormDialog';
import { LinkRecurringDialog } from '@/components/transactions/LinkRecurringDialog';
import { MergeFutureDialog } from '@/components/transactions/MergeFutureDialog';
import { MergeCurrencyConflictDialog } from '@/components/transactions/MergeCurrencyConflictDialog';
import { FutureMatchBanner, RecurringMatchBanner } from '@/components/transactions/FutureMatchBanner';
import { ProjectItemMatchBanner } from '@/components/transactions/ProjectItemMatchBanner';
import { ProjectSuggestionBanner } from '@/components/transactions/ProjectSuggestionBanner';
import {
  findBestProjectItemMatch,
  findBestProjectSuggestion,
  type ProjectItemMatch,
  type ProjectSuggestion,
} from '@/lib/project-matcher';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';

const MONTHS_OPTIONS = [1, 3, 6, 12, 24];

export function Dashboard() {
  const { settledIds, triggerIfSettling } = useRecentlySettled();
  const {
    accounts, addAccount,
    categories, addCategory,
    projects, addProject, projectItems, updateProjectItem, mergeTransactionWithProjectItem,
    projectCategoriesEnabled,
    transactions, updateTransaction, updateTransactionsBatch, deleteTransaction,
    recurringTransactions,
    baseCurrency, ratesVersion,
    projectionMonths: selectedMonths, setProjectionMonths: handleMonthsChange,
    projectionDate: selectedDate, setProjectionDate,
  } = useData();
  const projection = useProjection();

  // Account dialog state
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [accountForm, setAccountForm] = useState({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });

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

  // Expanded preview state for Active Projects card
  const [openProjects, setOpenProjects] = useState<Set<string>>(new Set());
  const toggleProjectPreview = useCallback((projectId: string) => {
    setOpenProjects(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId); else next.add(projectId);
      return next;
    });
  }, []);

  const activeProjectsSummary = useMemo(() => {
    void ratesVersion;
    return projects
      .filter(p => !p.archived && !p.name.toLowerCase().includes('wishlist'))
      .map(project => ({
        project,
        summary: getProjectUnpaidSummary(project.id, projectItems, baseCurrency),
      }));
  }, [projects, projectItems, baseCurrency, ratesVersion]);

  const handleDateChange = useCallback((dateStr: string) => {
    setProjectionDate(dateStr || null);
  }, [setProjectionDate]);

  const handleAddAccount = useCallback(() => {
    const balance = evaluateMathExpression(accountForm.balance);
    if (!accountForm.name.trim() || isNaN(balance)) {
      toast.error('Please enter a valid amount (e.g. 100 or 50+50)');
      return;
    }
    addAccount({
      name: accountForm.name.trim(),
      currency: accountForm.currency,
      balance,
      excludeFromProjection: accountForm.excludeFromProjection,
    });
    toast.success('Account added');
    setAccountDialogOpen(false);
    setAccountForm({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
  }, [accountForm, addAccount, baseCurrency]);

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
      updateTransaction({ ...tx, paid: true, needsReview: false });
      toast.success(wasUnpaid ? 'Transaction marked as paid & confirmed' : 'Transaction confirmed');
    }
  }, [transactions, updateTransaction]);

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
    const path = match.parentEstimate
      ? `${match.project.name} > ${match.parentEstimate.description} > ${match.item.description}`
      : `${match.project.name} > ${match.item.description}`;
    toast.success(`Merged with "${path}" & verified`);
  }, [mergeTransactionWithProjectItem]);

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
    updateTransaction({
      ...tx,
      category: trimmed,
    });
    if (trimmed) {
      toast.success(`Category set to "${trimmed}"`);
    } else {
      toast.success('Category removed');
    }
  }, [updateTransaction]);

  const handleTransactionProjectSelect = useCallback((
    tx: Transaction,
    projectId: string | undefined,
    estimateBudgetId?: string | undefined,
  ) => {
    updateTransaction({
      ...tx,
      projectId,
      estimateBudgetId,
    });
  }, [updateTransaction]);

  const handleApplyProjectSuggestion = useCallback((
    tx: Transaction,
    projectId: string,
    estimateBudgetId?: string,
  ) => {
    updateTransaction({
      ...tx,
      projectId,
      estimateBudgetId,
    });
    const proj = projects.find(p => p.id === projectId);
    const est = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId) : undefined;
    if (proj && est) {
      toast.success(`Attached to "${proj.name} > ${est.description}"`);
    } else if (proj) {
      toast.success(`Attached to project "${proj.name}"`);
    }
  }, [updateTransaction, projects, projectItems]);

  const handleTransactionLinkToProject = useCallback((
    tx: Transaction,
    projectId: string,
    projectName: string,
    estimateBudgetId?: string
  ) => {
    if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
      addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
    }
    updateTransaction({
      ...tx,
      category: projectName,
      projectId,
      estimateBudgetId,
    });
    const estDesc = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
    const baseMsg = estDesc ? `Linked to "${projectName} > ${estDesc}"` : `Linked to project "${projectName}"`;
    toast.success(baseMsg);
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
      updateTransaction({ ...tx, paid: !tx.paid });
      toast.success(`Transaction marked as ${tx.paid ? 'unpaid' : 'paid'}`);
    }
  }, [transactions, updateTransaction]);

  const toggleProjectItemPaid = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      updateProjectItem({ ...item, paid: !item.paid });
      toast.success(`Item marked as ${item.paid ? 'unpaid' : 'paid'}`);
    }
  }, [projectItems, updateProjectItem]);

  // Derived data
  const today = new Date().toISOString().split('T')[0];
  const unverifiedTransactions = sortTransactionsDesc(transactions.filter(t => t.needsReview));
  const isBalanceReconciliation = (t: Transaction) =>
    (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment';
  const recentTransactions = sortTransactionsDesc(
    transactions.filter(
      t =>
        t.type !== 'transfer' &&
        !isBalanceReconciliation(t) &&
        (t.date < today || (t.date === today && t.paid) || (t.source === 'todoist' && t.date <= today))
    )
  ).slice(0, 5);

  const confirmAllUnverified = useCallback(() => {
    const ids = transactions.filter(t => t.needsReview).map(t => t.id);
    if (ids.length === 0) return;
    updateTransactionsBatch(ids, { paid: true, needsReview: false });
    toast.success(`Confirmed ${ids.length} transaction${ids.length === 1 ? '' : 's'}`);
  }, [transactions, updateTransactionsBatch]);
  const ignoredProjectIds = new Set(projects.filter(p => p.ignored).map(p => p.id));
  const ignoredEstimateIds = new Set(
    projectItems.filter(i => i.isEstimate && (i.ignored || ignoredProjectIds.has(i.projectId))).map(i => i.id)
  );
  const isTxHidden = (t: { ignored?: boolean; projectId?: string; estimateBudgetId?: string }) =>
    Boolean(t.ignored || (t.projectId && ignoredProjectIds.has(t.projectId)) || (t.estimateBudgetId && ignoredEstimateIds.has(t.estimateBudgetId)));
  const isPiHidden = (i: ProjectItem) =>
    Boolean(i.ignored || ignoredProjectIds.has(i.projectId) || (i.parentEstimateId && ignoredEstimateIds.has(i.parentEstimateId)));

  const allActiveUnpaidProjectItems = sortProjectItemsAsc(
    projectItems.filter(i => !i.paid && !i.isEstimate && !isPiHidden(i))
  );
  const unpaidItems = allActiveUnpaidProjectItems.slice(0, 5);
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
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'expense' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr)
  );
  const unpaidRevenuesList = sortTransactionsAsc(
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'revenue' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr)
  );
  const unpaidInvestmentsList = sortTransactionsAsc(
    transactions.filter(t => getEffectiveCashflowType(t, accountById) === 'investment' && !t.paid && !isTxHidden(t) && t.date <= futureDateStr)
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

  // Helper to compute unfulfilled occurrences for a recurring transaction given current projection params
  const computeOccurrences = (rt: RecurringTransaction): number => {
    return countUnfulfilledRecurringOccurrences(rt, transactions, selectedDate, selectedMonths);
  };

  // Helper to get unfulfilled occurrence dates for a recurring transaction given current projection params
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Financial Overview</h1>
          <p className="text-sm text-muted-foreground">Your complete financial picture at a glance</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Projection</span>
          <SegmentedControl
            ariaLabel="Projection months"
            value={selectedDate ? '' : String(selectedMonths)}
            onValueChange={(v) => handleMonthsChange(Number(v))}
            options={MONTHS_OPTIONS.map((m) => ({ value: String(m), label: `${m}mo` }))}
          />
          <span className="text-xs text-muted-foreground">or until</span>
          <Input
            type="date"
            aria-label="Projection target date"
            className="w-auto h-8 text-xs"
            value={selectedDate || ''}
            onChange={(e) => handleDateChange(e.target.value)}
          />
        </div>
      </div>

      {/* Main Projection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-blue-500/50 bg-blue-500/[0.035] dark:border-blue-400/40 dark:bg-blue-400/[0.06] ring-1 ring-blue-500/10">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Wallet className="h-4 w-4" />
              </span>
              <CardTitle className="text-base">Current Cash</CardTitle>
            </div>
            <CardDescription>Available right now across active accounts</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(projection.currentCash, baseCurrency)}
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn(
            projection.projectedCash >= 0
              ? 'border-emerald-500/50 bg-emerald-500/[0.035] dark:border-emerald-400/40 dark:bg-emerald-400/[0.06] ring-1 ring-emerald-500/10'
              : 'border-red-500/50 bg-red-500/[0.035] dark:border-red-400/40 dark:bg-red-400/[0.06] ring-1 ring-red-500/10',
          )}
        >
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex h-7 w-7 items-center justify-center rounded-md',
                  projection.projectedCash >= 0
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-500/10 text-red-600 dark:text-red-400',
                )}
              >
                <TrendingUp className="h-4 w-4" />
              </span>
              <CardTitle className="text-base">
                Projected Cash ({selectedDate ? formatDisplayDate(selectedDate) : `${selectedMonths} months`})
              </CardTitle>
            </div>
            <CardDescription>After all commitments and recurring items</CardDescription>
          </CardHeader>
          <CardContent>
            <p
              className={cn(
                'text-3xl font-semibold tracking-tight tabular-nums',
                projection.projectedCash >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400',
              )}
            >
              {formatCurrency(projection.projectedCash, baseCurrency)}
            </p>
            <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
              Net change:{' '}
              <span
                className={cn(
                  'font-medium',
                  projection.projectedCash - projection.currentCash >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400',
                )}
              >
                {projection.projectedCash - projection.currentCash >= 0 ? '+' : ''}
                {formatCurrency(projection.projectedCash - projection.currentCash, baseCurrency)}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Cash Flow Breakdown (left, stacked) + Recent & Unverified Transactions (right, stacked) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Cash Flow Breakdown */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Cash Flow Breakdown</CardTitle>
            <CardDescription>How your projected cash is calculated</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Starting Point & Incoming */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Starting Point &amp; Incoming</h3>
              <div className="rounded-lg border border-border/60 bg-muted/40 px-3 py-2.5 flex justify-between items-center">
                <span className="text-sm">Current Cash</span>
                <span className="font-semibold tabular-nums">{formatCurrency(projection.currentCash, baseCurrency)}</span>
              </div>

              {/* Unpaid Revenues — dropdown */}
              <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('unpaid-revenues')}
                >
                  <span className="text-sm text-emerald-800 dark:text-emerald-300">Unpaid Revenues</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">+{formatCurrency(projection.unpaidRevenues, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-emerald-600 dark:text-emerald-400 transition-transform ${openBlocks.has('unpaid-revenues') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('unpaid-revenues') && (
                  <div className="border-t border-emerald-200/70 dark:border-emerald-900/60 px-3 pb-3 pt-2 space-y-1">
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mb-1">{unpaidRevenuesList.length} item{unpaidRevenuesList.length !== 1 ? 's' : ''}</p>
                    {unpaidRevenuesList.length === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                    {unpaidRevenuesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center text-xs">
                        <span className="text-emerald-800 dark:text-emerald-300 truncate max-w-[60%]">{t.description}</span>
                        <span className="text-emerald-800 dark:text-emerald-300 font-medium tabular-nums">+{formatCurrency(t.amount, t.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Unpaid Project Revenues — dropdown */}
              <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('unpaid-project-revenues')}
                >
                  <span className="text-sm text-emerald-800 dark:text-emerald-300">Unpaid Project Revenues</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">+{formatCurrency(projection.unpaidProjectRevenues, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-emerald-600 dark:text-emerald-400 transition-transform ${openBlocks.has('unpaid-project-revenues') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('unpaid-project-revenues') && (
                  <div className="border-t border-emerald-200/70 dark:border-emerald-900/60 px-3 pb-3 pt-2 space-y-1">
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mb-1">{unpaidProjectRevenuesList.length} item{unpaidProjectRevenuesList.length !== 1 ? 's' : ''}</p>
                    {unpaidProjectRevenuesList.length === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                    {unpaidProjectRevenuesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center text-xs">
                          <span className="text-emerald-800 dark:text-emerald-300 truncate max-w-[60%]">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>{i.description}
                          </span>
                          <span className="text-emerald-800 dark:text-emerald-300 font-medium tabular-nums">+{formatCurrency(i.amount, i.currency)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recurring Revenues — dropdown */}
              <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('recurring-revenues')}
                >
                  <span className="text-sm text-emerald-800 dark:text-emerald-300">Recurring Revenues ({selectedDate ? 'target' : `${selectedMonths}mo`})</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">+{formatCurrency(projection.recurringRevenues, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-emerald-600 dark:text-emerald-400 transition-transform ${openBlocks.has('recurring-revenues') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('recurring-revenues') && (() => {
                  const active = recurringRevenuesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                  return (
                    <div className="border-t border-emerald-200/70 dark:border-emerald-900/60 px-3 pb-3 pt-2 space-y-1">
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mb-1">{active.length} recurring item{active.length !== 1 ? 's' : ''}</p>
                      {active.length === 0 && <p className="text-xs text-muted-foreground">No items in this window</p>}
                      {active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center text-xs">
                            <span className="text-emerald-800 dark:text-emerald-300 flex-1 mr-2 flex items-center gap-1 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help flex-shrink-0"
                              >
                                <Info
                                  className="h-3 w-3 text-emerald-500 hover:text-emerald-700 dark:text-emerald-500 dark:hover:text-emerald-300"
                                />
                              </span>
                            </span>
                            <span className="text-emerald-800 dark:text-emerald-300 font-medium whitespace-nowrap tabular-nums">+{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Revenue Estimates — dropdown (daily prorated) */}
              {estimateRevenuesList.length > 0 && (
                <div className="rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/50 overflow-hidden">
                  <button
                    type="button"
                    className="w-full p-3 flex justify-between items-center text-left"
                    onClick={() => toggleBlock('revenue-estimates')}
                  >
                    <span className="text-sm text-teal-800 dark:text-teal-200">
                      Revenue Estimates ({projection.projectionDays}d)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-teal-800 dark:text-teal-200">
                        +{formatCurrency(projection.recurringRevenueEstimates, baseCurrency)}
                      </span>
                      <ChevronDown className={`h-4 w-4 text-teal-600 dark:text-teal-400 transition-transform ${openBlocks.has('revenue-estimates') ? 'rotate-180' : ''}`} />
                    </div>
                  </button>
                  {openBlocks.has('revenue-estimates') && (
                    <div className="border-t border-teal-200/80 dark:border-teal-800/60 px-3 pb-3 pt-2 space-y-1">
                      <p className="text-xs text-teal-700 dark:text-teal-300 font-medium mb-1">
                        {estimateRevenuesList.length} estimate{estimateRevenuesList.length !== 1 ? 's' : ''} · daily reference × {projection.projectionDays} days
                      </p>
                      {estimateRevenuesList.map(est => {
                        const daily = getEstimateDailyRate(est.amount, est.frequency);
                        const effectiveDays = est.ignoreDuringProjectDays
                          ? projection.nonProjectProjectionDays
                          : projection.projectionDays;
                        const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                        return (
                          <div key={est.id} className="flex justify-between items-center text-xs">
                            <span className="text-teal-800 dark:text-teal-200 truncate max-w-[65%]">
                              {est.description}{' '}
                              <span className="text-teal-700/70 dark:text-teal-300/70">
                                ({formatCurrency(daily, est.currency)}/d
                                {est.ignoreDuringProjectDays && projection.projectionProjectDays > 0
                                  ? ` · ${effectiveDays}d, excl. ${projection.projectionProjectDays}d projects`
                                  : ''}
                                )
                              </span>
                            </span>
                            <span className="text-teal-800 dark:text-teal-200 font-medium whitespace-nowrap">
                              +{formatCurrency(totalInBase, baseCurrency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Outgoing & Result */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Outgoing &amp; Commitments</h3>

              {/* Unpaid Expenses — dropdown */}
              <div className="rounded-lg border border-red-200/70 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('unpaid-expenses')}
                >
                  <span className="text-sm text-red-800 dark:text-red-300">Unpaid Expenses</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-red-800 dark:text-red-300">-{formatCurrency(projection.unpaidExpenses, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-red-600 dark:text-red-400 transition-transform ${openBlocks.has('unpaid-expenses') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('unpaid-expenses') && (
                  <div className="border-t border-red-200/70 dark:border-red-900/60 px-3 pb-3 pt-2 space-y-1">
                    <p className="text-xs text-red-700 dark:text-red-400 font-medium mb-1">{unpaidExpensesList.length} item{unpaidExpensesList.length !== 1 ? 's' : ''}</p>
                    {unpaidExpensesList.length === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                    {unpaidExpensesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center text-xs">
                        <span className="text-red-800 dark:text-red-300 truncate max-w-[60%]">{t.description}</span>
                        <span className="text-red-800 dark:text-red-300 font-medium tabular-nums">-{formatCurrency(t.amount, t.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Unpaid Project Expenses — dropdown */}
              <div className="rounded-lg border border-red-200/70 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('unpaid-project-expenses')}
                >
                  <span className="text-sm text-red-800 dark:text-red-300">Unpaid Project Expenses</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-red-800 dark:text-red-300">-{formatCurrency(projection.unpaidProjectExpenses, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-red-600 dark:text-red-400 transition-transform ${openBlocks.has('unpaid-project-expenses') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('unpaid-project-expenses') && (
                  <div className="border-t border-red-200/70 dark:border-red-900/60 px-3 pb-3 pt-2 space-y-1">
                    {(() => {
                      const totalCount = unpaidProjectExpensesList.length + projectEmergencyExpensesList.length;
                      return (
                        <>
                          <p className="text-xs text-red-700 dark:text-red-400 font-medium mb-1">
                            {totalCount} item{totalCount !== 1 ? 's' : ''}
                          </p>
                          {totalCount === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                        </>
                      );
                    })()}
                    {unpaidProjectExpensesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center text-xs">
                          <span className="text-red-800 dark:text-red-300 truncate max-w-[60%]">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>{i.description}
                          </span>
                          <span className="text-red-800 dark:text-red-300 font-medium tabular-nums">-{formatCurrency(i.amount, i.currency)}</span>
                        </div>
                      );
                    })}
                    {projectEmergencyExpensesList.map(({ project: proj, amount }) => (
                      <div key={`emergency-${proj.id}`} className="flex justify-between items-center text-xs">
                        <span className="text-red-800 dark:text-red-300 truncate max-w-[60%]">
                          <span className="text-muted-foreground">{proj.name} · </span>Emergency (+{proj.emergencyPercent}%)
                        </span>
                        <span className="text-red-800 dark:text-red-300 font-medium tabular-nums">-{formatCurrency(amount, baseCurrency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recurring Expenses — dropdown */}
              <div className="rounded-lg border border-red-200/70 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/40 overflow-hidden">
                <button
                  type="button"
                  className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                  onClick={() => toggleBlock('recurring-expenses')}
                >
                  <span className="text-sm text-red-800 dark:text-red-300">Recurring Expenses ({selectedDate ? 'target' : `${selectedMonths}mo`})</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-red-800 dark:text-red-300">-{formatCurrency(projection.recurringExpenses, baseCurrency)}</span>
                    <ChevronDown className={`h-4 w-4 text-red-600 dark:text-red-400 transition-transform ${openBlocks.has('recurring-expenses') ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {openBlocks.has('recurring-expenses') && (() => {
                  const active = recurringExpensesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                  return (
                    <div className="border-t border-red-200/70 dark:border-red-900/60 px-3 pb-3 pt-2 space-y-1">
                      <p className="text-xs text-red-700 dark:text-red-400 font-medium mb-1">{active.length} recurring item{active.length !== 1 ? 's' : ''}</p>
                      {active.length === 0 && <p className="text-xs text-muted-foreground">No items in this window</p>}
                      {active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center text-xs">
                            <span className="text-red-800 dark:text-red-300 flex-1 mr-2 flex items-center gap-1 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help flex-shrink-0"
                              >
                                <Info
                                  className="h-3 w-3 text-red-500 hover:text-red-700 dark:text-red-500 dark:hover:text-red-300"
                                />
                              </span>
                            </span>
                            <span className="text-red-800 dark:text-red-300 font-medium whitespace-nowrap tabular-nums">-{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Spending Estimates — dropdown (daily prorated) */}
              {estimateExpensesList.length > 0 && (
                <div className="rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/50 overflow-hidden">
                  <button
                    type="button"
                    className="w-full p-3 flex justify-between items-center text-left"
                    onClick={() => toggleBlock('spending-estimates')}
                  >
                    <span className="text-sm text-sky-800 dark:text-sky-200">
                      Spending Estimates ({projection.projectionDays}d)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sky-800 dark:text-sky-200">
                        -{formatCurrency(projection.recurringEstimates, baseCurrency)}
                      </span>
                      <ChevronDown className={`h-4 w-4 text-sky-600 dark:text-sky-400 transition-transform ${openBlocks.has('spending-estimates') ? 'rotate-180' : ''}`} />
                    </div>
                  </button>
                  {openBlocks.has('spending-estimates') && (
                    <div className="border-t border-sky-200/80 dark:border-sky-800/60 px-3 pb-3 pt-2 space-y-1">
                      <p className="text-xs text-sky-700 dark:text-sky-300 font-medium mb-1">
                        {estimateExpensesList.length} estimate{estimateExpensesList.length !== 1 ? 's' : ''} · daily reference × {projection.projectionDays} days
                      </p>
                      {estimateExpensesList.map(est => {
                        const daily = getEstimateDailyRate(est.amount, est.frequency);
                        const effectiveDays = est.ignoreDuringProjectDays
                          ? projection.nonProjectProjectionDays
                          : projection.projectionDays;
                        const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                        return (
                          <div key={est.id} className="flex justify-between items-center text-xs">
                            <span className="text-sky-800 dark:text-sky-200 truncate max-w-[65%]">
                              {est.description}{' '}
                              <span className="text-sky-700/70 dark:text-sky-300/70">
                                ({formatCurrency(daily, est.currency)}/d
                                {est.ignoreDuringProjectDays && projection.projectionProjectDays > 0
                                  ? ` · ${effectiveDays}d, excl. ${projection.projectionProjectDays}d projects`
                                  : ''}
                                )
                              </span>
                            </span>
                            <span className="text-sky-800 dark:text-sky-200 font-medium whitespace-nowrap">
                              -{formatCurrency(totalInBase, baseCurrency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Future Investments — dropdown */}
              {(projection.unpaidInvestments + projection.recurringInvestments) > 0 && (
                <div className="rounded-lg border border-amber-200/70 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/40 overflow-hidden">
                  <button
                    type="button"
                    className="w-full px-3 py-2.5 flex justify-between items-center text-left cursor-pointer"
                    onClick={() => toggleBlock('future-investments')}
                  >
                    <span className="text-sm text-amber-800 dark:text-amber-300">Future Investments</span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums text-amber-800 dark:text-amber-300">-{formatCurrency(projection.unpaidInvestments + projection.recurringInvestments, baseCurrency)}</span>
                      <ChevronDown className={`h-4 w-4 text-amber-600 dark:text-amber-400 transition-transform ${openBlocks.has('future-investments') ? 'rotate-180' : ''}`} />
                    </div>
                  </button>
                  {openBlocks.has('future-investments') && (
                    <div className="border-t border-amber-200/70 dark:border-amber-900/60 px-3 pb-3 pt-2 space-y-1">
                      {unpaidInvestmentsList.length > 0 && (
                        <>
                          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">One-time ({unpaidInvestmentsList.length})</p>
                          {unpaidInvestmentsList.map(t => (
                            <div key={t.id} className="flex justify-between items-center text-xs">
                              <span className="text-amber-800 dark:text-amber-300 truncate max-w-[60%]">{t.description}</span>
                              <span className="text-amber-800 dark:text-amber-300 font-medium tabular-nums">-{formatCurrency(t.amount, t.currency)}</span>
                            </div>
                          ))}
                        </>
                      )}
                      {(() => {
                        const activeRec = recurringInvestmentsList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                        return activeRec.length > 0 ? (
                          <>
                            <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mt-1">Recurring ({activeRec.length})</p>
                            {activeRec.map(({ t, occ }) => {
                              const occurrenceDates = getOccurrenceDates(t);
                              return (
                                <div key={t.id} className="flex justify-between items-center text-xs">
                                  <span className="text-amber-800 dark:text-amber-300 flex-1 mr-2 flex items-center gap-1 min-w-0">
                                    <span className="truncate">{t.description} ×{occ}</span>
                                    <span
                                      title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                      className="cursor-help flex-shrink-0"
                                    >
                                      <Info
                                        className="h-3 w-3 text-amber-500 hover:text-amber-700 dark:text-amber-500 dark:hover:text-amber-300"
                                      />
                                    </span>
                                  </span>
                                  <span className="text-amber-800 dark:text-amber-300 font-medium whitespace-nowrap tabular-nums">-{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}</span>
                                </div>
                              );
                            })}
                          </>
                        ) : null;
                      })()}
                      {unpaidInvestmentsList.length === 0 && recurringInvestmentsList.length === 0 && (
                        <p className="text-xs text-muted-foreground">No items</p>
                      )}
                    </div>
                  )}
                </div>
              )}
              </div>
            </div>
            <div className="space-y-3">
              <Separator />
              <div className="rounded-lg border bg-muted/40 px-3 py-2.5 flex justify-between items-center">
                <span className="text-sm font-semibold">Projected Cash</span>
                <span
                  className={cn(
                    'text-lg font-semibold tabular-nums',
                    projection.projectedCash >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400',
                  )}
                >
                  {formatCurrency(projection.projectedCash, baseCurrency)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right column: Recent Transactions + Unverified Transactions stacked */}
        <div className="flex flex-col gap-4">
        {/* Recent Transactions */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="text-base">Recent Transactions</CardTitle>
            <CardAction>
              <Button size="sm" onClick={openAddTx}>
                <Plus className="h-4 w-4 mr-1" /> Add
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1">
            <div className="-ml-2.5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-11 pl-4 pr-1 text-center"></TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentTransactions.map(tx => (
                  <TableRow
                    key={tx.id}
                    className={cn(
                      'transition-colors',
                      getExpenseRowStatusClasses({
                        paid: tx.paid,
                        date: tx.date,
                        ignored: tx.ignored,
                        justSettled: settledIds.has(tx.id),
                      }),
                      tx.needsReview ? 'bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50' : ''
                    )}
                  >
                    <TableCell className="w-11 pl-4 pr-1 text-center">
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
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 min-w-0">
                        {tx.needsReview && (
                          tx.source === 'email' ? (
                            <span title="Scraped from email receipt — needs confirmation">
                              <Mail className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            </span>
                          ) : (
                            <span title="Imported from Todoist/mobile — needs confirmation">
                              <Smartphone className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            </span>
                          )
                        )}
                        <ExpenseDescription
                          description={tx.description}
                          originalDescription={tx.originalDescription}
                          paid={tx.paid}
                          ignored={tx.ignored}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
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
                    </TableCell>
                    {(() => {
                      const eff = getEffectiveCashflowType(tx, accountById);
                      const color = eff === 'revenue' ? 'text-emerald-600 dark:text-emerald-400' : eff === 'investment' ? 'text-amber-600 dark:text-amber-400' : eff === null ? 'text-muted-foreground' : 'text-red-600 dark:text-red-400';
                      const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '-';
                      return (
                        <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                          <span className={getExpenseAmountClasses({ paid: tx.paid, ignored: tx.ignored, colorClass: color })}>
                            {prefix}{formatCurrency(tx.amount, tx.currency)}
                          </span>
                        </TableCell>
                      );
                    })()}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>

        {/* Unverified Transactions */}
        <Card className="flex flex-col flex-1">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              Unverified Transactions
              {unverifiedTransactions.length > 0 && (
                <Badge variant="outline" className="text-xs font-medium border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300 tabular-nums">
                  {unverifiedTransactions.length}
                </Badge>
              )}
            </CardTitle>
            <CardAction>
              <div className="flex items-center gap-1">
                {unverifiedTransactions.length > 1 && (
                  <Button size="sm" variant="ghost" onClick={confirmAllUnverified} className="h-8 gap-1 text-xs">
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Confirm All
                  </Button>
                )}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      title="What appears here?"
                      aria-label="About unverified transactions"
                    >
                      <Info className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-3 text-xs space-y-2">
                    <p className="font-medium text-foreground">What needs verification?</p>
                    <ul className="space-y-1.5 text-muted-foreground list-disc pl-4">
                      <li>
                        <span className="text-foreground font-medium">Email receipts</span> scraped automatically and waiting for confirmation.
                      </li>
                      <li>
                        <span className="text-foreground font-medium">Mobile / Todoist imports</span> waiting for review and confirmation.
                      </li>
                      <li>
                        <span className="text-foreground font-medium">Recurring matches</span> auto-linked to a recurring item during sync.
                      </li>
                      <li>
                        <span className="text-foreground font-medium">Future &amp; duplicate matches</span> that look like a planned transaction (±14 days) or recent already-paid transaction (±5 days).
                      </li>
                      <li>
                        <span className="text-foreground font-medium">Overdue planned transactions</span> unpaid for 7+ days without being marked paid or matched.
                      </li>
                    </ul>
                  </PopoverContent>
                </Popover>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1">
            {unverifiedTransactions.length === 0 ? (
              <div className="h-full min-h-[140px] flex items-center justify-center text-sm text-muted-foreground">
                No unverified transactions
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unverifiedTransactions.map(tx => {
                    const futureMatch = futureMatchByTxId.get(tx.id);
                    const recurringMatch = recurringMatchByTxId.get(tx.id);
                    return (
                    <TableRow
                      key={tx.id}
                      className="bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50"
                    >
                      <TableCell>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5">
                            {!tx.paid ? (
                              <span title="Planned transaction overdue (7+ days unpaid) — mark as paid, reschedule, or delete">
                                <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            ) : tx.source === 'email' ? (
                              <span title="Scraped from email receipt — needs confirmation">
                                <Mail className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            ) : (
                              <span title="Imported from Todoist/mobile — needs verification">
                                <Smartphone className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            )}
                            {tx.recurringId && (
                              <span title={`Matched recurring: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'}`}>
                                <Repeat className="h-3.5 w-3.5 text-primary shrink-0" />
                              </span>
                            )}
                            <span>{tx.description}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span>{formatDisplayDate(tx.date)}</span>
                            {!tx.paid && (
                              <span className="text-amber-700 dark:text-amber-400">
                                · Unpaid (overdue)
                              </span>
                            )}
                            {tx.recurringId && (
                              <span className="text-primary/80">
                                · Recurring{tx.originalDescription ? ` (from "${tx.originalDescription}")` : ''}
                              </span>
                            )}
                          </div>
                          {tx.projectId && (
                            <div className="mt-1">
                              <ProjectCell
                                projectId={tx.projectId}
                                estimateBudgetId={tx.estimateBudgetId}
                                projects={projects}
                                projectItems={projectItems}
                                onSelect={(projId, estId) => handleTransactionProjectSelect(tx, projId, estId)}
                                onCreateProject={(name) => addProject({ name })}
                              />
                            </div>
                          )}
                          {futureMatch && (
                            <FutureMatchBanner
                              match={futureMatch}
                              onMerge={() => {
                                setMergeFutureTx(tx);
                                setMergeFutureInitialId(futureMatch.transaction.id);
                                setMergeFutureOpen(true);
                              }}
                              onDismiss={() => dismissFutureMatch(tx.id)}
                            />
                          )}
                          {recurringMatch && (
                            <RecurringMatchBanner
                              match={recurringMatch}
                              onLink={() => {
                                setLinkRecurringTx(tx);
                                setLinkRecurringInitialRuleId(recurringMatch.recurring.id);
                                setLinkRecurringOpen(true);
                              }}
                              onDismiss={() => dismissRecurringMatch(tx.id)}
                            />
                          )}
                          {projectItemMatchByTxId.get(tx.id) && (
                            <ProjectItemMatchBanner
                              match={projectItemMatchByTxId.get(tx.id)!}
                              onMerge={() => handleMergeProjectItem(tx, projectItemMatchByTxId.get(tx.id)!)}
                              onDismiss={() => dismissProjectItemMatch(tx.id)}
                            />
                          )}
                          {projectSuggestionByTxId.get(tx.id) && (
                            <ProjectSuggestionBanner
                              suggestion={projectSuggestionByTxId.get(tx.id)!}
                              onApply={(projectId, estimateBudgetId) =>
                                handleApplyProjectSuggestion(tx, projectId, estimateBudgetId)
                              }
                              onDismiss={() => dismissProjectSuggestion(tx.id)}
                            />
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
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
                      </TableCell>
                      {(() => {
                        const eff = getEffectiveCashflowType(tx, accountById);
                        const color = eff === 'revenue' ? 'text-emerald-600 dark:text-emerald-400' : eff === 'investment' ? 'text-amber-600 dark:text-amber-400' : eff === null ? 'text-muted-foreground' : 'text-red-600 dark:text-red-400';
                        const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '-';
                        return (
                          <TableCell className={`text-right font-medium whitespace-nowrap tabular-nums ${color}`}>
                            {prefix}{formatCurrency(tx.amount, tx.currency)}
                          </TableCell>
                        );
                      })()}
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                          onClick={() => confirmTx(tx.id)}
                          title={!tx.paid ? 'Mark as paid & confirm' : 'Confirm transaction'}
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn('h-7 w-7', tx.recurringId ? 'text-primary' : '')}
                          onClick={() => { setLinkRecurringTx(tx); setLinkRecurringOpen(true); }}
                          title={tx.recurringId ? `Linked to: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'} (click to manage)` : 'Make recurring or link to existing'}
                        >
                          <Repeat className="h-3.5 w-3.5" />
                        </Button>
                        {hasMergeCandidates && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn('h-7 w-7', futureMatch ? 'text-indigo-600 dark:text-indigo-400' : '')}
                            onClick={() => {
                              setMergeFutureTx(tx);
                              setMergeFutureInitialId(futureMatch?.transaction.id);
                              setMergeFutureOpen(true);
                            }}
                            title={futureMatch ? `Merge with "${futureMatch.transaction.description}"` : 'Merge with a planned or existing transaction'}
                          >
                            <GitMerge className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => openEditTx(tx)}
                          title="Edit transaction"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => { setTxToDelete(tx); setDeleteTxDialogOpen(true); }}
                          title="Delete transaction"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Active Projects */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FolderOpen className="h-4 w-4" /> Active Projects
            </CardTitle>
            {activeProjectsSummary.length > 0 && (
              <CardDescription>
                {activeProjectsSummary.length} active project{activeProjectsSummary.length !== 1 ? 's' : ''}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {activeProjectsSummary.map(({ project, summary }) => {
              const { totalActiveCount, unpaidEntries, netUnpaidInBase } = summary;
              const unpaidCount = unpaidEntries.length;
              const isOpen = unpaidCount > 0 && openProjects.has(project.id);
              const previewNames = unpaidEntries.slice(0, 3).map(e => e.item.description).join(', ');
              const extraCount = Math.max(0, unpaidCount - 3);
              const netToneClass =
                netUnpaidInBase > 0.005
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : netUnpaidInBase < -0.005
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-muted-foreground';
              const netPrefix =
                netUnpaidInBase > 0.005 ? '+' : netUnpaidInBase < -0.005 ? '-' : '';

              if (unpaidCount === 0) {
                return (
                  <div
                    key={project.id}
                    className={cn(
                      'rounded-lg border border-border/50 px-3 py-2 flex justify-between items-center gap-2',
                      project.ignored && 'opacity-50',
                    )}
                  >
                    <span className="text-sm font-medium inline-flex items-center gap-1.5 min-w-0">
                      {project.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                      <span className="truncate">{project.name}</span>
                    </span>
                    <Badge variant="outline" className="text-muted-foreground tabular-nums">
                      0/{totalActiveCount} unpaid
                    </Badge>
                  </div>
                );
              }

              return (
                <div
                  key={project.id}
                  className={cn(
                    'rounded-lg border border-border/60 overflow-hidden',
                    project.ignored && 'opacity-50',
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    className="w-full px-3 py-2 text-left hover:bg-muted/40 transition-colors cursor-pointer space-y-1"
                    onClick={() => toggleProjectPreview(project.id)}
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-sm font-medium inline-flex items-center gap-1.5 min-w-0">
                        {project.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                        <span className="truncate">{project.name}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="outline" className="tabular-nums">
                          {unpaidCount}/{totalActiveCount} unpaid
                        </Badge>
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 text-muted-foreground transition-transform shrink-0',
                            isOpen && 'rotate-180',
                          )}
                        />
                      </div>
                    </div>
                    {!isOpen && (
                      <div className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-muted-foreground truncate min-w-0">
                          {previewNames}
                          {extraCount > 0 && ` +${extraCount} more`}
                        </span>
                        <span className={cn('font-medium tabular-nums shrink-0', netToneClass)}>
                          {netPrefix}{formatCurrency(Math.abs(netUnpaidInBase), baseCurrency)}
                        </span>
                      </div>
                    )}
                  </button>
                  {isOpen && (
                    <div className="border-t border-border/60 bg-muted/20 px-3 py-2 space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground pb-1 border-b border-border/40">
                        <span>{unpaidCount} unpaid item{unpaidCount !== 1 ? 's' : ''}</span>
                        <span className={cn('font-medium tabular-nums', netToneClass)}>
                          {netPrefix}{formatCurrency(Math.abs(netUnpaidInBase), baseCurrency)}
                        </span>
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                        {unpaidEntries.map(entry => {
                          const { item, amount, parentEstimateName } = entry;
                          const itemColor =
                            item.type === 'revenue'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : item.type === 'investment'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400';
                          const itemPrefix = item.type === 'revenue' ? '+' : '-';

                          return (
                            <div
                              key={item.id}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-md px-1.5 py-1 transition-colors',
                                getExpenseRowStatusClasses({
                                  paid: item.paid,
                                  date: item.date,
                                  ignored: item.ignored,
                                  justSettled: settledIds.has(item.id),
                                }),
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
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
                                <div className="flex flex-col min-w-0 flex-1">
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
                                    <span className="text-[11px] text-muted-foreground truncate">
                                      Expected: {formatDisplayDate(item.date)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className={cn('text-xs font-medium tabular-nums whitespace-nowrap', itemColor)}>
                                {itemPrefix}{formatCurrency(amount, item.currency)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {activeProjectsSummary.length === 0 && (
              <p className="text-sm text-muted-foreground">No active projects</p>
            )}
          </CardContent>
        </Card>

        {/* Account Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Wallet className="h-4 w-4" /> Account Breakdown
            </CardTitle>
            <CardDescription>{visibleAccounts.length} active account{visibleAccounts.length !== 1 ? 's' : ''}</CardDescription>
            <CardAction>
              <Button size="sm" onClick={() => setAccountDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-1" /> Add
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="divide-y divide-border/50">
            {visibleAccounts.map(account => (
              <div key={account.id} className="flex justify-between items-center py-2 first:pt-0 last:pb-0">
                <span className="text-sm font-medium">{account.name}</span>
                <div className="text-right tabular-nums">
                  <p className="text-sm font-medium">{formatCurrency(account.balance, account.currency)}</p>
                  {account.currency !== baseCurrency && (
                    <p className="text-xs text-muted-foreground">
                      ≈ {formatCurrency(convertCurrency(account.balance, account.currency, baseCurrency), baseCurrency)}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {visibleAccounts.length === 0 && <p className="text-sm text-muted-foreground">No visible accounts yet</p>}
          </CardContent>
        </Card>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Investments</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
              {formatCurrency(projection.totalInvestments, baseCurrency)}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Invested wealth</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="text-sm font-medium text-muted-foreground">Recurring Items</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tracking-tight tabular-nums">
              {recurringTransactions.filter(r => !r.isEstimate && !r.ignored).length}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Active schedules</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1.5">
            <CardTitle className="text-sm font-medium text-muted-foreground">Unpaid Project Items</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
              {unpaidItemsCount}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {formatCurrency(unpaidItemsTotal, baseCurrency)} total
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Unpaid Project Items */}
      {unpaidItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4" /> Unpaid Project Items
            </CardTitle>
            <CardDescription>Soonest upcoming project expenses and items</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="-ml-2.5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-11 pl-4 pr-1 text-center"></TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unpaidItems.map(item => {
                  const project = projects.find(p => p.id === item.projectId);
                  return (
                    <TableRow
                      key={item.id}
                      className={cn(
                        'transition-colors',
                        getExpenseRowStatusClasses({
                          paid: item.paid,
                          date: item.date,
                          ignored: item.ignored,
                          justSettled: settledIds.has(item.id),
                        }),
                      )}
                    >
                      <TableCell className="w-11 pl-4 pr-1 text-center">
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
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">{project?.name ?? 'Unknown'}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <ExpenseDescription
                            description={item.description}
                            originalDescription={item.originalDescription}
                            paid={item.paid}
                            ignored={item.ignored}
                          />
                          {item.date && (
                            <span className="text-[11px] text-muted-foreground">Expected: {formatDisplayDate(item.date)}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-amber-600 dark:text-amber-400">
                        {formatCurrency(item.amount, item.currency)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Account Dialog */}
      <Dialog open={accountDialogOpen} onOpenChange={(open) => {
        setAccountDialogOpen(open);
        if (!open) setAccountForm({ name: '', currency: baseCurrency, balance: '', excludeFromProjection: false });
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="acc-name">Account Name</Label>
              <Input id="acc-name" value={accountForm.name} onChange={e => setAccountForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Main Checking" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-currency">Currency</Label>
              <Select value={accountForm.currency} onValueChange={(v) => setAccountForm(f => ({ ...f, currency: v as Currency }))}>
                <SelectTrigger id="acc-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-balance">Current Balance</Label>
              <MathInput id="acc-balance" value={accountForm.balance} onValueChange={val => setAccountForm(f => ({ ...f, balance: val }))} placeholder="0.00 or e.g. 100+50" />
            </div>
            <div className="flex items-start space-x-2 pt-1">
              <Checkbox
                id="acc-exclude"
                checked={accountForm.excludeFromProjection}
                onCheckedChange={(checked) => setAccountForm(f => ({ ...f, excludeFromProjection: checked === true }))}
              />
              <div className="grid gap-1 leading-none">
                <Label htmlFor="acc-exclude" className="cursor-pointer">
                  Exclude from cash flow & projections
                </Label>
                <p className="text-xs text-muted-foreground">
                  Hidden from Dashboard and cash flow projections (e.g. investments or emergency funds).
                </p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccountDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleAddAccount}>Add Account</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
          <p className="text-muted-foreground">
            Are you sure you want to delete <strong>{txToDelete?.description}</strong>? This action cannot be undone.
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
