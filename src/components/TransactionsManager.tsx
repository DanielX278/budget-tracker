import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Plus, X, Mail, Calculator, List, Layers } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAtmosphere } from '@/contexts/AtmosphereContext';
import { FluxKnot } from '@/components/flux/FluxKnot';
import { buildTriagePulseShape, buildPrismBloomShape } from '@/components/flux/fluxShapes';
import { formatCurrency } from '@/lib/currency-service';
import type { Transaction, RecurringTransaction, ProjectItem, Currency, TransactionType, RecurrenceFrequency } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRecentlySettled } from '@/lib/expense-status';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { evaluateMathExpression, sortTransactionsDesc, sortTransactionsAsc, formatDisplayDate } from '@/lib/utils';
import { formatTransferAccounts, isNeutralTransfer } from '@/lib/transfer-utils';
import { MathInput } from '@/components/ui/MathInput';
import { EmptyLedgerArt } from '@/components/ui/SpotIllustrations';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TransactionFormDialog } from '@/components/transactions/TransactionFormDialog';
import { BulkActionBar } from '@/components/transactions/BulkActionBar';
import { LinkRecurringDialog } from '@/components/transactions/LinkRecurringDialog';
import { MergeFutureDialog } from '@/components/transactions/MergeFutureDialog';
import { MergeCurrencyConflictDialog } from '@/components/transactions/MergeCurrencyConflictDialog';
import { DateGroupedFeed, type FeedRowItem } from '@/components/transactions/DateGroupedFeed';
import { TransactionsTable } from '@/components/transactions/TransactionsTable';
import { RecurringListFeed, EstimatesListFeed } from '@/components/transactions/RecurringAndEstimatesFeeds';
import { RecurringCategoryView, type RecurringPreviewCadence } from '@/components/transactions/RecurringCategoryView';
import { ReceiptImportDialog } from '@/components/ReceiptImportDialog';
import { Badge } from '@/components/ui/badge';
import {
  getUnfulfilledRecurringOccurrences,
  getNextRecurringOccurrence,
  getEstimateDailyRate,
  getEstimateMonthlyEquivalent,
  parseLocalDate,
} from '@/lib/recurring-matcher';
import {
  findBestFutureMatch,
  findBestRecurringOccurrenceMatch,
  type FutureMatchCandidate,
  type RecurringOccurrenceMatchCandidate,
} from '@/lib/future-matcher';
import {
  findBestProjectSuggestion,
  findBestProjectItemMatch,
  type ProjectSuggestion,
  type ProjectItemMatch,
} from '@/lib/project-matcher';
import { isTransactionNeedingReview } from '@/lib/review-reasons';
import { NeedsReviewQueue } from '@/components/transactions/NeedsReviewQueue';

type PastDateFilterPreset = 'all' | '7d' | 'last_week' | 'last_month' | 'custom';
type TransactionsLens = 'history' | 'upcoming' | 'recurring' | 'estimates';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetRange(preset: PastDateFilterPreset): { from?: string; to?: string } {
  const now = new Date();
  const todayStr = formatYMD(now);

  if (preset === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: formatYMD(d), to: todayStr };
  }

  if (preset === 'last_week') {
    // Current week starting from Monday
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, ..., Sunday = 6
    const mon = new Date(now);
    mon.setDate(now.getDate() - dayOfWeek);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    return { from: formatYMD(mon), to: formatYMD(sun) };
  }

  if (preset === 'last_month') {
    // Current month starting from 1st of the month
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: formatYMD(monthStart), to: formatYMD(monthEnd) };
  }

  return {};
}

export function TransactionsManager() {
  const {
    accounts, baseCurrency,
    categories, addCategory,
    transactions, addTransaction, updateTransaction, updateTransactionsBatch, deleteTransaction, deleteTransactionsBatch,
    recurringTransactions, addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction,
    projectItems, projects, addProject, updateProjectItem, deleteProjectItem, mergeTransactionWithProjectItem,
    projectCategoriesEnabled, transactionsLayout, reviewLayout, reviewRules,
  } = useData();
  const { triggerImpulse } = useAtmosphere();

  // Unified 4-lens state (History is default)
  const [activeLens, setActiveLens] = useState<TransactionsLens>('history');
  const lensSheetRef = useRef<HTMLElement | null>(null);

  // Multi-selection state
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const { settledIds, triggerIfSettling } = useRecentlySettled();

  // Past transactions date filter state
  const [pastFilterPreset, setPastFilterPreset] = useState<PastDateFilterPreset>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);

  // Future transaction dialog
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [projectItemDateDialogOpen, setProjectItemDateDialogOpen] = useState(false);
  const [editingProjectItem, setEditingProjectItem] = useState<ProjectItem | null>(null);
  const [projectItemDate, setProjectItemDate] = useState('');

  // Recurring tab view & cadence state
  const [recurringView, setRecurringView] = useState<'list' | 'category'>('list');
  const [recurringCadence, setRecurringCadence] = useState<RecurringPreviewCadence>('monthly');

  // Recurring transaction dialog
  const [rtDialogOpen, setRtDialogOpen] = useState(false);
  const [editingRt, setEditingRt] = useState<RecurringTransaction | null>(null);
  const [rtForm, setRtForm] = useState<{
    description: string;
    amount: string;
    currency: Currency;
    type: TransactionType;
    frequency: RecurrenceFrequency;
    startDate: string;
    endDate: string;
    category: string;
    projectId?: string;
    estimateBudgetId?: string;
    accountId?: string;
    toAccountId?: string;
    matchAliases: string[];
    variableAmount: boolean;
    isEstimate: boolean;
    ignoreDuringProjectDays: boolean;
  }>({
    description: '', amount: '', currency: baseCurrency,
    type: 'expense', frequency: 'monthly',
    startDate: new Date().toISOString().split('T')[0], endDate: '', category: '', projectId: undefined, estimateBudgetId: undefined, accountId: undefined, toAccountId: undefined,
    matchAliases: [], variableAmount: false, isEstimate: false, ignoreDuringProjectDays: false,
  });
  const [rtAliasInput, setRtAliasInput] = useState('');

  // Link / Make Recurring dialog
  const [linkRecurringOpen, setLinkRecurringOpen] = useState(false);
  const [linkRecurringTx, setLinkRecurringTx] = useState<Transaction | null>(null);
  const [linkRecurringInitialRuleId, setLinkRecurringInitialRuleId] = useState<string | undefined>(undefined);

  // Merge with Future Transaction dialog
  const [mergeFutureOpen, setMergeFutureOpen] = useState(false);
  const [mergeFutureTx, setMergeFutureTx] = useState<Transaction | null>(null);
  const [mergeFutureInitialId, setMergeFutureInitialId] = useState<string | undefined>(undefined);
  const [dismissedFutureMatches, setDismissedFutureMatches] = useState<Set<string>>(new Set());
  const [dismissedRecurringMatches, setDismissedRecurringMatches] = useState<Set<string>>(new Set());
  const [dismissedProjectSuggestions, setDismissedProjectSuggestions] = useState<Set<string>>(new Set());
  const [dismissedProjectItemMatches, setDismissedProjectItemMatches] = useState<Set<string>>(new Set());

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
        triggerImpulse(0.55);
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction, triggerImpulse]);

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
        triggerImpulse(0.55);
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction, triggerImpulse]);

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
        triggerImpulse(0.55);
        toast.success('Confirmed without project');
      }
    }
  }, [transactions, updateTransaction, triggerImpulse]);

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
        triggerImpulse(0.55);
        toast.success('Kept separate & confirmed');
      }
    }
  }, [transactions, updateTransaction, triggerImpulse]);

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

  const hasMergeCandidates = useMemo(
    () => transactions.filter(t => !t.ignored).length > 1,
    [transactions],
  );

  const recurringById = useMemo(
    () => new Map(recurringTransactions.map(rt => [rt.id, rt])),
    [recurringTransactions],
  );

  // Delete dialogs
  const [deleteTxDialogOpen, setDeleteTxDialogOpen] = useState(false);
  const [txToDelete, setTxToDelete] = useState<Transaction | null>(null);
  const [deleteProjectItemDialogOpen, setDeleteProjectItemDialogOpen] = useState(false);
  const [projectItemToDelete, setProjectItemToDelete] = useState<ProjectItem | null>(null);
  const [deleteRtDialogOpen, setDeleteRtDialogOpen] = useState(false);
  const [rtToDelete, setRtToDelete] = useState<RecurringTransaction | null>(null);

  const existingCategories = useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => { if (c.name) set.add(c.name); });
    transactions.forEach(t => { if (t.category) set.add(t.category); });
    recurringTransactions.forEach(rt => { if (rt.category) set.add(rt.category); });
    return Array.from(set);
  }, [categories, transactions, recurringTransactions]);

  // --- Future Transactions ---
  const openAddTx = useCallback(() => {
    setEditingTx(null);
    setTxDialogOpen(true);
  }, []);

  const openEditTx = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setTxDialogOpen(true);
  }, []);

  const toggleTxPaid = useCallback((id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const nextPaid = !tx.paid;
      updateTransaction({
        ...tx,
        paid: nextPaid,
        reconciled: false,
      });
      if (nextPaid) triggerImpulse(0.75);
      toast.success(`Transaction marked as ${nextPaid ? 'paid' : 'unpaid'}`);
    }
  }, [transactions, updateTransaction, triggerImpulse]);

  const confirmTx = useCallback((id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const wasUnpaid = !tx.paid;
      updateTransaction({ ...tx, paid: true, needsReview: false });
      triggerImpulse(0.75);
      toast.success(wasUnpaid ? 'Transaction marked as paid & confirmed' : 'Transaction confirmed');
    }
  }, [transactions, updateTransaction, triggerImpulse]);

  const toggleTxIgnored = useCallback((id: string, isProjectItem = false) => {
    if (isProjectItem) {
      const item = projectItems.find(i => i.id === id);
      if (item) {
        updateProjectItem({ ...item, ignored: !item.ignored });
        toast.success(item.ignored ? 'Project item included in calculations again' : 'Project item hidden from calculations');
      }
    } else {
      const tx = transactions.find(t => t.id === id);
      if (tx) {
        updateTransaction({ ...tx, ignored: !tx.ignored });
        toast.success(tx.ignored ? 'Transaction included in calculations again' : 'Transaction hidden from calculations');
      }
    }
  }, [transactions, updateTransaction, projectItems, updateProjectItem]);

  const toggleItemPaid = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      const isNowPaid = !item.paid;
      updateProjectItem({ 
        ...item, 
        paid: isNowPaid,
        reconciled: false,
        paidDate: isNowPaid ? new Date().toISOString().split('T')[0] : undefined
      });
      if (isNowPaid) triggerImpulse(0.75);
      toast.success(`Project item marked as ${isNowPaid ? 'paid' : 'unpaid'}`);
    }
  }, [projectItems, updateProjectItem, triggerImpulse]);

  const openEditProjectItem = useCallback((item: ProjectItem) => {
    setEditingProjectItem(item);
    setProjectItemDate(item.paidDate || item.date || new Date().toISOString().split('T')[0]);
    setProjectItemDateDialogOpen(true);
  }, []);

  const handleProjectItemCategorySelect = useCallback((item: ProjectItem, category: string | undefined) => {
    updateProjectItem({ ...item, category: category?.trim() || undefined });
  }, [updateProjectItem]);

  const handleProjectItemProjectSelect = useCallback((
    item: ProjectItem,
    projectId: string | undefined,
    estimateBudgetId?: string | undefined,
  ) => {
    if (!projectId) {
      toast.info('Project items must belong to a project');
      return;
    }
    updateProjectItem({ ...item, projectId, parentEstimateId: estimateBudgetId });
  }, [updateProjectItem]);

  const handleProjectItemAccountSelect = useCallback((item: ProjectItem, accountId: string | undefined) => {
    updateProjectItem({ ...item, accountId });
  }, [updateProjectItem]);

  const confirmDeleteProjectItem = useCallback(() => {
    if (projectItemToDelete) {
      deleteProjectItem(projectItemToDelete.id);
      toast.success('Project item deleted');
      setDeleteProjectItemDialogOpen(false);
      setProjectItemToDelete(null);
    }
  }, [projectItemToDelete, deleteProjectItem]);

  const handleProjectItemDateSubmit = useCallback(() => {
    if (editingProjectItem) {
      const item = projectItems.find(i => i.id === editingProjectItem.id);
      if (item) {
        updateProjectItem({ ...item, paidDate: projectItemDate, reconciled: false });
        toast.success('Project item date updated');
      }
    }
    setProjectItemDateDialogOpen(false);
    setEditingProjectItem(null);
  }, [editingProjectItem, projectItemDate, projectItems, updateProjectItem]);

  const confirmDeleteTx = useCallback(() => {
    if (txToDelete) {
      deleteTransaction(txToDelete.id);
      toast.success('Transaction deleted');
      setDeleteTxDialogOpen(false);
      setTxToDelete(null);
    }
  }, [txToDelete, deleteTransaction]);

  // --- Recurring Transactions & Spending Estimates ---
  const openAddRt = useCallback(() => {
    setEditingRt(null);
    setRtForm({
      description: '', amount: '', currency: baseCurrency, type: 'expense',
      frequency: 'monthly', startDate: new Date().toISOString().split('T')[0], endDate: '', category: '',
      projectId: undefined,
      estimateBudgetId: undefined,
      accountId: undefined,
      toAccountId: undefined,
      matchAliases: [],
      variableAmount: false,
      isEstimate: false,
      ignoreDuringProjectDays: false,
    });
    setRtAliasInput('');
    setRtDialogOpen(true);
  }, [baseCurrency]);

  const openAddEstimate = useCallback(() => {
    setEditingRt(null);
    setRtForm({
      description: '', amount: '', currency: baseCurrency, type: 'expense',
      frequency: 'weekly', startDate: new Date().toISOString().split('T')[0], endDate: '', category: '',
      projectId: undefined,
      estimateBudgetId: undefined,
      accountId: undefined,
      toAccountId: undefined,
      matchAliases: [],
      variableAmount: false,
      isEstimate: true,
      ignoreDuringProjectDays: false,
    });
    setRtAliasInput('');
    setRtDialogOpen(true);
  }, [baseCurrency]);

  const openEditRt = useCallback((rt: RecurringTransaction) => {
    setEditingRt(rt);
    setRtForm({
      description: rt.description, amount: rt.amount.toString(), currency: rt.currency,
      type: rt.type, frequency: rt.frequency, startDate: rt.startDate,
      endDate: rt.endDate || '', category: rt.category || '',
      projectId: rt.projectId,
      estimateBudgetId: rt.estimateBudgetId,
      accountId: rt.accountId,
      toAccountId: rt.toAccountId,
      matchAliases: rt.matchAliases ?? [],
      variableAmount: !!rt.variableAmount,
      isEstimate: !!rt.isEstimate,
      ignoreDuringProjectDays: !!rt.ignoreDuringProjectDays,
    });
    setRtAliasInput('');
    setRtDialogOpen(true);
  }, []);

  const handleRtSubmit = useCallback(() => {
    const amount = evaluateMathExpression(rtForm.amount);
    const isTransfer = !rtForm.isEstimate && rtForm.type === 'transfer';
    const isInvestment = !rtForm.isEstimate && rtForm.type === 'investment';
    if (isTransfer) {
      if (!rtForm.accountId || !rtForm.toAccountId) {
        toast.error('Please select both From and To accounts for a transfer');
        return;
      }
      if (rtForm.accountId === rtForm.toAccountId) {
        toast.error('From and To accounts must be different');
        return;
      }
    }
    if (isInvestment && rtForm.accountId && rtForm.toAccountId && rtForm.accountId === rtForm.toAccountId) {
      toast.error('From and To accounts must be different');
      return;
    }
    const resolvedDescription = rtForm.description.trim() || (
      isTransfer ? formatTransferAccounts({ accountId: rtForm.accountId, toAccountId: rtForm.toAccountId }, accountById) : ''
    );
    if (!resolvedDescription || isNaN(amount)) {
      toast.error('Please enter a valid amount (e.g. 100 or 50+50)');
      return;
    }
    const pendingAlias = rtAliasInput.trim();
    const combinedAliases = Array.from(
      new Set([...rtForm.matchAliases, ...(pendingAlias ? [pendingAlias] : [])].map(a => a.trim()).filter(Boolean)),
    );
    const data = rtForm.isEstimate
      ? {
          description: resolvedDescription,
          amount,
          currency: rtForm.currency,
          type: (rtForm.type === 'revenue' ? 'revenue' : 'expense') as TransactionType,
          frequency: rtForm.frequency,
          startDate: rtForm.startDate || new Date().toISOString().split('T')[0],
          endDate: undefined,
          category: rtForm.category.trim() || undefined,
          projectId: undefined,
          estimateBudgetId: undefined,
          accountId: undefined,
          toAccountId: undefined,
          matchAliases: undefined,
          variableAmount: false,
          isEstimate: true,
          ignoreDuringProjectDays: rtForm.ignoreDuringProjectDays,
        }
      : {
          description: resolvedDescription, amount, currency: rtForm.currency,
          type: rtForm.type, frequency: rtForm.frequency, startDate: rtForm.startDate,
          endDate: rtForm.endDate || undefined, category: rtForm.category.trim() || undefined,
          projectId: rtForm.projectId || undefined,
          estimateBudgetId: rtForm.projectId ? rtForm.estimateBudgetId || undefined : undefined,
          accountId: rtForm.accountId || undefined,
          toAccountId: (isTransfer || isInvestment) ? rtForm.toAccountId : undefined,
          matchAliases: combinedAliases.length > 0 ? combinedAliases : undefined,
          variableAmount: rtForm.variableAmount,
          isEstimate: false,
          ignoreDuringProjectDays: false,
        };
    if (editingRt) {
      const startDateChanged = !rtForm.isEstimate && editingRt.startDate !== rtForm.startDate;
      updateRecurringTransaction({
        ...editingRt,
        ...data,
        anchorDate: rtForm.isEstimate || startDateChanged ? undefined : editingRt.anchorDate,
      });
      toast.success(rtForm.isEstimate ? 'Estimate updated' : 'Recurring transaction updated');
    } else {
      addRecurringTransaction(data);
      toast.success(rtForm.isEstimate ? 'Estimate added' : 'Recurring transaction added');
    }
    setRtDialogOpen(false);
    setEditingRt(null);
    setRtAliasInput('');
  }, [rtForm, rtAliasInput, editingRt, addRecurringTransaction, updateRecurringTransaction, accountById]);

  const convertRtEstimateMode = useCallback((rt: RecurringTransaction, toEstimate: boolean) => {
    updateRecurringTransaction({
      ...rt,
      isEstimate: toEstimate,
      type: toEstimate ? (rt.type === 'revenue' ? 'revenue' : 'expense') : rt.type,
    });
    toast.success(
      toEstimate
        ? `"${rt.description}" moved to Estimates`
        : `"${rt.description}" moved back to Recurring Transactions`,
    );
  }, [updateRecurringTransaction]);

  const handlePayRecurringToday = useCallback((rt: RecurringTransaction) => {
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);
    const todayStr = formatYMD(todayDate);

    const newTx: Omit<Transaction, 'id'> = {
      description: rt.description,
      amount: rt.amount,
      currency: rt.currency,
      type: rt.type,
      date: todayStr,
      paid: true,
      category: rt.category,
      projectId: rt.projectId,
      estimateBudgetId: rt.estimateBudgetId,
      accountId: rt.accountId,
      toAccountId: rt.toAccountId,
      source: 'manual',
      recurringId: rt.id,
    };

    addTransaction(newTx);
    triggerImpulse(0.75);

    const updatedRt: RecurringTransaction = {
      ...rt,
      anchorDate: todayStr,
    };
    updateRecurringTransaction(updatedRt);

    const nextOccurrence = getNextRecurringOccurrence(
      updatedRt,
      [...transactions, { ...newTx, id: '__pending__' }],
      todayDate,
    );
    const actionVerb = rt.type === 'revenue' ? 'Received' : rt.type === 'transfer' ? 'Recorded' : 'Paid';
    if (nextOccurrence) {
      toast.success(
        `${actionVerb} "${rt.description}" today — next payment: ${formatDisplayDate(formatYMD(nextOccurrence))}`,
      );
    } else {
      toast.success(`${actionVerb} "${rt.description}" today`);
    }
  }, [addTransaction, updateRecurringTransaction, transactions, triggerImpulse]);

  const confirmDeleteRt = useCallback(() => {
    if (rtToDelete) {
      deleteRecurringTransaction(rtToDelete.id);
      toast.success('Recurring transaction deleted');
      setDeleteRtDialogOpen(false);
      setRtToDelete(null);
    }
  }, [rtToDelete, deleteRecurringTransaction]);

  const toggleRtIgnored = useCallback((id: string) => {
    const rt = recurringTransactions.find(t => t.id === id);
    if (rt) {
      updateRecurringTransaction({ ...rt, ignored: !rt.ignored });
      toast.success(rt.ignored ? 'Recurring transaction included in calculations again' : 'Recurring transaction hidden from calculations');
    }
  }, [recurringTransactions, updateRecurringTransaction]);

  // Divide transactions by date / source
  const today = new Date().toISOString().split('T')[0];
  const sortedTransactions = sortTransactionsDesc(transactions);
  const unverifiedCount = transactions.filter(t => isTransactionNeedingReview(t, today, reviewRules)).length;

  // Upcoming / future items ordered soonest-first
  const futureTransactions = sortTransactionsAsc(
    transactions.filter(t => (t.date > today || (t.date === today && !t.paid)) && t.source !== 'todoist'),
  );
  const pastRegular = sortedTransactions.filter(t => (t.date < today || (t.date === today && t.paid)) || t.source === 'todoist');

  // Compute unfulfilled past occurrences of recurring transactions (skipping cycles already fulfilled by linked paid transactions)
  const pastRecurring: (RecurringTransaction & { occurrenceDate: string; virtualId: string })[] = [];
  const yesterday = parseLocalDate(today);
  yesterday.setDate(yesterday.getDate() - 1);
  recurringTransactions.forEach(rt => {
    if (rt.isEstimate) return;
    const start = parseLocalDate(rt.startDate);
    if (Number.isNaN(start.getTime()) || start > yesterday) return;
    const unfulfilled = getUnfulfilledRecurringOccurrences(rt, transactions, start, yesterday);
    for (const occ of unfulfilled) {
      const occurrenceDate = formatYMD(occ);
      pastRecurring.push({
        ...rt,
        occurrenceDate,
        virtualId: `${rt.id}-${occurrenceDate}`,
      });
    }
  });

  // Paid project items mapped to transaction shape (only standalone project items not linked to a transaction)
  const pastProjectItems = projectItems
    .filter(i => i.paid && !i.linkedTransactionId)
    .map(i => {
      return {
        ...i,
        date: i.paidDate || today,
        category: i.category,
        projectId: i.projectId,
        isRecurring: false,
        isProjectItem: true,
      };
    });

  // Combine past regular, past recurring, and past project items sorted newest-first
  const pastTransactions = sortTransactionsDesc([
    ...pastRegular.map(t => ({ ...t, isRecurring: false, isProjectItem: false })),
    ...pastRecurring.map(t => ({ ...t, date: t.occurrenceDate, isRecurring: true, isProjectItem: false })),
    ...pastProjectItems,
  ]);

  // Filter past transactions based on selected preset or custom date range (both dates inclusive)
  let activeFrom: string | undefined;
  let activeTo: string | undefined;

  if (pastFilterPreset === 'custom') {
    activeFrom = customFrom || undefined;
    activeTo = customTo || undefined;
  } else if (pastFilterPreset !== 'all') {
    const range = getPresetRange(pastFilterPreset);
    activeFrom = range.from;
    activeTo = range.to;
  }

  const filteredPastTransactions = (activeFrom || activeTo)
    ? pastTransactions.filter(row => {
        if (activeFrom && row.date < activeFrom) return false;
        if (activeTo && row.date > activeTo) return false;
        return true;
      })
    : pastTransactions;

  const hiddenUnverifiedPastCount = (activeFrom || activeTo)
    ? pastRegular.filter(
        t => t.needsReview && ((activeFrom && t.date < activeFrom) || (activeTo && t.date > activeTo)),
      ).length
    : 0;

  // Escape key listener to clear selection
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedTxIds.size > 0) {
        setSelectedTxIds(new Set());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTxIds.size]);

  // Unified selection handler supporting Shift range select, Cmd/Ctrl toggle, and checkbox click
  const handleSelection = useCallback((
    e: React.MouseEvent,
    id: string,
    index: number,
    list: { id: string }[],
    isCheckbox: boolean
  ) => {
    const isShift = e.shiftKey;
    const isCmdOrCtrl = e.metaKey || e.ctrlKey;

    if (isShift) {
      e.preventDefault();
      let startIdx = index;
      let endIdx = index;

      if (anchorId) {
        const foundAnchorIdx = list.findIndex(item => item.id === anchorId);
        if (foundAnchorIdx !== -1) {
          startIdx = Math.min(foundAnchorIdx, index);
          endIdx = Math.max(foundAnchorIdx, index);
        }
      }

      const rangeIds = list.slice(startIdx, endIdx + 1).map(item => item.id);

      setSelectedTxIds(prev => {
        const next = new Set(prev);
        rangeIds.forEach(rangeId => next.add(rangeId));
        return next;
      });
      return;
    }

    if (isCmdOrCtrl || isCheckbox) {
      setSelectedTxIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      setAnchorId(id);
      return;
    }

    // Normal click on row body
    setSelectedTxIds(prev => {
      if (prev.size === 1 && prev.has(id)) {
        return new Set();
      }
      return new Set([id]);
    });
    setAnchorId(id);
  }, [anchorId]);

  // Select all helpers for Future Transactions
  const futureTxIds = futureTransactions.map(t => t.id);
  const allFutureSelected = futureTxIds.length > 0 && futureTxIds.every(id => selectedTxIds.has(id));
  const someFutureSelected = futureTxIds.some(id => selectedTxIds.has(id));

  const toggleSelectAllFuture = () => {
    const ids = futureTransactions.map(t => t.id);
    const allSelected = ids.length > 0 && ids.every(id => selectedTxIds.has(id));
    if (allSelected) {
      setSelectedTxIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedTxIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.add(id));
        return next;
      });
      if (ids.length > 0) {
        setAnchorId(ids[0]);
      }
    }
  };

  const isBalanceReconciliation = (tx: { description?: string; category?: string }) =>
    (tx.description === 'Mise à jour' || tx.description === 'Balance Reconciliation') && tx.category === 'Adjustment';

  // Select all helpers for Visible Past Regular Transactions
  const visiblePastSelectableRows = filteredPastTransactions.filter(
    t => !t.isRecurring && !t.isProjectItem && !isBalanceReconciliation(t) && !isNeutralTransfer(t, accountById)
  );
  const visiblePastRegularIds = visiblePastSelectableRows.map(t => t.id);

  const allPastSelected = visiblePastRegularIds.length > 0 && visiblePastRegularIds.every(id => selectedTxIds.has(id));
  const somePastSelected = visiblePastRegularIds.some(id => selectedTxIds.has(id));

  const toggleSelectAllPast = () => {
    const ids = visiblePastRegularIds;
    const allSelected = ids.length > 0 && ids.every(id => selectedTxIds.has(id));
    if (allSelected) {
      setSelectedTxIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedTxIds(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.add(id));
        return next;
      });
      if (ids.length > 0) {
        setAnchorId(ids[0]);
      }
    }
  };

  // Bulk actions handlers
  const handleApplyBulkCategory = useCallback((category: string | undefined) => {
    const ids = Array.from(selectedTxIds);
    if (ids.length === 0) return;
    if (category?.trim()) {
      const autoVerifyIds = ids.filter(id => {
        const t = transactions.find(tx => tx.id === id);
        return t?.source === 'todoist' && t.needsReview;
      });
      const otherIds = ids.filter(id => !autoVerifyIds.includes(id));
      if (autoVerifyIds.length > 0) {
        updateTransactionsBatch(autoVerifyIds, { category, needsReview: false });
      }
      if (otherIds.length > 0) {
        updateTransactionsBatch(otherIds, { category });
      }
      toast.success(`Category set to "${category}" for ${ids.length} transactions`);
    } else {
      updateTransactionsBatch(ids, { category });
      toast.success(`Removed category from ${ids.length} transactions`);
    }
  }, [selectedTxIds, transactions, updateTransactionsBatch]);

  const handleApplyBulkProject = useCallback((projectId: string | undefined, estimateBudgetId?: string | undefined) => {
    const ids = Array.from(selectedTxIds);
    if (ids.length === 0) return;
    updateTransactionsBatch(ids, { projectId, estimateBudgetId });
    if (projectId) {
      const projName = projects.find(p => p.id === projectId)?.name || 'project';
      const estName = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
      const targetLabel = estName ? `"${projName} > ${estName}"` : `"${projName}"`;
      toast.success(`Attached ${ids.length} transactions to ${targetLabel}`);
    } else {
      toast.success(`Removed project link from ${ids.length} transactions`);
    }
  }, [selectedTxIds, updateTransactionsBatch, projects, projectItems]);

  const handleApplyBulkPaid = useCallback((paid: boolean) => {
    const ids = Array.from(selectedTxIds);
    if (ids.length === 0) return;
    updateTransactionsBatch(ids, { paid, reconciled: false });
    if (paid) triggerImpulse(0.75);
    toast.success(`Marked ${ids.length} transactions as ${paid ? 'paid' : 'unpaid'}`);
  }, [selectedTxIds, updateTransactionsBatch, triggerImpulse]);

  const handleDeleteSelected = useCallback(() => {
    const ids = Array.from(selectedTxIds);
    if (ids.length === 0) return;
    deleteTransactionsBatch(ids);
    toast.success(`Deleted ${ids.length} transactions`);
    setSelectedTxIds(new Set());
  }, [selectedTxIds, deleteTransactionsBatch]);

  // Cell-level edit: if row is part of multi-selection, apply to all selected!
  const handleCategorySelectForTx = useCallback((tx: Transaction, category: string | undefined) => {
    if (selectedTxIds.has(tx.id) && selectedTxIds.size > 1) {
      handleApplyBulkCategory(category);
    } else {
      const shouldAutoVerify =
        tx.source === 'todoist' &&
        tx.needsReview &&
        Boolean(category?.trim()) &&
        !futureMatchByTxId.has(tx.id) &&
        !recurringMatchByTxId.has(tx.id) &&
        !projectSuggestionByTxId.has(tx.id) &&
        !projectItemMatchByTxId.has(tx.id);
      updateTransaction({
        ...tx,
        category,
        needsReview: shouldAutoVerify ? false : tx.needsReview,
      });
    }
  }, [selectedTxIds, handleApplyBulkCategory, updateTransaction, futureMatchByTxId, recurringMatchByTxId, projectSuggestionByTxId, projectItemMatchByTxId]);

  const handleProjectSelectForTx = useCallback((tx: Transaction, projectId: string | undefined, estimateBudgetId?: string | undefined) => {
    if (selectedTxIds.has(tx.id) && selectedTxIds.size > 1) {
      handleApplyBulkProject(projectId, estimateBudgetId);
    } else {
      updateTransaction({ ...tx, projectId, estimateBudgetId });
    }
  }, [selectedTxIds, handleApplyBulkProject, updateTransaction]);

  const handleApplyProjectSuggestion = useCallback((tx: Transaction, projectId: string, estimateBudgetId?: string) => {
    updateTransaction({ ...tx, projectId, estimateBudgetId });
    const proj = projects.find(p => p.id === projectId);
    const est = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId) : undefined;
    if (proj && est) {
      toast.success(`Attached to "${proj.name} > ${est.description}"`);
    } else if (proj) {
      toast.success(`Attached to project "${proj.name}"`);
    }
  }, [updateTransaction, projects, projectItems]);

  const [pendingProjectMerge, setPendingProjectMerge] = useState<{ tx: Transaction; match: ProjectItemMatch } | null>(null);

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

  const handleLinkToProjectForTx = useCallback((
    tx: Transaction,
    projectId: string,
    projectName: string,
    estimateBudgetId?: string
  ) => {
    if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
      addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
    }

    if (selectedTxIds.has(tx.id) && selectedTxIds.size > 1) {
      const ids = Array.from(selectedTxIds);
      const autoVerifyIds = ids.filter(id => {
        const t = transactions.find(item => item.id === id);
        return t?.source === 'todoist' && t.needsReview;
      });
      const otherIds = ids.filter(id => !autoVerifyIds.includes(id));
      if (autoVerifyIds.length > 0) {
        updateTransactionsBatch(autoVerifyIds, {
          category: projectName,
          projectId,
          estimateBudgetId,
          needsReview: false,
        });
      }
      if (otherIds.length > 0) {
        updateTransactionsBatch(otherIds, {
          category: projectName,
          projectId,
          estimateBudgetId,
        });
      }
      const estDesc = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
      toast.success(
        estDesc
          ? `Linked ${ids.length} transactions to "${projectName} > ${estDesc}"`
          : `Linked ${ids.length} transactions to project "${projectName}"`
      );
    } else {
      const shouldAutoVerify =
        tx.source === 'todoist' &&
        tx.needsReview &&
        !futureMatchByTxId.has(tx.id) &&
        !recurringMatchByTxId.has(tx.id);
      updateTransaction({
        ...tx,
        category: projectName,
        projectId,
        estimateBudgetId,
        needsReview: shouldAutoVerify ? false : tx.needsReview,
      });
      const estDesc = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
      toast.success(
        estDesc
          ? `Linked category to "${projectName} > ${estDesc}"`
          : `Linked category to project "${projectName}"`
      );
    }
  }, [selectedTxIds, transactions, updateTransactionsBatch, updateTransaction, categories, addCategory, projectItems, futureMatchByTxId, recurringMatchByTxId]);

  const handleLinkToProjectForRt = useCallback((
    rt: RecurringTransaction,
    projectId: string,
    projectName: string,
    estimateBudgetId?: string
  ) => {
    if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
      addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
    }
    updateRecurringTransaction({
      ...rt,
      category: projectName,
      projectId,
      estimateBudgetId,
    });
    const estDesc = estimateBudgetId ? projectItems.find(i => i.id === estimateBudgetId)?.description : undefined;
    toast.success(
      estDesc
        ? `Linked recurring transaction to "${projectName} > ${estDesc}"`
        : `Linked recurring transaction to project "${projectName}"`
    );
  }, [updateRecurringTransaction, categories, addCategory, projectItems]);

  const handleApplyBulkAccount = useCallback((accountId: string | undefined) => {
    const ids = Array.from(selectedTxIds);
    if (ids.length === 0) return;
    updateTransactionsBatch(ids, { accountId });
    if (accountId) {
      const accName = accounts.find(a => a.id === accountId)?.name || 'account';
      toast.success('Account set to "' + accName + '" for ' + ids.length + ' transactions');
    } else {
      toast.success('Removed account link from ' + ids.length + ' transactions');
    }
  }, [selectedTxIds, updateTransactionsBatch, accounts]);

  const handleAccountSelectForTx = useCallback((tx: Transaction, accountId: string | undefined) => {
    if (selectedTxIds.has(tx.id) && selectedTxIds.size > 1) {
      handleApplyBulkAccount(accountId);
    } else {
      updateTransaction({ ...tx, accountId });
    }
  }, [selectedTxIds, handleApplyBulkAccount, updateTransaction]);

  const handleAccountSelectForRt = useCallback((rt: RecurringTransaction, accountId: string | undefined) => {
    updateRecurringTransaction({ ...rt, accountId });
  }, [updateRecurringTransaction]);


  const futureFeedRows: FeedRowItem[] = useMemo(
    () =>
      futureTransactions.map((tx) => ({
        id: tx.id,
        date: tx.date,
        description: tx.description,
        amount: tx.amount,
        currency: tx.currency,
        type: tx.type,
        ignored: tx.ignored,
        category: tx.category,
        projectId: tx.projectId,
        accountId: tx.accountId,
        toAccountId: tx.toAccountId,
        isRecurring: false,
        isProjectItem: false,
        rawTx: tx,
      })),
    [futureTransactions],
  );

  const pastFeedRows: FeedRowItem[] = useMemo(
    () =>
      filteredPastTransactions.map((row) => {
        const isRegularTx = !row.isRecurring && !row.isProjectItem;
        const regTx = isRegularTx ? (row as unknown as Transaction) : undefined;
        const piItem = row.isProjectItem ? (row as unknown as ProjectItem) : undefined;
        return {
          id: row.id,
          virtualId: "virtualId" in row ? String(row.virtualId) : undefined,
          date: row.date,
          description: row.description,
          amount: row.amount,
          currency: row.currency,
          type: row.type,
          ignored: row.ignored,
          category: "category" in row ? (row.category as string | undefined) : undefined,
          projectId: row.projectId,
          parentEstimateId: "parentEstimateId" in row ? (row.parentEstimateId as string | undefined) : undefined,
          accountId: regTx?.accountId || ("accountId" in row ? (row.accountId as string | undefined) : undefined),
          toAccountId: regTx?.toAccountId || ("toAccountId" in row ? (row.toAccountId as string | undefined) : undefined),
          isRecurring: Boolean(row.isRecurring),
          isProjectItem: Boolean(row.isProjectItem),
          rawTx: regTx,
          rawProjectItem: piItem,
        };
      }),
    [filteredPastTransactions],
  );

  const recurringOnly = useMemo(() => recurringTransactions.filter((rt) => !rt.isEstimate), [recurringTransactions]);
  const estimatesOnly = useMemo(() => recurringTransactions.filter((rt) => rt.isEstimate), [recurringTransactions]);

  const unverifiedTransactions = useMemo(
    () => sortedTransactions.filter((t) => isTransactionNeedingReview(t, today, reviewRules)),
    [sortedTransactions, today, reviewRules],
  );
  const unverifiedPastCount = useMemo(
    () => pastRegular.filter((t) => isTransactionNeedingReview(t, today, reviewRules)).length,
    [pastRegular, today, reviewRules],
  );

  const fluxShape = useMemo(
    () => (unverifiedCount > 0 ? buildTriagePulseShape(unverifiedCount) : buildPrismBloomShape()),
    [unverifiedCount],
  );

  return (
    <div className="space-y-7">
      {/* Asymmetric Open Porcelain Top Stage */}
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="space-y-2">
            <h1 className="text-3xl sm:text-[40px] font-bold tracking-[-0.032em] leading-[1.08] text-foreground">
              Transactions
            </h1>
            <p className="text-[15px] text-muted-foreground tabular-nums">
              {pastTransactions.length} in history · {futureTransactions.length} upcoming · {recurringOnly.length} recurring · {estimatesOnly.length} daily estimate{estimatesOnly.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" onClick={openAddTx}>
              <Plus className="h-4 w-4" /> Add Transaction
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setReceiptDialogOpen(true)}>
              <Mail className="h-4 w-4" /> Import Receipt
            </Button>
          </div>
        </div>

        <div className="lg:col-span-5 xl:col-span-4 flex items-center justify-center lg:justify-end">
          <FluxKnot
            shape={fluxShape}
            palette={unverifiedCount > 0 ? 'sunset' : undefined}
            energy={unverifiedCount > 0 ? 'lively' : 'calm'}
            interactive
            className="h-[144px] sm:h-[168px] lg:h-[184px] w-full max-w-[360px]"
            ariaLabel={
              unverifiedCount > 0
                ? `${unverifiedCount} transactions awaiting review`
                : 'All transactions verified'
            }
          />
        </div>
      </header>

      {/* Needs Review Queue (only when unverified items exist) */}
      {unverifiedTransactions.length > 0 && (
        <NeedsReviewQueue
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
          surface="amber"
          showHeader
          futureMatchByTxId={futureMatchByTxId}
          recurringMatchByTxId={recurringMatchByTxId}
          projectItemMatchByTxId={projectItemMatchByTxId}
          projectSuggestionByTxId={projectSuggestionByTxId}
          onConfirm={confirmTx}
          onConfirmReady={(ids) => {
            if (ids.length === 0) return;
            updateTransactionsBatch(ids, { paid: true, needsReview: false });
            triggerImpulse(0.75);
            toast.success(`Confirmed ${ids.length} ready transaction${ids.length === 1 ? '' : 's'}`);
          }}
          onConfirmWithAmount={(tx, amount, description, currency) => {
            const nextDescription = description?.trim() || tx.description;
            const nextCurrency = currency || tx.currency;
            const amountChanged = Math.abs(amount - tx.amount) > 0.001;
            const currencyChanged = nextCurrency !== tx.currency;
            const descriptionChanged = nextDescription !== tx.description;
            updateTransaction({ ...tx, description: nextDescription, amount, currency: nextCurrency, paid: true, needsReview: false });
            triggerImpulse(0.6);
            if (amountChanged || currencyChanged) {
              toast.success(`Saved ${formatCurrency(amount, nextCurrency)} & confirmed`);
            } else if (descriptionChanged) {
              toast.success(`Saved "${nextDescription}" & confirmed`);
            } else {
              toast.success('Transaction confirmed');
            }
          }}
          onAccountSelect={(tx, accId, autoConfirm) => {
            if (autoConfirm) {
              updateTransaction({ ...tx, accountId: accId, paid: true, needsReview: false });
              triggerImpulse(0.55);
              toast.success('Account set & confirmed');
            } else {
              handleAccountSelectForTx(tx, accId);
            }
          }}
          onCategorySelect={handleCategorySelectForTx}
          onLinkToProject={handleLinkToProjectForTx}
          onAssignProject={(tx, projId, estId, autoConfirm) => {
            if (autoConfirm) {
              updateTransaction({ ...tx, projectId: projId, estimateBudgetId: estId, paid: true, needsReview: false });
              triggerImpulse(0.55);
              const proj = projects.find(p => p.id === projId);
              const est = estId ? projectItems.find(i => i.id === estId) : undefined;
              toast.success(
                proj && est
                  ? `Assigned to "${proj.name} › ${est.description}"`
                  : proj
                    ? `Assigned to "${proj.name}"`
                    : 'Project assigned & confirmed',
              );
            } else {
              handleApplyProjectSuggestion(tx, projId, estId);
            }
          }}
          onCreateProject={(name) => addProject({ name })}
          onOpenMergeFuture={(tx, futureId) => {
            setMergeFutureTx(tx);
            setMergeFutureInitialId(futureId);
            setMergeFutureOpen(true);
          }}
          onDismissFutureMatch={dismissFutureMatch}
          onOpenLinkRecurring={(tx, ruleId) => {
            setLinkRecurringTx(tx);
            setLinkRecurringInitialRuleId(ruleId);
            setLinkRecurringOpen(true);
          }}
          onDismissRecurringMatch={dismissRecurringMatch}
          onMergeProjectItem={handleMergeProjectItem}
          onDismissProjectItemMatch={dismissProjectItemMatch}
          onDismissProjectSuggestion={dismissProjectSuggestion}
          onDidNotPay={(tx) => {
            deleteTransaction(tx.id);
            toast.success(tx.recurringId ? `Skipped "${tx.description}"` : `Removed "${tx.description}"`);
          }}
          onDefer={(tx, nextDate) => {
            const todayStr = new Date().toISOString().split('T')[0];
            const stillOverdue = nextDate < todayStr;
            updateTransaction({ ...tx, date: nextDate, paid: false, needsReview: stillOverdue });
            toast.success(`Deferred "${tx.description}" to ${formatDisplayDate(nextDate)}`);
          }}
          onEdit={openEditTx}
          onDelete={(tx) => {
            setTxToDelete(tx);
            setDeleteTxDialogOpen(true);
          }}
        />
      )}

      {/* Unified 4-Lens Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="overflow-x-auto max-w-full pb-1 -mb-1">
          <SegmentedControl
            ariaLabel="Transactions lens"
            value={activeLens}
            onValueChange={setActiveLens}
            options={[
              {
                value: 'history',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>History</span>
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
                      {pastTransactions.length}
                    </span>
                  </span>
                ),
              },
              {
                value: 'upcoming',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>Upcoming</span>
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
                      {futureTransactions.length}
                    </span>
                  </span>
                ),
              },
              {
                value: 'recurring',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>Recurring</span>
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
                      {recurringOnly.length}
                    </span>
                  </span>
                ),
              },
              {
                value: 'estimates',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>Daily Estimates</span>
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
                      {estimatesOnly.length}
                    </span>
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>

      {/* Active Lens Surface */}
      {activeLens === 'history' && (
        <section
          key="lens-history"
          ref={lensSheetRef}
          aria-label="Settled transaction history"
          className="animate-lens-enter rounded-3xl bg-[#F4F3EF] p-5 sm:p-7 space-y-5"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
                History
              </h2>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-foreground/75 tabular-nums">
                {filteredPastTransactions.length}
                {pastFilterPreset !== 'all' && ` of ${pastTransactions.length}`}
              </span>
              {unverifiedPastCount > 0 && (
                <span className="rounded-full bg-[#FEF5E4] px-2.5 py-0.5 text-xs font-semibold text-[#78350F] tabular-nums">
                  {unverifiedPastCount} unverified
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {visiblePastSelectableRows.length > 0 && transactionsLayout === 'feed' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer select-none mr-1">
                  <Checkbox
                    checked={allPastSelected ? true : somePastSelected ? 'indeterminate' : false}
                    onCheckedChange={toggleSelectAllPast}
                    aria-label="Select all past regular transactions"
                  />
                  <span>Select all</span>
                </label>
              )}

              <SegmentedControl
                ariaLabel="Past transactions date filter"
                value={pastFilterPreset}
                onValueChange={(next) => {
                  if (next === 'custom' && pastFilterPreset !== 'custom') {
                    const range = getPresetRange(pastFilterPreset);
                    if (range.from && !customFrom) setCustomFrom(range.from);
                    if (range.to && !customTo) setCustomTo(range.to);
                  }
                  setPastFilterPreset(next);
                }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: '7d', label: '7d', title: 'Last 7 days' },
                  { value: 'last_week', label: 'This week', title: 'Current week (Mon–Sun)' },
                  { value: 'last_month', label: 'This month', title: 'Current calendar month' },
                  { value: 'custom', label: 'Custom' },
                ]}
              />

              {pastFilterPreset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <Input
                    type="date"
                    aria-label="Filter start date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="h-8 text-xs w-32 rounded-full bg-white px-3 py-1 tabular-nums"
                  />
                  <span className="text-muted-foreground">to</span>
                  <Input
                    type="date"
                    aria-label="Filter end date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="h-8 text-xs w-32 rounded-full bg-white px-3 py-1 tabular-nums"
                  />
                  {(customFrom || customTo) && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setCustomFrom('');
                        setCustomTo('');
                      }}
                      title="Clear dates"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {hiddenUnverifiedPastCount > 0 && (
            <div className="rounded-2xl bg-[#FEF5E4] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78350F]">
              <span>
                <strong>{hiddenUnverifiedPastCount}</strong> unverified{' '}
                {hiddenUnverifiedPastCount === 1 ? 'transaction is' : 'transactions are'} outside the current date filter.
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 text-xs bg-white hover:bg-white/90 text-[#78350F] shrink-0"
                onClick={() => setPastFilterPreset('all')}
              >
                Show all
              </Button>
            </div>
          )}

          {pastFeedRows.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center gap-3">
              <EmptyLedgerArt className="w-24 h-auto" />
              <p className="text-sm text-muted-foreground">
                {pastTransactions.length === 0
                  ? 'No past transactions yet.'
                  : 'No transactions found for the selected date range.'}
              </p>
              {pastTransactions.length === 0 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="bg-white hover:bg-white/90"
                  onClick={openAddTx}
                >
                  <Plus className="h-3.5 w-3.5" /> Add manually
                </Button>
              ) : pastFilterPreset !== 'all' && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="bg-white hover:bg-white/90"
                  onClick={() => {
                    setPastFilterPreset('all');
                    setCustomFrom('');
                    setCustomTo('');
                  }}
                >
                  Clear filter
                </Button>
              )}
            </div>
          ) : transactionsLayout === 'table' ? (
            <TransactionsTable
              rows={pastFeedRows}
              selectableList={visiblePastSelectableRows}
              selectedTxIds={selectedTxIds}
              settledIds={settledIds}
              todayIso={today}
              baseCurrency={baseCurrency}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              recurringById={recurringById}
              existingCategories={existingCategories}
              hasMergeCandidates={hasMergeCandidates}
              futureMatchByTxId={futureMatchByTxId}
              recurringMatchByTxId={recurringMatchByTxId}
              projectItemMatchByTxId={projectItemMatchByTxId}
              projectSuggestionByTxId={projectSuggestionByTxId}
              isBalanceReconciliation={isBalanceReconciliation}
              allSelected={allPastSelected}
              someSelected={somePastSelected}
              onToggleSelectAll={toggleSelectAllPast}
              onRowSelect={(e, id, idx, isCheckbox) => handleSelection(e, id, idx, visiblePastSelectableRows, isCheckbox)}
              onToggleTxPaid={(tx) => {
                triggerIfSettling(tx.id, tx.paid);
                toggleTxPaid(tx.id);
              }}
              onToggleProjectItemPaid={(item) => {
                triggerIfSettling(item.id, item.paid);
                toggleItemPaid(item.id);
              }}
              onConfirmTx={confirmTx}
              onToggleIgnored={toggleTxIgnored}
              onCategorySelect={handleCategorySelectForTx}
              onLinkToProject={handleLinkToProjectForTx}
              onProjectSelect={handleProjectSelectForTx}
              onAccountSelect={handleAccountSelectForTx}
              onCreateProject={(name) => addProject({ name })}
              onOpenLinkRecurring={(tx, ruleId) => {
                setLinkRecurringTx(tx);
                setLinkRecurringInitialRuleId(ruleId);
                setLinkRecurringOpen(true);
              }}
              onOpenMergeFuture={(tx, futureId) => {
                setMergeFutureTx(tx);
                setMergeFutureInitialId(futureId);
                setMergeFutureOpen(true);
              }}
              onDismissFutureMatch={dismissFutureMatch}
              onDismissRecurringMatch={dismissRecurringMatch}
              onMergeProjectItem={handleMergeProjectItem}
              onDismissProjectItemMatch={dismissProjectItemMatch}
              onApplyProjectSuggestion={handleApplyProjectSuggestion}
              onDismissProjectSuggestion={dismissProjectSuggestion}
              onEditTx={openEditTx}
              onDeleteTx={(tx) => {
                setTxToDelete(tx);
                setDeleteTxDialogOpen(true);
              }}
              onEditProjectItem={openEditProjectItem}
              onProjectItemCategorySelect={handleProjectItemCategorySelect}
              onProjectItemProjectSelect={handleProjectItemProjectSelect}
              onProjectItemAccountSelect={handleProjectItemAccountSelect}
              onDeleteProjectItem={(item) => {
                setProjectItemToDelete(item);
                setDeleteProjectItemDialogOpen(true);
              }}
            />
          ) : (
            <DateGroupedFeed
              rows={pastFeedRows}
              selectableList={visiblePastSelectableRows}
              selectedTxIds={selectedTxIds}
              settledIds={settledIds}
              todayIso={today}
              baseCurrency={baseCurrency}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              recurringById={recurringById}
              existingCategories={existingCategories}
              hasMergeCandidates={hasMergeCandidates}
              futureMatchByTxId={futureMatchByTxId}
              recurringMatchByTxId={recurringMatchByTxId}
              projectItemMatchByTxId={projectItemMatchByTxId}
              projectSuggestionByTxId={projectSuggestionByTxId}
              isBalanceReconciliation={isBalanceReconciliation}
              onRowSelect={(e, id, idx, isCheckbox) => handleSelection(e, id, idx, visiblePastSelectableRows, isCheckbox)}
              onToggleTxPaid={(tx) => {
                triggerIfSettling(tx.id, tx.paid);
                toggleTxPaid(tx.id);
              }}
              onToggleProjectItemPaid={(item) => {
                triggerIfSettling(item.id, item.paid);
                toggleItemPaid(item.id);
              }}
              onConfirmTx={confirmTx}
              onToggleIgnored={toggleTxIgnored}
              onCategorySelect={handleCategorySelectForTx}
              onLinkToProject={handleLinkToProjectForTx}
              onProjectSelect={handleProjectSelectForTx}
              onAccountSelect={handleAccountSelectForTx}
              onCreateProject={(name) => addProject({ name })}
              onOpenLinkRecurring={(tx, ruleId) => {
                setLinkRecurringTx(tx);
                setLinkRecurringInitialRuleId(ruleId);
                setLinkRecurringOpen(true);
              }}
              onOpenMergeFuture={(tx, futureId) => {
                setMergeFutureTx(tx);
                setMergeFutureInitialId(futureId);
                setMergeFutureOpen(true);
              }}
              onDismissFutureMatch={dismissFutureMatch}
              onDismissRecurringMatch={dismissRecurringMatch}
              onMergeProjectItem={handleMergeProjectItem}
              onDismissProjectItemMatch={dismissProjectItemMatch}
              onApplyProjectSuggestion={handleApplyProjectSuggestion}
              onDismissProjectSuggestion={dismissProjectSuggestion}
              onEditTx={openEditTx}
              onDeleteTx={(tx) => {
                setTxToDelete(tx);
                setDeleteTxDialogOpen(true);
              }}
              onEditProjectItem={openEditProjectItem}
              onProjectItemCategorySelect={handleProjectItemCategorySelect}
              onProjectItemProjectSelect={handleProjectItemProjectSelect}
              onProjectItemAccountSelect={handleProjectItemAccountSelect}
              onDeleteProjectItem={(item) => {
                setProjectItemToDelete(item);
                setDeleteProjectItemDialogOpen(true);
              }}
            />
          )}
        </section>
      )}

      {activeLens === 'upcoming' && (
        <section
          key="lens-upcoming"
          ref={lensSheetRef}
          aria-label="Upcoming transactions"
          className="animate-lens-enter rounded-3xl bg-[#F4F3EF] p-5 sm:p-7 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
                  Upcoming
                </h2>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-foreground/75 tabular-nums">
                  {futureTransactions.length}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Planned income and expenses.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {futureTransactions.length > 0 && transactionsLayout === 'feed' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer select-none">
                  <Checkbox
                    checked={allFutureSelected ? true : someFutureSelected ? 'indeterminate' : false}
                    onCheckedChange={toggleSelectAllFuture}
                    aria-label="Select all upcoming transactions"
                  />
                  <span>Select all</span>
                </label>
              )}
              {futureFeedRows.length > 0 && (
                <Button size="sm" onClick={openAddTx}>
                  <Plus className="h-3.5 w-3.5" /> Add Planned
                </Button>
              )}
            </div>
          </div>

          {futureFeedRows.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center gap-3">
              <EmptyLedgerArt className="w-24 h-auto" />
              <p className="text-sm text-muted-foreground">No upcoming transactions planned yet.</p>
              <Button size="sm" variant="secondary" className="bg-white hover:bg-white/90" onClick={openAddTx}>
                <Plus className="h-3.5 w-3.5" /> Add Planned
              </Button>
            </div>
          ) : transactionsLayout === 'table' ? (
            <TransactionsTable
              rows={futureFeedRows}
              selectableList={futureTransactions}
              selectedTxIds={selectedTxIds}
              settledIds={settledIds}
              todayIso={today}
              baseCurrency={baseCurrency}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              recurringById={recurringById}
              existingCategories={existingCategories}
              hasMergeCandidates={hasMergeCandidates}
              futureMatchByTxId={futureMatchByTxId}
              recurringMatchByTxId={recurringMatchByTxId}
              projectItemMatchByTxId={projectItemMatchByTxId}
              projectSuggestionByTxId={projectSuggestionByTxId}
              isBalanceReconciliation={isBalanceReconciliation}
              allSelected={allFutureSelected}
              someSelected={someFutureSelected}
              onToggleSelectAll={toggleSelectAllFuture}
              onRowSelect={(e, id, idx, isCheckbox) => handleSelection(e, id, idx, futureTransactions, isCheckbox)}
              onToggleTxPaid={(tx) => {
                triggerIfSettling(tx.id, tx.paid);
                toggleTxPaid(tx.id);
              }}
              onToggleProjectItemPaid={(item) => {
                triggerIfSettling(item.id, item.paid);
                toggleItemPaid(item.id);
              }}
              onConfirmTx={confirmTx}
              onToggleIgnored={toggleTxIgnored}
              onCategorySelect={handleCategorySelectForTx}
              onLinkToProject={handleLinkToProjectForTx}
              onProjectSelect={handleProjectSelectForTx}
              onAccountSelect={handleAccountSelectForTx}
              onCreateProject={(name) => addProject({ name })}
              onOpenLinkRecurring={(tx, ruleId) => {
                setLinkRecurringTx(tx);
                setLinkRecurringInitialRuleId(ruleId);
                setLinkRecurringOpen(true);
              }}
              onOpenMergeFuture={(tx, futureId) => {
                setMergeFutureTx(tx);
                setMergeFutureInitialId(futureId);
                setMergeFutureOpen(true);
              }}
              onDismissFutureMatch={dismissFutureMatch}
              onDismissRecurringMatch={dismissRecurringMatch}
              onMergeProjectItem={handleMergeProjectItem}
              onDismissProjectItemMatch={dismissProjectItemMatch}
              onApplyProjectSuggestion={handleApplyProjectSuggestion}
              onDismissProjectSuggestion={dismissProjectSuggestion}
              onEditTx={openEditTx}
              onDeleteTx={(tx) => {
                setTxToDelete(tx);
                setDeleteTxDialogOpen(true);
              }}
              onEditProjectItem={openEditProjectItem}
              onProjectItemCategorySelect={handleProjectItemCategorySelect}
              onProjectItemProjectSelect={handleProjectItemProjectSelect}
              onProjectItemAccountSelect={handleProjectItemAccountSelect}
              onDeleteProjectItem={(item) => {
                setProjectItemToDelete(item);
                setDeleteProjectItemDialogOpen(true);
              }}
            />
          ) : (
            <DateGroupedFeed
              rows={futureFeedRows}
              selectableList={futureTransactions}
              selectedTxIds={selectedTxIds}
              settledIds={settledIds}
              todayIso={today}
              baseCurrency={baseCurrency}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              recurringById={recurringById}
              existingCategories={existingCategories}
              hasMergeCandidates={hasMergeCandidates}
              futureMatchByTxId={futureMatchByTxId}
              recurringMatchByTxId={recurringMatchByTxId}
              projectItemMatchByTxId={projectItemMatchByTxId}
              projectSuggestionByTxId={projectSuggestionByTxId}
              isBalanceReconciliation={isBalanceReconciliation}
              onRowSelect={(e, id, idx, isCheckbox) => handleSelection(e, id, idx, futureTransactions, isCheckbox)}
              onToggleTxPaid={(tx) => {
                triggerIfSettling(tx.id, tx.paid);
                toggleTxPaid(tx.id);
              }}
              onToggleProjectItemPaid={(item) => {
                triggerIfSettling(item.id, item.paid);
                toggleItemPaid(item.id);
              }}
              onConfirmTx={confirmTx}
              onToggleIgnored={toggleTxIgnored}
              onCategorySelect={handleCategorySelectForTx}
              onLinkToProject={handleLinkToProjectForTx}
              onProjectSelect={handleProjectSelectForTx}
              onAccountSelect={handleAccountSelectForTx}
              onCreateProject={(name) => addProject({ name })}
              onOpenLinkRecurring={(tx, ruleId) => {
                setLinkRecurringTx(tx);
                setLinkRecurringInitialRuleId(ruleId);
                setLinkRecurringOpen(true);
              }}
              onOpenMergeFuture={(tx, futureId) => {
                setMergeFutureTx(tx);
                setMergeFutureInitialId(futureId);
                setMergeFutureOpen(true);
              }}
              onDismissFutureMatch={dismissFutureMatch}
              onDismissRecurringMatch={dismissRecurringMatch}
              onMergeProjectItem={handleMergeProjectItem}
              onDismissProjectItemMatch={dismissProjectItemMatch}
              onApplyProjectSuggestion={handleApplyProjectSuggestion}
              onDismissProjectSuggestion={dismissProjectSuggestion}
              onEditTx={openEditTx}
              onDeleteTx={(tx) => {
                setTxToDelete(tx);
                setDeleteTxDialogOpen(true);
              }}
              onEditProjectItem={openEditProjectItem}
              onProjectItemCategorySelect={handleProjectItemCategorySelect}
              onProjectItemProjectSelect={handleProjectItemProjectSelect}
              onProjectItemAccountSelect={handleProjectItemAccountSelect}
              onDeleteProjectItem={(item) => {
                setProjectItemToDelete(item);
                setDeleteProjectItemDialogOpen(true);
              }}
            />
          )}
        </section>
      )}

      {activeLens === 'recurring' && (
        <section
          key="lens-recurring"
          ref={lensSheetRef}
          aria-label="Recurring schedules"
          className="animate-lens-enter rounded-3xl bg-[#F4F3EF] p-5 sm:p-7 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
                  Recurring Schedules
                </h2>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-foreground/75 tabular-nums">
                  {recurringOnly.length}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {recurringView === 'category'
                  ? 'Recurring expenses grouped by category.'
                  : 'Repeating income, bills, and transfers.'}
              </p>
            </div>
            {recurringOnly.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  ariaLabel="Recurring view mode"
                  className="bg-black/[0.06]"
                  value={recurringView}
                  onValueChange={setRecurringView}
                  options={[
                    { value: 'list', label: <><List className="h-3.5 w-3.5" /><span>List</span></> },
                    { value: 'category', label: <><Layers className="h-3.5 w-3.5" /><span>By Category</span></> },
                  ]}
                />
                <Button size="sm" onClick={openAddRt}>
                  <Plus className="h-3.5 w-3.5" /> Add Recurring
                </Button>
              </div>
            )}
          </div>

          {recurringOnly.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center gap-3">
              <EmptyLedgerArt className="w-24 h-auto" />
              <p className="text-sm text-muted-foreground">No recurring schedules yet.</p>
              <Button size="sm" variant="secondary" className="bg-white hover:bg-white/90" onClick={openAddRt}>
                <Plus className="h-3.5 w-3.5" /> Add Recurring
              </Button>
            </div>
          ) : recurringView === 'category' ? (
            <RecurringCategoryView
              recurringTransactions={recurringTransactions}
              existingCategories={existingCategories}
              cadence={recurringCadence}
              onCadenceChange={setRecurringCadence}
              onUpdateCategory={(rt, cat) => updateRecurringTransaction({ ...rt, category: cat })}
              onLinkToProject={(rt, projId, catName, estId) => handleLinkToProjectForRt(rt, projId, catName, estId)}
              onPayToday={handlePayRecurringToday}
              onToggleIgnored={toggleRtIgnored}
              onEdit={openEditRt}
              onDelete={(rt) => { setRtToDelete(rt); setDeleteRtDialogOpen(true); }}
            />
          ) : (
            <RecurringListFeed
              layout={transactionsLayout}
              items={recurringOnly}
              transactions={transactions}
              accounts={accounts}
              accountById={accountById}
              projects={projects}
              projectItems={projectItems}
              existingCategories={existingCategories}
              onUpdateRecurring={updateRecurringTransaction}
              onLinkToProject={handleLinkToProjectForRt}
              onSelectAccount={handleAccountSelectForRt}
              onCreateProject={(name) => addProject({ name })}
              onPayToday={handlePayRecurringToday}
              onToggleIgnored={toggleRtIgnored}
              onEdit={openEditRt}
              onDelete={(rt) => { setRtToDelete(rt); setDeleteRtDialogOpen(true); }}
            />
          )}
        </section>
      )}

      {activeLens === 'estimates' && (
        <section
          key="lens-estimates"
          ref={lensSheetRef}
          aria-label="Daily spending estimates"
          className="animate-lens-enter rounded-3xl bg-[#F4F3EF] p-5 sm:p-7 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-[23px] font-semibold tracking-[-0.022em] text-foreground">
                  Daily Estimates
                </h2>
                <span className="rounded-full bg-[#E8F4FD] px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] tabular-nums">
                  {estimatesOnly.length}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                These are not real transactions — they are rough daily spending or income estimates used in your future balance.
              </p>
            </div>
            <Button size="sm" onClick={openAddEstimate}>
              <Plus className="h-3.5 w-3.5" /> Add Estimate
            </Button>
          </div>

          <EstimatesListFeed
            layout={transactionsLayout}
            items={estimatesOnly}
            existingCategories={existingCategories}
            onUpdateEstimate={updateRecurringTransaction}
            onToggleIgnored={toggleRtIgnored}
            onEdit={openEditRt}
            onConvertToRecurring={(est) => convertRtEstimateMode(est, false)}
            onDelete={(est) => { setRtToDelete(est); setDeleteRtDialogOpen(true); }}
          />
        </section>
      )}

      {/* Receipt Import Dialog */}
      <ReceiptImportDialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen} />

      {/* Transaction Dialog (Add & Edit) */}
      <TransactionFormDialog
        open={txDialogOpen}
        onOpenChange={(open) => {
          setTxDialogOpen(open);
          if (!open) setEditingTx(null);
        }}
        editingTx={editingTx}
        confirmNeedsReviewOnSave
      />

      {/* Recurring Transaction / Spending Estimate Dialog */}
      <Dialog open={rtDialogOpen} onOpenChange={(open) => {
        setRtDialogOpen(open);
        if (!open) {
          setRtForm({
            description: '', amount: '', currency: baseCurrency, type: 'expense',
            frequency: 'monthly', startDate: new Date().toISOString().split('T')[0], endDate: '', category: '',
            projectId: undefined,
            estimateBudgetId: undefined,
            accountId: undefined,
            toAccountId: undefined,
            matchAliases: [],
            variableAmount: false,
            isEstimate: false,
            ignoreDuringProjectDays: false,
          });
          setRtAliasInput('');
          setEditingRt(null);
        }
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {rtForm.isEstimate && <Calculator className="h-4 w-4 text-sky-700" />}
              {rtForm.isEstimate
                ? (editingRt ? 'Edit Estimate' : 'Add Estimate')
                : (editingRt ? 'Edit Recurring Transaction' : 'Add Recurring Transaction')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {rtForm.isEstimate && (
              <div className="rounded-2xl bg-[#E8F4FD] px-3.5 py-2.5 text-xs text-[#0C4A6E]">
                Not a real transaction — just a rough daily estimate used in your future balance.
              </div>
            )}
            <div>
              <Label htmlFor="rt-desc">
                {rtForm.isEstimate ? 'Name' : `Description ${rtForm.type === 'transfer' ? '(optional)' : ''}`}
              </Label>
              <Input
                id="rt-desc"
                placeholder={
                  rtForm.isEstimate
                    ? (rtForm.type === 'revenue' ? 'e.g. Freelance, Side Income, Tips' : 'e.g. Vita, Groceries, Weekly Life')
                    : (rtForm.type === 'transfer' ? 'Defaults to From → To' : undefined)
                }
                value={rtForm.description}
                onChange={e => setRtForm(f => ({ ...f, description: e.target.value }))}
              />
            </div>
            {!rtForm.isEstimate ? (
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="rt-type">Type</Label>
                  <Select
                    value={rtForm.type}
                    onValueChange={(v) => setRtForm(f => ({
                      ...f,
                      type: v as TransactionType,
                      toAccountId: (v === 'transfer' || v === 'investment') ? f.toAccountId : undefined,
                    }))}
                  >
                    <SelectTrigger id="rt-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="revenue">Revenue</SelectItem>
                      <SelectItem value="investment">Investment</SelectItem>
                      <SelectItem value="transfer">Transfer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label>Category (optional)</Label>
                  <CategoryCell
                    triggerVariant="field"
                    category={rtForm.category || undefined}
                    onSelect={(cat) => setRtForm(f => ({ ...f, category: cat || '' }))}
                    existingCategories={existingCategories}
                    projectId={rtForm.projectId}
                    estimateBudgetId={rtForm.estimateBudgetId}
                    description={rtForm.description}
                    onLinkToProject={(projectId, projectName, estimateBudgetId) => {
                      if (!categories.some(c => c.name.toLowerCase() === projectName.toLowerCase())) {
                        addCategory({ name: projectName, color: '#000000', icon: 'Folder' });
                      }
                      setRtForm(f => ({ ...f, category: projectName, projectId, estimateBudgetId }));
                    }}
                    suppressToast
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="rt-estimate-type">Type</Label>
                  <Select value={rtForm.type === 'revenue' ? 'revenue' : 'expense'} onValueChange={(v) => setRtForm(f => ({ ...f, type: v as TransactionType }))}>
                    <SelectTrigger id="rt-estimate-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="revenue">Revenue</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label>Category (optional)</Label>
                  <CategoryCell
                    triggerVariant="field"
                    category={rtForm.category || undefined}
                    onSelect={(cat) => setRtForm(f => ({ ...f, category: cat || '' }))}
                    existingCategories={existingCategories}
                    description={rtForm.description}
                    suppressToast
                  />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="rt-amount">Amount</Label>
                <MathInput id="rt-amount" value={rtForm.amount} onValueChange={val => setRtForm(f => ({ ...f, amount: val }))} placeholder="0.00 or e.g. 10+5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="rt-currency">Currency</Label>
                <Select value={rtForm.currency} onValueChange={(v) => setRtForm(f => ({ ...f, currency: v as Currency }))}>
                  <SelectTrigger id="rt-currency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="rt-frequency">Frequency</Label>
              <Select value={rtForm.frequency} onValueChange={(v) => setRtForm(f => ({ ...f, frequency: v as RecurrenceFrequency }))}>
                <SelectTrigger id="rt-frequency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {rtForm.isEstimate && <SelectItem value="daily">Daily</SelectItem>}
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="fortnightly">Fortnightly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {rtForm.isEstimate && (() => {
              const parsed = evaluateMathExpression(rtForm.amount);
              if (isNaN(parsed) || parsed <= 0) return null;
              const daily = getEstimateDailyRate(parsed, rtForm.frequency);
              const monthly = getEstimateMonthlyEquivalent(parsed, rtForm.frequency);
              return (
                <div className="rounded-2xl bg-[#E8F4FD] px-3.5 py-2.5 flex items-center justify-between text-xs text-[#0C4A6E] tabular-nums">
                  <span className="text-foreground/75">Daily reference</span>
                  <span className="font-semibold">
                    {formatCurrency(daily, rtForm.currency)} / day
                    <span className="font-normal text-foreground/75 ml-1.5">
                      ({formatCurrency(monthly, rtForm.currency)} / 30d)
                    </span>
                  </span>
                </div>
              );
            })()}
            {rtForm.isEstimate && (
              <label
                htmlFor="rt-ignore-project-days"
                className="flex items-start gap-2.5 rounded-2xl bg-[#F4F3EF] px-3.5 py-2.5 cursor-pointer select-none"
              >
                <Checkbox
                  id="rt-ignore-project-days"
                  checked={rtForm.ignoreDuringProjectDays}
                  onCheckedChange={(checked) =>
                    setRtForm(f => ({ ...f, ignoreDuringProjectDays: checked === true }))
                  }
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium leading-none">
                    Ignore during project days
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Skip this estimate in future projections on days covered by active projects with dates.
                  </p>
                </div>
              </label>
            )}
            {!rtForm.isEstimate && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="rt-start">Start Date</Label>
                    <Input id="rt-start" type="date" value={rtForm.startDate} onChange={e => setRtForm(f => ({ ...f, startDate: e.target.value }))} />
                  </div>
                  <div>
                    <Label htmlFor="rt-end">End Date (optional)</Label>
                    <Input id="rt-end" type="date" value={rtForm.endDate} onChange={e => setRtForm(f => ({ ...f, endDate: e.target.value }))} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rt-project">Project / Estimate (optional)</Label>
                  <ProjectCell
                    id="rt-project"
                    triggerVariant="field"
                    projectId={rtForm.projectId}
                    estimateBudgetId={rtForm.estimateBudgetId}
                    projects={projects}
                    projectItems={projectItems}
                    onSelect={(projectId, estimateBudgetId) =>
                      setRtForm(f => ({ ...f, projectId, estimateBudgetId }))
                    }
                    onCreateProject={(name) => addProject({ name })}
                    placeholder="None"
                    suppressToast
                  />
                </div>
                {rtForm.type === 'transfer' || rtForm.type === 'investment' ? (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="rt-from-account">
                          {rtForm.type === 'investment' ? 'From Account (optional)' : 'From Account'}
                        </Label>
                        <Select
                          value={rtForm.accountId || 'none'}
                          onValueChange={(v) => setRtForm(f => ({ ...f, accountId: v === 'none' ? undefined : v }))}
                        >
                          <SelectTrigger id="rt-from-account">
                            <SelectValue placeholder={rtForm.type === 'investment' ? 'Overall funds (none)' : 'Source account'} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">
                              {rtForm.type === 'investment' ? 'Overall funds (none)' : 'Select account...'}
                            </SelectItem>
                            {accounts.map(a => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="rt-to-account">
                          {rtForm.type === 'investment' ? 'To Account (optional)' : 'To Account'}
                        </Label>
                        <Select
                          value={rtForm.toAccountId || 'none'}
                          onValueChange={(v) => setRtForm(f => ({ ...f, toAccountId: v === 'none' ? undefined : v }))}
                        >
                          <SelectTrigger id="rt-to-account">
                            <SelectValue placeholder={rtForm.type === 'investment' ? 'External / none' : 'Destination account'} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">
                              {rtForm.type === 'investment' ? 'External / none' : 'Select account...'}
                            </SelectItem>
                            {accounts.map(a => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {rtForm.type === 'investment' && (
                      <p className="text-xs text-muted-foreground">
                        {rtForm.accountId && rtForm.toAccountId
                          ? `Moves funds from ${accountById.get(rtForm.accountId)?.name ?? 'source'} to ${accountById.get(rtForm.toAccountId)?.name ?? 'destination'}.`
                          : rtForm.accountId
                            ? `Subtracts from ${accountById.get(rtForm.accountId)?.name ?? 'source'} (external investment).`
                            : rtForm.toAccountId
                              ? `Subtracts from overall funds and adds to ${accountById.get(rtForm.toAccountId)?.name ?? 'destination'}.`
                              : 'Subtracts from overall funds (external investment).'}
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <Label htmlFor="rt-account">Account (optional)</Label>
                    <Select
                      value={rtForm.accountId || 'none'}
                      onValueChange={(v) => setRtForm(f => ({ ...f, accountId: v === 'none' ? undefined : v }))}
                    >
                      <SelectTrigger id="rt-account"><SelectValue placeholder="Select an account" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {accounts.map(a => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({a.currency}){a.excludeFromProjection ? ' · Excluded' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {/* Match Aliases & Variable Amount */}
                <div className="space-y-2 rounded-2xl p-3.5 bg-[#F4F3EF]">
                  <Label className="text-xs font-medium">Match Aliases (scraped names that auto-link here)</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {rtForm.matchAliases.map(alias => (
                      <Badge key={alias} variant="secondary" className="gap-1 text-xs">
                        {alias}
                        <button
                          type="button"
                          onClick={() => setRtForm(f => ({ ...f, matchAliases: f.matchAliases.filter(a => a !== alias) }))}
                          className="hover:text-destructive"
                          aria-label={`Remove alias ${alias}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                    {rtForm.matchAliases.length === 0 && (
                      <span className="text-xs text-muted-foreground">None — matches by display name only</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={rtAliasInput}
                      onChange={e => setRtAliasInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = rtAliasInput.trim();
                          if (clean && !rtForm.matchAliases.some(a => a.toLowerCase() === clean.toLowerCase())) {
                            setRtForm(f => ({ ...f, matchAliases: [...f.matchAliases, clean] }));
                          }
                          setRtAliasInput('');
                        }
                      }}
                      placeholder="e.g. SBB, SBB CFF FFS"
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => {
                        const clean = rtAliasInput.trim();
                        if (clean && !rtForm.matchAliases.some(a => a.toLowerCase() === clean.toLowerCase())) {
                          setRtForm(f => ({ ...f, matchAliases: [...f.matchAliases, clean] }));
                        }
                        setRtAliasInput('');
                      }}
                    >
                      Add
                    </Button>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Checkbox
                      id="rt-var-amt"
                      checked={rtForm.variableAmount}
                      onCheckedChange={(c) => setRtForm(f => ({ ...f, variableAmount: !!c }))}
                    />
                    <Label htmlFor="rt-var-amt" className="text-xs text-muted-foreground cursor-pointer">
                      Variable amount — match alias regardless of amount (default requires within ±10%)
                    </Label>
                  </div>
                </div>
              </>
            )}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between gap-2">
            {editingRt && !rtForm.isEstimate && (rtForm.type === 'expense' || rtForm.type === 'revenue') ? (
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground sm:mr-auto"
                onClick={() => {
                  convertRtEstimateMode(editingRt, true);
                  setRtDialogOpen(false);
                  setEditingRt(null);
                  setRtAliasInput('');
                }}
              >
                <Calculator className="h-4 w-4 mr-1.5" />
                Convert to estimate
              </Button>
            ) : <span />}
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setRtDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleRtSubmit}>
                {editingRt ? 'Save Changes' : (rtForm.isEstimate ? 'Add Estimate' : 'Add Recurring')}
              </Button>
            </div>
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

      {/* Delete Project Item Dialog */}
      <Dialog open={deleteProjectItemDialogOpen} onOpenChange={setDeleteProjectItemDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project Item</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            Are you sure you want to delete <strong>{projectItemToDelete?.description}</strong>? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteProjectItemDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteProjectItem}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Recurring Transaction Dialog */}
      <Dialog open={deleteRtDialogOpen} onOpenChange={setDeleteRtDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Recurring Transaction</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            Are you sure you want to delete <strong>{rtToDelete?.description}</strong>? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteRtDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteRt}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Edit Project Item Date Dialog */}
      <Dialog open={projectItemDateDialogOpen} onOpenChange={setProjectItemDateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Project Item Date</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="pi-date">Date Paid</Label>
              <Input id="pi-date" type="date" value={projectItemDate} onChange={e => setProjectItemDate(e.target.value)} />
              <p className="text-xs text-muted-foreground mt-2">
                Note: Updating the date to be older than your last balance reconciliation will automatically exclude this item from your current balance, preventing double counting.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProjectItemDateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleProjectItemDateSubmit}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Floating Bulk Action Bar */}
      <BulkActionBar
        selectedCount={selectedTxIds.size}
        existingCategories={existingCategories}
        projects={projects}
        projectItems={projectItems}
        accounts={accounts}
        onApplyCategory={handleApplyBulkCategory}
        onApplyProject={handleApplyBulkProject}
        onApplyAccount={handleApplyBulkAccount}
        onCreateProject={(name) => addProject({ name })}
        onApplyPaid={handleApplyBulkPaid}
        onDeleteSelected={handleDeleteSelected}
        onClearSelection={() => setSelectedTxIds(new Set())}
      />
    </div>
  );
}
