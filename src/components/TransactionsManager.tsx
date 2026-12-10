import { useState, useCallback, useEffect, useMemo } from 'react';
import { Plus, Pencil, Trash2, Repeat, Eye, EyeOff, FolderOpen, CalendarClock, CalendarCheck2, X, Mail, Check, Tag, GitMerge, Calculator, List, Layers, ArrowLeftRight } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrency } from '@/lib/currency-service';
import type { Transaction, RecurringTransaction, ProjectItem, Currency, TransactionType, RecurrenceFrequency } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { evaluateMathExpression, cn, sortTransactionsDesc, sortTransactionsAsc, formatDisplayDate } from '@/lib/utils';
import { formatTransferAccounts, getEffectiveCashflowType, isNeutralTransfer } from '@/lib/transfer-utils';
import { MathInput } from '@/components/ui/MathInput';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TransactionFormDialog } from '@/components/transactions/TransactionFormDialog';
import { TypeAccountCell } from '@/components/transactions/TypeAccountCell';
import { BulkActionBar } from '@/components/transactions/BulkActionBar';
import { LinkRecurringDialog } from '@/components/transactions/LinkRecurringDialog';
import { MergeFutureDialog } from '@/components/transactions/MergeFutureDialog';
import { MergeCurrencyConflictDialog } from '@/components/transactions/MergeCurrencyConflictDialog';
import { FutureMatchBanner, RecurringMatchBanner } from '@/components/transactions/FutureMatchBanner';
import { ProjectSuggestionBanner } from '@/components/transactions/ProjectSuggestionBanner';
import { ProjectItemMatchBanner } from '@/components/transactions/ProjectItemMatchBanner';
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

type PastDateFilterPreset = 'all' | '7d' | 'last_week' | 'last_month' | 'custom';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatRelativeNextDay(nextDate: Date, todayDate: Date): string {
  const diffDays = Math.round(
    (Date.UTC(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()) -
      Date.UTC(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate())) /
      86_400_000,
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays}d`;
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
    projectItems, projects, addProject, updateProjectItem, mergeTransactionWithProjectItem,
    projectCategoriesEnabled,
  } = useData();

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

  const dismissProjectSuggestion = useCallback((txId: string) => {
    setDismissedProjectSuggestions(prev => {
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
      toast.success(`Transaction marked as ${nextPaid ? 'paid' : 'unpaid'}`);
    }
  }, [transactions, updateTransaction]);

  const confirmTx = useCallback((id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const wasUnpaid = !tx.paid;
      updateTransaction({ ...tx, paid: true, needsReview: false });
      toast.success(wasUnpaid ? 'Transaction marked as paid & confirmed' : 'Transaction confirmed');
    }
  }, [transactions, updateTransaction]);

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
      toast.success(`Project item marked as ${isNowPaid ? 'paid' : 'unpaid'}`);
    }
  }, [projectItems, updateProjectItem]);

  const openEditProjectItem = useCallback((item: ProjectItem) => {
    setEditingProjectItem(item);
    setProjectItemDate(item.paidDate || item.date || new Date().toISOString().split('T')[0]);
    setProjectItemDateDialogOpen(true);
  }, []);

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
  }, [addTransaction, updateRecurringTransaction, transactions]);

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
  const unverifiedCount = transactions.filter(t => t.needsReview).length;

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
        category: undefined,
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
    toast.success(`Marked ${ids.length} transactions as ${paid ? 'paid' : 'unpaid'}`);
  }, [selectedTxIds, updateTransactionsBatch]);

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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
          <p className="text-muted-foreground">Manage future and recurring transactions</p>
        </div>
      </div>

      <Tabs defaultValue="future">
        <TabsList>
          <TabsTrigger value="future">Future ({futureTransactions.length})</TabsTrigger>
          <TabsTrigger value="recurring">Recurring ({recurringTransactions.filter(rt => !rt.isEstimate).length})</TabsTrigger>
          <TabsTrigger value="estimates">Estimates ({recurringTransactions.filter(rt => rt.isEstimate).length})</TabsTrigger>
        </TabsList>

        {/* Future Transactions Tab */}
        <TabsContent value="future">
          <Card>
            <CardHeader>
              <CardTitle>Future Transactions</CardTitle>
              <CardDescription>Upcoming planned income and expense entries (soonest first)</CardDescription>
              <CardAction>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setReceiptDialogOpen(true)}>
                    <Mail className="h-4 w-4 mr-1.5" /> Import Receipt
                  </Button>
                  <Button size="sm" onClick={openAddTx}>
                    <Plus className="h-4 w-4 mr-1.5" /> Add Transaction
                  </Button>
                </div>
              </CardAction>
            </CardHeader>
            <CardContent>
              <div className="-ml-3">
              <Table className="table-fixed min-w-[1160px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 pl-4 pr-1 text-center [&:has([data-slot=checkbox])]:pr-1">
                      <Checkbox
                        checked={allFutureSelected ? true : someFutureSelected ? 'indeterminate' : false}
                        onCheckedChange={toggleSelectAllFuture}
                        aria-label="Select all future transactions"
                      />
                    </TableHead>
                    <TableHead className="w-12 text-center text-xs font-medium text-muted-foreground" title="Mark as paid">
                      Paid
                    </TableHead>
                    <TableHead className="w-[108px]">Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="w-[150px]">Category</TableHead>
                    <TableHead className="w-[260px]">Project</TableHead>
                    <TableHead className="w-[130px]">Type</TableHead>
                    <TableHead className="w-[112px] text-right">Amount</TableHead>
                    <TableHead className="w-[196px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {futureTransactions.map((tx, index) => {
                    const isSelected = selectedTxIds.has(tx.id);
                    return (
                      <TableRow
                        key={tx.id}
                        onClick={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest('button, input, [role="button"], [data-radix-collection-item]')) return;
                          handleSelection(e, tx.id, index, futureTransactions, false);
                        }}
                        className={cn(
                          'transition-colors select-none cursor-pointer',
                          getExpenseRowStatusClasses({
                            paid: tx.paid,
                            date: tx.date,
                            ignored: tx.ignored,
                            justSettled: settledIds.has(tx.id),
                          }),
                          tx.ignored ? 'opacity-40 grayscale-[0.8] bg-muted/20' : '',
                          isSelected
                            ? 'bg-primary/10 hover:bg-primary/15'
                            : tx.needsReview
                              ? 'bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50'
                              : 'hover:bg-muted/40'
                        )}
                      >
                        <TableCell className="w-12 pl-4 pr-1 text-center [&:has([data-slot=checkbox])]:pr-1" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={isSelected}
                            onClick={(e) => handleSelection(e, tx.id, index, futureTransactions, true)}
                            aria-label={`Select ${tx.description}`}
                          />
                        </TableCell>
                        <TableCell className="w-12 text-center" onClick={(e) => e.stopPropagation()}>
                          <PaidStatusToggle
                            paid={tx.paid}
                            date={tx.date}
                            ignored={tx.ignored}
                            disabled={tx.ignored}
                            onToggle={() => {
                              triggerIfSettling(tx.id, tx.paid);
                              toggleTxPaid(tx.id);
                            }}
                          />
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">{formatDisplayDate(tx.date)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 min-w-0">
                            {tx.ignored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                            {tx.needsReview && (
                              !tx.paid ? (
                                <span title="Planned transaction overdue (7+ days unpaid)">
                                  <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                </span>
                              ) : tx.source === 'email' ? (
                                <span title="Scraped from email receipt — needs confirmation">
                                  <Mail className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                </span>
                              ) : (
                                <span title="Missing category — add a category to verify">
                                  <Tag className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                </span>
                              )
                            )}
                            {tx.recurringId && (
                              <span title={`Linked to recurring: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'}${tx.originalDescription ? ` (from "${tx.originalDescription}")` : ''}`}>
                                <Repeat className="h-3.5 w-3.5 text-primary shrink-0" />
                              </span>
                            )}
                            <ExpenseDescription
                              description={tx.description}
                              originalDescription={tx.originalDescription}
                              paid={tx.paid}
                              ignored={tx.ignored}
                            />
                          </div>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <CategoryCell
                            category={tx.category}
                            projectId={tx.projectId}
                            estimateBudgetId={tx.estimateBudgetId}
                            description={tx.description}
                            onSelect={(cat) => handleCategorySelectForTx(tx, cat)}
                            onLinkToProject={(projId, catName, estId) => handleLinkToProjectForTx(tx, projId, catName, estId)}
                            existingCategories={existingCategories}
                            disabled={tx.ignored}
                            isMultiSelected={isSelected && selectedTxIds.size > 1}
                            selectedCount={selectedTxIds.size}
                          />
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <ProjectCell
                            projectId={tx.projectId}
                            estimateBudgetId={tx.estimateBudgetId}
                            projects={projects}
                            projectItems={projectItems}
                            onSelect={(projId, estId) => handleProjectSelectForTx(tx, projId, estId)}
                            onCreateProject={(name) => addProject({ name })}
                            disabled={tx.ignored}
                            isMultiSelected={isSelected && selectedTxIds.size > 1}
                            selectedCount={selectedTxIds.size}
                          />
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <TypeAccountCell
                            type={tx.type}
                            accountId={tx.accountId}
                            toAccountId={tx.toAccountId}
                            description={tx.description}
                            accounts={accounts}
                            onSelectAccount={(accId) => handleAccountSelectForTx(tx, accId)}
                            disabled={tx.ignored}
                            isMultiSelected={isSelected && selectedTxIds.size > 1}
                            selectedCount={selectedTxIds.size}
                          />
                        </TableCell>
                        {(() => {
                          const eff = getEffectiveCashflowType(tx, accountById);
                          const color = eff === 'revenue' ? 'text-green-600' : eff === 'investment' ? 'text-yellow-600' : eff === null ? 'text-muted-foreground' : 'text-red-600';
                          const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '-';
                          return (
                            <TableCell className="text-right font-medium whitespace-nowrap">
                              <span className={getExpenseAmountClasses({ paid: tx.paid, ignored: tx.ignored, colorClass: color })}>
                                {prefix}{formatCurrency(tx.amount, tx.currency)}
                              </span>
                            </TableCell>
                          );
                        })()}
                        <TableCell className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {tx.needsReview ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => confirmTx(tx.id)}
                              title="Confirm transaction"
                              className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                          ) : (
                            <Button variant="ghost" size="icon" onClick={() => toggleTxIgnored(tx.id)} title={tx.ignored ? "Unhide" : "Hide from calculations"}>
                              {tx.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setLinkRecurringTx(tx); setLinkRecurringOpen(true); }}
                            title={tx.recurringId ? `Linked to: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'} (click to manage)` : 'Make recurring or link to existing'}
                            className={tx.recurringId ? 'text-primary' : ''}
                          >
                            <Repeat className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEditTx(tx)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => { setTxToDelete(tx); setDeleteTxDialogOpen(true); }}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {futureTransactions.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                        No future transactions yet. Click "Add Transaction" to create one.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Recurring Transactions Tab */}
        <TabsContent value="recurring">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Recurring Transactions</CardTitle>
                <CardDescription>
                  {recurringView === 'category'
                    ? 'Recurring expenses grouped by category'
                    : 'Repeating income and expense entries'}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  ariaLabel="Recurring view mode"
                  value={recurringView}
                  onValueChange={setRecurringView}
                  options={[
                    { value: 'list', label: <><List className="h-3.5 w-3.5" /><span>List</span></> },
                    { value: 'category', label: <><Layers className="h-3.5 w-3.5" /><span>By Category</span></> },
                  ]}
                />
                <Button size="sm" onClick={openAddRt}>
                  <Plus className="h-4 w-4 mr-1.5" /> Add Recurring
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {recurringView === 'category' ? (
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
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Next Payment</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recurringTransactions.filter(rt => !rt.isEstimate).map(rt => {
                    const todayLocal = new Date();
                    todayLocal.setHours(0, 0, 0, 0);
                    const nextPaymentDate = getNextRecurringOccurrence(rt, transactions, todayLocal);
                    const nextPaymentTooltip = [
                      `Start date: ${formatDisplayDate(rt.startDate)}`,
                      rt.anchorDate ? `Cycle reset: ${formatDisplayDate(rt.anchorDate)}` : null,
                      rt.endDate ? `Ends: ${formatDisplayDate(rt.endDate)}` : null,
                    ].filter(Boolean).join(' · ');
                    return (
                    <TableRow key={rt.id} className={rt.ignored ? 'opacity-40 grayscale-[0.8] transition-all bg-muted/20' : 'transition-all'}>
                      <TableCell className="font-medium">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            {rt.ignored ? <EyeOff className="h-4 w-4 text-muted-foreground shrink-0" /> : <Repeat className="h-4 w-4 text-muted-foreground shrink-0" />}
                            <span>{rt.description}</span>
                            {rt.variableAmount && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">Variable</Badge>
                            )}
                          </div>
                          {rt.matchAliases && rt.matchAliases.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pl-6">
                              <span className="text-[11px] text-muted-foreground">Matches:</span>
                              {rt.matchAliases.map(alias => (
                                <Badge key={alias} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                                  {alias}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <CategoryCell
                          category={rt.category}
                          projectId={rt.projectId}
                          estimateBudgetId={rt.estimateBudgetId}
                          description={rt.description}
                          onSelect={(cat) => updateRecurringTransaction({ ...rt, category: cat })}
                          onLinkToProject={(projId, catName, estId) => handleLinkToProjectForRt(rt, projId, catName, estId)}
                          existingCategories={existingCategories}
                          disabled={rt.ignored}
                        />
                      </TableCell>
                      <TableCell>
                        <ProjectCell
                          projectId={rt.projectId}
                          estimateBudgetId={rt.estimateBudgetId}
                          projects={projects}
                          projectItems={projectItems}
                          onSelect={(projId, estId) => updateRecurringTransaction({ ...rt, projectId: projId, estimateBudgetId: estId })}
                          onCreateProject={(name) => addProject({ name })}
                          disabled={rt.ignored}
                        />
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <TypeAccountCell
                          type={rt.type}
                          accountId={rt.accountId}
                          toAccountId={rt.toAccountId}
                          description={rt.description}
                          accounts={accounts}
                          onSelectAccount={(accId) => handleAccountSelectForRt(rt, accId)}
                          disabled={rt.ignored}
                        />
                      </TableCell>
                      <TableCell className="capitalize">{rt.frequency}</TableCell>
                      {(() => {
                        const eff = getEffectiveCashflowType(rt, accountById);
                        const color = eff === 'revenue' ? 'text-emerald-600 dark:text-emerald-400' : eff === 'investment' ? 'text-amber-600 dark:text-amber-400' : eff === null ? 'text-muted-foreground' : 'text-red-600 dark:text-red-400';
                        const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '-';
                        return (
                          <TableCell className={`text-right font-medium tabular-nums ${color}`}>
                            {prefix}{formatCurrency(rt.amount, rt.currency)}
                          </TableCell>
                        );
                      })()}
                      <TableCell className="whitespace-nowrap" title={nextPaymentTooltip}>
                        {nextPaymentDate ? (
                          <div className="flex items-baseline gap-1.5 tabular-nums">
                            <span className="text-foreground/90">{formatDisplayDate(formatYMD(nextPaymentDate))}</span>
                            <span className="text-xs text-muted-foreground">
                              {formatRelativeNextDay(nextPaymentDate, todayLocal)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">{rt.endDate ? 'Ended' : '—'}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={rt.ignored || !nextPaymentDate}
                          onClick={() => handlePayRecurringToday(rt)}
                          title={
                            rt.ignored
                              ? 'Unhide to pay today'
                              : !nextPaymentDate
                                ? 'No upcoming payment'
                                : rt.type === 'revenue'
                                  ? 'Receive today (record as paid now & reset next date)'
                                  : 'Pay today (record as paid now & reset next date)'
                          }
                          className="hover:text-emerald-600 dark:hover:text-emerald-400"
                        >
                          <CalendarCheck2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => toggleRtIgnored(rt.id)} title={rt.ignored ? "Unhide" : "Hide from calculations"}>
                          {rt.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEditRt(rt)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => { setRtToDelete(rt); setDeleteRtDialogOpen(true); }}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                  {recurringTransactions.filter(rt => !rt.isEstimate).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                        No recurring transactions yet. Click "Add Recurring" to create one.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Estimates Tab */}
        <TabsContent value="estimates">
          <Card>
            <CardHeader>
              <CardTitle>Estimates</CardTitle>
              <CardDescription>Daily-prorated expense and revenue reference for future projections — never written as past transactions</CardDescription>
              <CardAction>
                <Button size="sm" onClick={openAddEstimate}>
                  <Plus className="h-4 w-4 mr-1.5" /> Add Estimate
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Daily Reference</TableHead>
                    <TableHead>Project Days</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recurringTransactions.filter(rt => rt.isEstimate).map(est => {
                    const daily = getEstimateDailyRate(est.amount, est.frequency);
                    const monthly = getEstimateMonthlyEquivalent(est.amount, est.frequency);
                    return (
                      <TableRow key={est.id} className={est.ignored ? 'opacity-40 grayscale-[0.8] transition-all bg-muted/20' : 'transition-all'}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {est.ignored ? <EyeOff className="h-4 w-4 text-muted-foreground shrink-0" /> : <Calculator className="h-4 w-4 text-muted-foreground shrink-0" />}
                            <button
                              type="button"
                              onClick={() => openEditRt(est)}
                              className="hover:underline text-left cursor-pointer"
                              title="Click to rename or edit estimate"
                            >
                              {est.description}
                            </button>
                          </div>
                        </TableCell>
                        <TableCell>
                          <CategoryCell
                            category={est.category}
                            description={est.description}
                            onSelect={(cat) => updateRecurringTransaction({ ...est, category: cat })}
                            existingCategories={existingCategories}
                            disabled={est.ignored}
                          />
                        </TableCell>
                        <TableCell>
                          <TypeBadge type={est.type} />
                        </TableCell>
                        <TableCell className="capitalize">{est.frequency}</TableCell>
                        <TableCell className={`text-right font-medium tabular-nums whitespace-nowrap ${est.type === 'revenue' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {est.type === 'revenue' ? '+' : '-'}{formatCurrency(est.amount, est.currency)}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground tabular-nums whitespace-nowrap">
                          <span>≈ {formatCurrency(daily, est.currency)}/day</span>
                          {est.frequency !== 'monthly' && (
                            <span className="text-xs ml-1.5 opacity-75">
                              ({formatCurrency(monthly, est.currency)}/30d)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                            <Checkbox
                              checked={!!est.ignoreDuringProjectDays}
                              disabled={est.ignored}
                              onCheckedChange={(checked) =>
                                updateRecurringTransaction({
                                  ...est,
                                  ignoreDuringProjectDays: checked === true,
                                })
                              }
                            />
                            <span className={est.ignoreDuringProjectDays ? 'text-foreground font-medium' : ''}>
                              Ignore
                            </span>
                          </label>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => toggleRtIgnored(est.id)}
                            title={est.ignored ? 'Include estimate in projections' : 'Pause estimate from projections'}
                          >
                            {est.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditRt(est)}
                            title="Rename or edit estimate"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => convertRtEstimateMode(est, false)}
                            title="Convert back to regular recurring transaction"
                          >
                            <Repeat className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setRtToDelete(est); setDeleteRtDialogOpen(true); }}
                            title="Delete estimate"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {recurringTransactions.filter(rt => rt.isEstimate).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                        No estimates yet. Click "Add Estimate" or convert an existing recurring transaction from the Recurring tab.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Past Transactions Log */}
      <Card className="mt-6">
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <CardTitle>Past Transactions</CardTitle>
              <Badge variant="secondary" className="text-xs font-normal tabular-nums">
                {filteredPastTransactions.length}
                {pastFilterPreset !== 'all' && ` of ${pastTransactions.length}`}
              </Badge>
              {unverifiedCount > 0 && (
                <Badge
                  variant="outline"
                  className="text-xs font-medium border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300 tabular-nums"
                >
                  {unverifiedCount} unverified
                </Badge>
              )}
            </div>

            {/* Date Filter Controls integrated in Card Header */}
            <div className="flex flex-wrap items-center gap-2">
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
                  { value: '7d', label: 'Last 7 days' },
                  { value: 'last_week', label: 'This week', title: 'Current week (Mon–Sun)' },
                  { value: 'last_month', label: 'This month', title: 'Current calendar month' },
                  { value: 'custom', label: 'Custom' },
                ]}
              />

              {pastFilterPreset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground text-[11px]">From</span>
                  <Input
                    type="date"
                    aria-label="Filter start date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="h-8 text-xs w-32 px-2 py-1"
                  />
                  <span className="text-muted-foreground text-[11px]">to</span>
                  <Input
                    type="date"
                    aria-label="Filter end date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="h-8 text-xs w-32 px-2 py-1"
                  />
                  {(customFrom || customTo) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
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
        </CardHeader>
        <CardContent>
          {hiddenUnverifiedPastCount > 0 && (
            <div className="mb-3 rounded-lg border border-amber-300/70 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/40 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>
                <strong>{hiddenUnverifiedPastCount}</strong> unverified{' '}
                {hiddenUnverifiedPastCount === 1 ? 'transaction is' : 'transactions are'} outside the current date filter (e.g. an older receipt date).
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs shrink-0 border-amber-400/70 hover:bg-amber-100 dark:border-amber-700 dark:hover:bg-amber-900/50"
                onClick={() => setPastFilterPreset('all')}
              >
                Show all
              </Button>
            </div>
          )}
          <div className="-ml-3">
          <Table className="table-fixed min-w-[1160px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 pl-4 pr-1 text-center [&:has([data-slot=checkbox])]:pr-1">
                  <Checkbox
                    checked={allPastSelected ? true : somePastSelected ? 'indeterminate' : false}
                    onCheckedChange={toggleSelectAllPast}
                    aria-label="Select all past regular transactions"
                  />
                </TableHead>
                <TableHead className="w-12 text-center text-xs font-medium text-muted-foreground" title="Mark as paid">
                  Paid
                </TableHead>
                <TableHead className="w-[108px]">Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-[150px]">Category</TableHead>
                <TableHead className="w-[260px]">Project</TableHead>
                <TableHead className="w-[130px]">Type</TableHead>
                <TableHead className="w-[112px] text-right">Amount</TableHead>
                <TableHead className="w-[196px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredPastTransactions.map((row) => {
                const isRegularTx = !row.isRecurring && !row.isProjectItem;
                const regTx = isRegularTx ? (row as unknown as Transaction) : null;
                const piItem = row.isProjectItem ? (row as unknown as ProjectItem) : null;
                const key = 'virtualId' in row ? String(row.virtualId) : row.id;
                const isIgnored = !!row.ignored;

                if (regTx && isBalanceReconciliation(regTx)) {
                  const isRevenue = regTx.type === 'revenue';
                  return (
                    <TableRow
                      key={key}
                      title={formatDisplayDate(regTx.date)}
                      className={cn(
                        'transition-colors',
                        isRevenue
                          ? 'bg-emerald-100/60 hover:bg-emerald-100/75 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/50'
                          : 'bg-red-100/60 hover:bg-red-100/75 dark:bg-red-950/40 dark:hover:bg-red-950/50'
                      )}
                    >
                      <TableCell colSpan={9} className="py-2 text-center">
                        <div className="flex items-center justify-center gap-2 text-xs">
                          <span
                            className={cn(
                              'font-medium',
                              isRevenue
                                ? 'text-emerald-800/90 dark:text-emerald-300'
                                : 'text-red-800/90 dark:text-red-300'
                            )}
                          >
                            Balance Reconciliation
                          </span>
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              isRevenue
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            )}
                          >
                            {isRevenue ? '+' : '-'}{formatCurrency(regTx.amount, regTx.currency)}
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }

                if (regTx && isNeutralTransfer(regTx, accountById)) {
                  const routeLabel = formatTransferAccounts(regTx, accountById);
                  const hasCustomDesc = regTx.description && regTx.description !== routeLabel;
                  return (
                    <TableRow
                      key={key}
                      title={formatDisplayDate(regTx.date)}
                      className={cn(
                        'transition-colors bg-slate-100/80 hover:bg-slate-100 dark:bg-slate-800/45 dark:hover:bg-slate-800/65',
                        isIgnored && 'opacity-50',
                      )}
                    >
                      <TableCell colSpan={9} className="py-2">
                        <div className="relative flex items-center justify-center">
                          <div className="flex items-center justify-center gap-2 text-xs text-slate-700 dark:text-slate-300 px-16 min-w-0">
                            <ArrowLeftRight className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span className="font-medium truncate">
                              {routeLabel}
                            </span>
                            {hasCustomDesc && (
                              <span className="text-slate-500 dark:text-slate-400 truncate">
                                · {regTx.description}
                              </span>
                            )}
                            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                              {formatCurrency(regTx.amount, regTx.currency)}
                            </span>
                          </div>
                          <div className="absolute right-0 flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                              onClick={() => openEditTx(regTx)}
                              title="Edit transfer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-slate-500 hover:text-destructive dark:text-slate-400 dark:hover:text-destructive"
                              onClick={() => { setTxToDelete(regTx); setDeleteTxDialogOpen(true); }}
                              title="Delete transfer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                }

                const isSelected = regTx ? selectedTxIds.has(regTx.id) : false;
                const selectableIndex = regTx
                  ? visiblePastSelectableRows.findIndex(item => item.id === regTx.id)
                  : -1;

                return (
                  <TableRow
                    key={key}
                    onClick={(e) => {
                      if (!regTx || selectableIndex === -1) return;
                      const target = e.target as HTMLElement;
                      if (target.closest('button, input, [role="button"], [data-radix-collection-item]')) return;
                      handleSelection(e, regTx.id, selectableIndex, visiblePastSelectableRows, false);
                    }}
                    className={cn(
                      'transition-colors',
                      getExpenseRowStatusClasses({
                        paid: regTx ? regTx.paid : piItem ? piItem.paid : true,
                        date: row.date,
                        ignored: isIgnored,
                        justSettled: settledIds.has(regTx?.id ?? piItem?.id ?? key),
                      }),
                      regTx ? 'select-none cursor-pointer' : '',
                      isSelected
                        ? 'bg-primary/10 hover:bg-primary/15'
                        : regTx?.needsReview
                          ? 'bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/30 dark:hover:bg-amber-950/50'
                          : 'hover:bg-muted/30'
                    )}
                  >
                    <TableCell className="w-12 pl-4 pr-1 text-center [&:has([data-slot=checkbox])]:pr-1" onClick={(e) => e.stopPropagation()}>
                      {regTx ? (
                        <Checkbox
                          checked={isSelected}
                          onClick={(e) => handleSelection(e, regTx.id, selectableIndex, visiblePastSelectableRows, true)}
                          aria-label={`Select ${regTx.description}`}
                        />
                      ) : (
                        <span className="text-muted-foreground/30 text-xs select-none">—</span>
                      )}
                    </TableCell>
                    <TableCell className="w-12 text-center" onClick={(e) => e.stopPropagation()}>
                      {regTx ? (
                        <PaidStatusToggle
                          paid={regTx.paid}
                          date={regTx.date}
                          ignored={regTx.ignored}
                          disabled={regTx.ignored}
                          onToggle={() => {
                            triggerIfSettling(regTx.id, regTx.paid);
                            toggleTxPaid(regTx.id);
                          }}
                        />
                      ) : piItem ? (
                        <PaidStatusToggle
                          paid={piItem.paid}
                          date={piItem.date}
                          ignored={piItem.ignored}
                          disabled={piItem.ignored}
                          onToggle={() => {
                            triggerIfSettling(piItem.id, piItem.paid);
                            toggleItemPaid(piItem.id);
                          }}
                        />
                      ) : (
                        <PaidStatusToggle paid={true} disabled />
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-nowrap">{formatDisplayDate(row.date)}</TableCell>
                    <TableCell className="overflow-hidden whitespace-normal">
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          {isIgnored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                          {regTx?.needsReview && (
                            !regTx.paid ? (
                              <span title="Planned transaction overdue (7+ days unpaid)">
                                <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            ) : regTx.source === 'email' ? (
                              <span title="Scraped from email receipt — needs confirmation">
                                <Mail className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            ) : (
                              <span title="Needs verification">
                                <Tag className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              </span>
                            )
                          )}
                          {row.isRecurring && <Repeat className="h-3 w-3 text-muted-foreground shrink-0" />}
                          {regTx?.recurringId && (
                            <span title={`Linked to recurring: ${recurringById.get(regTx.recurringId)?.description ?? 'Recurring'}${regTx.originalDescription ? ` (from "${regTx.originalDescription}")` : ''}`}>
                              <Repeat className="h-3.5 w-3.5 text-primary shrink-0" />
                            </span>
                          )}
                          {row.isProjectItem && <FolderOpen className="h-3 w-3 text-muted-foreground shrink-0" />}
                          <ExpenseDescription
                            description={row.description}
                            originalDescription={regTx?.originalDescription ?? piItem?.originalDescription}
                            paid={regTx ? regTx.paid : piItem ? piItem.paid : true}
                            ignored={isIgnored}
                          />
                        </div>
                        {regTx && futureMatchByTxId.get(regTx.id) && (
                          <FutureMatchBanner
                            match={futureMatchByTxId.get(regTx.id)!}
                            onMerge={() => {
                              setMergeFutureTx(regTx);
                              setMergeFutureInitialId(futureMatchByTxId.get(regTx.id)!.transaction.id);
                              setMergeFutureOpen(true);
                            }}
                            onDismiss={() => dismissFutureMatch(regTx.id)}
                          />
                        )}
                        {regTx && recurringMatchByTxId.get(regTx.id) && (
                          <RecurringMatchBanner
                            match={recurringMatchByTxId.get(regTx.id)!}
                            onLink={() => {
                              setLinkRecurringTx(regTx);
                              setLinkRecurringInitialRuleId(recurringMatchByTxId.get(regTx.id)!.recurring.id);
                              setLinkRecurringOpen(true);
                            }}
                            onDismiss={() => dismissRecurringMatch(regTx.id)}
                          />
                        )}
                        {regTx && projectItemMatchByTxId.get(regTx.id) && (
                          <ProjectItemMatchBanner
                            match={projectItemMatchByTxId.get(regTx.id)!}
                            onMerge={() => handleMergeProjectItem(regTx, projectItemMatchByTxId.get(regTx.id)!)}
                            onDismiss={() => dismissProjectItemMatch(regTx.id)}
                          />
                        )}
                        {regTx && projectSuggestionByTxId.get(regTx.id) && (
                          <ProjectSuggestionBanner
                            suggestion={projectSuggestionByTxId.get(regTx.id)!}
                            onApply={(projectId, estimateBudgetId) =>
                              handleApplyProjectSuggestion(regTx, projectId, estimateBudgetId)
                            }
                            onDismiss={() => dismissProjectSuggestion(regTx.id)}
                          />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="overflow-hidden" onClick={(e) => e.stopPropagation()}>
                      {regTx ? (
                        <CategoryCell
                          category={regTx.category}
                          projectId={regTx.projectId}
                          estimateBudgetId={regTx.estimateBudgetId}
                          description={regTx.description}
                          onSelect={(cat) => handleCategorySelectForTx(regTx, cat)}
                          onLinkToProject={(projId, catName, estId) => handleLinkToProjectForTx(regTx, projId, catName, estId)}
                          existingCategories={existingCategories}
                          disabled={regTx.ignored}
                          isMultiSelected={isSelected && selectedTxIds.size > 1}
                          selectedCount={selectedTxIds.size}
                        />
                      ) : (
                        <CategoryCell
                          category={'category' in row ? (row.category as string | undefined) : undefined}
                          onSelect={() => {}}
                          disabled={true}
                        />
                      )}
                    </TableCell>
                    <TableCell className="overflow-hidden" onClick={(e) => e.stopPropagation()}>
                      {regTx ? (
                        <ProjectCell
                          projectId={regTx.projectId}
                          estimateBudgetId={regTx.estimateBudgetId}
                          projects={projects}
                          projectItems={projectItems}
                          onSelect={(projId, estId) => handleProjectSelectForTx(regTx, projId, estId)}
                          onCreateProject={(name) => addProject({ name })}
                          disabled={regTx.ignored}
                          isMultiSelected={isSelected && selectedTxIds.size > 1}
                          selectedCount={selectedTxIds.size}
                        />
                      ) : (
                        <ProjectCell
                          projectId={row.projectId}
                          estimateBudgetId={'parentEstimateId' in row ? (row.parentEstimateId as string | undefined) : undefined}
                          projects={projects}
                          projectItems={projectItems}
                          onSelect={() => {}}
                          disabled={true}
                        />
                      )}
                    </TableCell>
                    <TableCell className="overflow-hidden" onClick={(e) => e.stopPropagation()}>
                      <TypeAccountCell
                        type={row.type}
                        accountId={regTx?.accountId || ('accountId' in row ? (row.accountId as string | undefined) : undefined)}
                        toAccountId={regTx?.toAccountId || ('toAccountId' in row ? (row.toAccountId as string | undefined) : undefined)}
                        description={row.description}
                        accounts={accounts}
                        onSelectAccount={regTx ? (accId) => handleAccountSelectForTx(regTx, accId) : undefined}
                        disabled={!regTx || isIgnored}
                        isMultiSelected={isSelected && selectedTxIds.size > 1}
                        selectedCount={selectedTxIds.size}
                      />
                    </TableCell>
                    {(() => {
                      const eff = getEffectiveCashflowType(
                        {
                          type: row.type,
                          accountId: regTx?.accountId || ('accountId' in row ? (row.accountId as string | undefined) : undefined),
                          toAccountId: regTx?.toAccountId || ('toAccountId' in row ? (row.toAccountId as string | undefined) : undefined),
                        },
                        accountById,
                      );
                      const color = eff === 'revenue' ? 'text-green-600' : eff === 'investment' ? 'text-yellow-600' : eff === null ? 'text-muted-foreground' : 'text-red-600';
                      const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '-';
                      const rowPaid = regTx ? regTx.paid : piItem ? piItem.paid : true;
                      return (
                        <TableCell className="text-right font-medium whitespace-nowrap">
                          <span className={getExpenseAmountClasses({ paid: rowPaid, ignored: isIgnored, colorClass: color })}>
                            {prefix}{formatCurrency(row.amount, row.currency)}
                          </span>
                        </TableCell>
                      );
                    })()}
                    <TableCell className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {regTx ? (
                        <>
                          {regTx.needsReview ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => confirmTx(regTx.id)}
                              title="Confirm transaction"
                              className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                          ) : (
                            <Button variant="ghost" size="icon" onClick={() => toggleTxIgnored(regTx.id, false)} title={regTx.ignored ? "Unhide" : "Hide from calculations"}>
                              {regTx.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setLinkRecurringTx(regTx); setLinkRecurringOpen(true); }}
                            title={regTx.recurringId ? `Linked to: ${recurringById.get(regTx.recurringId)?.description ?? 'Recurring'} (click to manage)` : 'Make recurring or link to existing'}
                            className={regTx.recurringId ? 'text-primary' : ''}
                          >
                            <Repeat className="h-4 w-4" />
                          </Button>
                          {regTx.needsReview && hasMergeCandidates && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setMergeFutureTx(regTx);
                                setMergeFutureInitialId(futureMatchByTxId.get(regTx.id)?.transaction.id);
                                setMergeFutureOpen(true);
                              }}
                              title={futureMatchByTxId.get(regTx.id) ? `Merge with "${futureMatchByTxId.get(regTx.id)!.transaction.description}"` : 'Merge with a planned or existing transaction'}
                              className={futureMatchByTxId.get(regTx.id) ? 'text-indigo-600 dark:text-indigo-400' : ''}
                            >
                              <GitMerge className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" onClick={() => openEditTx(regTx)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => { setTxToDelete(regTx); setDeleteTxDialogOpen(true); }}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </>
                      ) : piItem ? (
                        <>
                          <Button variant="ghost" size="icon" onClick={() => toggleTxIgnored(piItem.id, true)} title={piItem.ignored ? "Unhide" : "Hide from calculations"}>
                            {piItem.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEditProjectItem(piItem)} title="Edit Date">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <span className="text-xs text-muted-foreground ml-2">Project</span>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground mr-2">Auto-generated</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {filteredPastTransactions.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <p>
                        {pastTransactions.length === 0
                          ? 'No past transactions yet.'
                          : 'No transactions found for the selected date range.'}
                      </p>
                      {pastTransactions.length > 0 && pastFilterPreset !== 'all' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPastFilterPreset('all');
                            setCustomFrom('');
                            setCustomTo('');
                          }}
                          className="text-xs mt-1"
                        >
                          Clear filter
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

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
              {rtForm.isEstimate && <Calculator className="h-4 w-4 text-sky-600 dark:text-sky-400" />}
              {rtForm.isEstimate
                ? (editingRt ? 'Edit Estimate' : 'Add Estimate')
                : (editingRt ? 'Edit Recurring Transaction' : 'Add Recurring Transaction')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {rtForm.isEstimate && (
              <div className="rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/80 dark:bg-sky-950/40 px-3 py-2 text-xs text-sky-900/85 dark:text-sky-200/85">
                Used only as a daily-prorated reference for future projections. It will never generate past transactions.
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
                <div className="rounded-lg border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/35 px-3 py-2 flex items-center justify-between text-xs text-sky-900 dark:text-sky-200 tabular-nums">
                  <span className="text-sky-800/75 dark:text-sky-300/75">Daily reference</span>
                  <span className="font-semibold">
                    {formatCurrency(daily, rtForm.currency)} / day
                    <span className="font-normal text-sky-800/70 dark:text-sky-300/70 ml-1.5">
                      ({formatCurrency(monthly, rtForm.currency)} / 30d)
                    </span>
                  </span>
                </div>
              );
            })()}
            {rtForm.isEstimate && (
              <label
                htmlFor="rt-ignore-project-days"
                className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/30 px-3 py-2.5 cursor-pointer select-none"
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
                <div className="space-y-2 rounded-md border p-3 bg-muted/20">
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
