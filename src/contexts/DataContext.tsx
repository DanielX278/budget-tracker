/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react';
import type {
  Account, Project, ProjectItem, Transaction, RecurringTransaction,
  Currency, CurrencyDisplayMode, CurrencyMode, TransactionType, RecurrenceFrequency, Category,
} from '@/lib/types';
import {
  initDB, persistDB, generateId, reloadDatabaseFromIDB, replaceDatabaseBytes,
  getAllAccounts, insertAccount, updateAccountRow, deleteAccountRow,
  getAllProjects, insertProject, updateProjectRow, deleteProjectRow,
  getAllProjectItems, insertProjectItem, updateProjectItemRow, deleteProjectItemRow,
  getAllTransactions, insertTransaction, updateTransactionRow, deleteTransactionRow,
  getAllRecurringTransactions, insertRecurringTransaction, updateRecurringTransactionRow, deleteRecurringTransactionRow,
  getAllCategories, insertCategory, updateCategoryRow, deleteCategoryRow, renameCategoryInTransactions, clearCategoryInTransactions,
} from '@/lib/database';
import {
  getBaseCurrency, setBaseCurrency as persistBaseCurrency,
  getCurrencyMode, setCurrencyMode as persistCurrencyMode,
  getCurrencyDisplayMode, setCurrencyDisplayMode as persistCurrencyDisplayMode,
  resetCurrencyDisplayModeCache,
  fetchLiveRates,
  convertCurrency,
} from '@/lib/currency-service';
import { applyBackupBundle, wipeAllLocalData } from '@/lib/backup';
import { findOverdueUnpaidTransactionIds } from '@/lib/future-matcher';
import { resolveLatestReconciliationAt } from '@/lib/pairingStorage';
import {
  getStoredReviewLayout,
  setStoredReviewLayout,
  getStoredReviewSecondaryActionPlacement,
  setStoredReviewSecondaryActionPlacement,
  getStoredReviewPrimaryButtonStyle,
  setStoredReviewPrimaryButtonStyle,
  getStoredReviewPrimaryButtonIcon,
  setStoredReviewPrimaryButtonIcon,
  getStoredReviewRules,
  setStoredReviewRules,
  type ReviewLayout,
  type ReviewSecondaryActionPlacement,
  type ReviewPrimaryButtonStyle,
  type ReviewPrimaryButtonIcon,
  type ReviewRulesConfig,
} from '@/lib/review-reasons';

const SYNC_CHANNEL_NAME = 'budgetTracker_db_sync';
const LAST_RECONCILIATION_AT_KEY = 'budgetTracker_lastReconciliationAt';

// ─── Context type ────────────────────────────────────────────────────

interface DataContextType {
  loading: boolean;

  baseCurrency: Currency;
  setBaseCurrency: (currency: Currency) => void;
  currencyMode: CurrencyMode;
  setCurrencyMode: (mode: CurrencyMode) => void;
  currencyDisplayMode: CurrencyDisplayMode;
  setCurrencyDisplayMode: (mode: CurrencyDisplayMode) => void;
  ratesVersion: number;

  projectionMonths: number;
  setProjectionMonths: (months: number) => void;
  projectionDate: string | null;
  setProjectionDate: (date: string | null) => void;

  projectCategoriesEnabled: boolean;
  setProjectCategoriesEnabled: (enabled: boolean) => void;

  projectsForecastMode: 'switch' | 'stages';
  setProjectsForecastMode: (mode: 'switch' | 'stages') => void;

  overbudgetHeaderStyle: 'total' | 'budget-plus-over';
  setOverbudgetHeaderStyle: (style: 'total' | 'budget-plus-over') => void;

  transactionsLayout: 'feed' | 'table';
  setTransactionsLayout: (layout: 'feed' | 'table') => void;

  dashboardForecastLayout: 'math-flow' | 'result-first' | 'split-top';
  setDashboardForecastLayout: (layout: 'math-flow' | 'result-first' | 'split-top') => void;
  dashboardSeparateCurrentCash: boolean;
  setDashboardSeparateCurrentCash: (separate: boolean) => void;

  reviewLayout: ReviewLayout;
  setReviewLayout: (layout: ReviewLayout) => void;
  reviewSecondaryActionPlacement: ReviewSecondaryActionPlacement;
  setReviewSecondaryActionPlacement: (placement: ReviewSecondaryActionPlacement) => void;
  reviewPrimaryButtonStyle: ReviewPrimaryButtonStyle;
  setReviewPrimaryButtonStyle: (style: ReviewPrimaryButtonStyle) => void;
  reviewPrimaryButtonIcon: ReviewPrimaryButtonIcon;
  setReviewPrimaryButtonIcon: (icon: ReviewPrimaryButtonIcon) => void;

  reviewRules: ReviewRulesConfig;
  setReviewRules: (next: ReviewRulesConfig) => void;

  showOnboarding: boolean;
  completeOnboarding: () => void;
  openOnboarding: () => void;

  restoreFromBackup: (jsonText: string) => Promise<void>;
  restoreFromSqliteBytes: (bytes: Uint8Array) => Promise<void>;
  resetAllLocalData: () => Promise<void>;

  accounts: Account[];
  addAccount: (account: Omit<Account, 'id'>) => void;
  updateAccount: (account: Account) => void;
  deleteAccount: (id: string) => void;

  projects: Project[];
  addProject: (project: Omit<Project, 'id'>) => string;
  updateProject: (project: Project) => void;
  deleteProject: (id: string) => void;

  projectItems: ProjectItem[];
  addProjectItem: (item: Omit<ProjectItem, 'id'>) => void;
  updateProjectItem: (item: ProjectItem) => void;
  deleteProjectItem: (id: string) => void;
  mergeTransactionWithProjectItem: (
    txId: string,
    projectItemId: string,
    options?: { useItemName?: boolean; useItemAmount?: boolean },
  ) => void;

  transactions: Transaction[];
  addTransaction: (transaction: Omit<Transaction, 'id'>) => string;
  updateTransaction: (transaction: Transaction) => void;
  updateTransactionsBatch: (ids: string[], updates: Partial<Omit<Transaction, 'id'>>) => void;
  deleteTransaction: (id: string) => void;
  deleteTransactionsBatch: (ids: string[]) => void;

  recurringTransactions: RecurringTransaction[];
  addRecurringTransaction: (transaction: Omit<RecurringTransaction, 'id'>) => string;
  updateRecurringTransaction: (transaction: RecurringTransaction) => void;
  deleteRecurringTransaction: (id: string) => void;

  categories: Category[];
  addCategory: (category: Omit<Category, 'id'>) => string;
  updateCategory: (id: string, updates: Partial<Omit<Category, 'id'>>) => void;
  deleteCategory: (id: string) => void;

  reconcileAllPaid: () => void;
  lastReconciliationAt: string | null;
}

const DataContext = createContext<DataContextType | null>(null);

export function useData(): DataContextType {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used within a DataProvider');
  return context;
}

// ─── Row ↔ Model converters ──────────────────────────────────────────

function rowToCategory(row: ReturnType<typeof getAllCategories>[0]): Category {
  return { id: row.id, name: row.name, color: row.color, icon: row.icon };
}
function rowToAccount(row: ReturnType<typeof getAllAccounts>[0]): Account {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency as Currency,
    balance: row.balance,
    excludeFromProjection: !!row.excludeFromProjection,
  };
}
function rowToProject(row: ReturnType<typeof getAllProjects>[0]): Project {
  return {
    id: row.id,
    name: row.name,
    archived: !!row.archived,
    archivedAt: row.archivedAt ?? undefined,
    ignored: !!row.ignored,
    startDate: row.startDate ?? undefined,
    endDate: row.endDate ?? undefined,
    emergencyPercent: row.emergencyPercent != null && row.emergencyPercent > 0 ? row.emergencyPercent : undefined,
    budgetBaseline: row.budgetBaseline != null ? row.budgetBaseline : undefined,
    budgetBaselineCurrency: (row.budgetBaselineCurrency as Currency) ?? undefined,
    budgetLockedAt: row.budgetLockedAt ?? undefined,
    defaultCurrency: (row.defaultCurrency as Currency) ?? undefined,
    skippedEstimateIds: parseMatchAliases(row.skippedEstimateIds),
  };
}
function rowToProjectItem(row: ReturnType<typeof getAllProjectItems>[0]): ProjectItem {
  return {
    id: row.id, projectId: row.projectId, description: row.description,
    amount: row.amount, currency: row.currency as Currency,
    type: (row.type as TransactionType) || 'expense', paid: !!row.paid,
    paidDate: row.paidDate ?? undefined,
    date: row.date ?? undefined,
    ignored: !!row.ignored, reconciled: !!row.reconciled,
    linkedTransactionId: row.linkedTransactionId ?? undefined,
    isEstimate: !!row.isEstimate,
    isEmergency: !!row.isEmergency,
    excludeFromEmergency: !!row.excludeFromEmergency,
    closed: !!row.closed,
    parentEstimateId: row.parentEstimateId ?? undefined,
    amountFormula: row.amountFormula ?? undefined,
    category: row.category ?? undefined,
    accountId: row.accountId ?? undefined,
    originalDescription: row.originalDescription ?? undefined,
  };
}
function projectItemToRow(item: ProjectItem) {
  return {
    id: item.id,
    projectId: item.projectId,
    description: item.description,
    amount: item.amount,
    currency: item.currency,
    type: item.type,
    paid: item.paid ? 1 : 0,
    paidDate: item.paidDate ?? null,
    date: item.date ?? null,
    ignored: item.ignored ? 1 : 0,
    reconciled: item.reconciled ? 1 : 0,
    linkedTransactionId: item.linkedTransactionId ?? null,
    isEstimate: item.isEstimate ? 1 : 0,
    isEmergency: item.isEmergency ? 1 : 0,
    excludeFromEmergency: item.excludeFromEmergency ? 1 : 0,
    closed: item.closed ? 1 : 0,
    parentEstimateId: item.parentEstimateId ?? null,
    amountFormula: item.amountFormula ?? null,
    category: item.category ?? null,
    accountId: item.accountId ?? null,
    originalDescription: item.originalDescription ?? null,
  };
}
function parseMatchAliases(raw?: string | null): string[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.map(x => String(x).trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : undefined;
    }
  } catch {
    // ignore malformed JSON
  }
  return undefined;
}

function serializeMatchAliases(aliases?: string[]): string | null {
  if (!aliases || aliases.length === 0) return null;
  const cleaned = Array.from(new Set(aliases.map(a => a.trim()).filter(Boolean)));
  return cleaned.length > 0 ? JSON.stringify(cleaned) : null;
}

function rowToTransaction(row: ReturnType<typeof getAllTransactions>[0]): Transaction {
  return {
    id: row.id, description: row.description, amount: row.amount,
    currency: row.currency as Currency, type: row.type as TransactionType,
    date: row.date, paid: !!row.paid, category: row.category ?? undefined,
    projectId: row.projectId ?? undefined,
    estimateBudgetId: row.estimateBudgetId ?? undefined,
    ignored: !!row.ignored, reconciled: !!row.reconciled,
    source: (row.source as 'manual' | 'todoist' | 'email' | 'phone' | 'folder') || 'manual',
    accountId: row.accountId ?? undefined,
    toAccountId: row.toAccountId ?? undefined,
    needsReview: !!row.needsReview,
    createdAt: row.createdAt ?? undefined,
    recurringId: row.recurringId ?? undefined,
    originalDescription: row.originalDescription ?? undefined,
    matchAliases: parseMatchAliases(row.matchAliases),
    variableAmount: !!row.variableAmount,
  };
}
function rowToRecurringTransaction(row: ReturnType<typeof getAllRecurringTransactions>[0]): RecurringTransaction {
  return {
    id: row.id, description: row.description, amount: row.amount,
    currency: row.currency as Currency, type: row.type as TransactionType,
    frequency: row.frequency as RecurrenceFrequency, startDate: row.startDate,
    anchorDate: row.anchorDate ?? undefined,
    endDate: row.endDate ?? undefined, category: row.category ?? undefined,
    projectId: row.projectId ?? undefined,
    estimateBudgetId: row.estimateBudgetId ?? undefined,
    ignored: !!row.ignored,
    accountId: row.accountId ?? undefined,
    toAccountId: row.toAccountId ?? undefined,
    matchAliases: parseMatchAliases(row.matchAliases),
    variableAmount: !!row.variableAmount,
    isEstimate: !!row.isEstimate,
    ignoreDuringProjectDays: !!row.ignoreDuringProjectDays,
  };
}

function readStoredProjectionMonths(): number {
  try {
    const stored = localStorage.getItem('budgetTracker_projectionMonths');
    if (stored) return parseInt(stored, 10) || 6;
  } catch { /* ignore */ }
  return 6;
}

function readStoredProjectionDate(): string | null {
  try {
    return localStorage.getItem('budgetTracker_projectionDate') || null;
  } catch { /* ignore */ }
  return null;
}

function readStoredProjectCategoriesEnabled(): boolean {
  try {
    const stored = localStorage.getItem('budgetTracker_projectCategoriesEnabled');
    if (stored === 'false') return false;
    if (stored === 'true') return true;
  } catch { /* ignore */ }
  return true;
}

function readStoredProjectsForecastMode(): 'switch' | 'stages' {
  try {
    const stored = localStorage.getItem('budgetTracker_projectsForecastMode');
    if (stored === 'switch' || stored === 'stages') return stored;
  } catch { /* ignore */ }
  return 'switch';
}

function readStoredOverbudgetHeaderStyle(): 'total' | 'budget-plus-over' {
  try {
    const stored = localStorage.getItem('budgetTracker_overbudgetHeaderStyle');
    if (stored === 'total' || stored === 'budget-plus-over') return stored;
  } catch { /* ignore */ }
  return 'budget-plus-over';
}

function readStoredTransactionsLayout(): 'feed' | 'table' {
  try {
    const stored = localStorage.getItem('budgetTracker_transactionsLayout');
    if (stored === 'table' || stored === 'feed') return stored;
  } catch { /* ignore */ }
  return 'feed';
}

function readStoredDashboardForecastLayout(): 'math-flow' | 'result-first' | 'split-top' {
  try {
    const stored = localStorage.getItem('budgetTracker_dashboardForecastLayout');
    if (stored === 'math-flow' || stored === 'result-first' || stored === 'split-top') return stored;
  } catch { /* ignore */ }
  return 'result-first';
}

function readStoredDashboardSeparateCurrentCash(): boolean {
  try {
    const stored = localStorage.getItem('budgetTracker_dashboardSeparateCurrentCash');
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch { /* ignore */ }
  return true;
}

function readStoredLastReconciliationAt(): string | null {
  try {
    const stored = localStorage.getItem(LAST_RECONCILIATION_AT_KEY);
    if (stored && Number.isFinite(Date.parse(stored))) return stored;
  } catch { /* ignore */ }
  return null;
}

// ─── Provider ────────────────────────────────────────────────────────

export function DataProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectItems, setProjectItems] = useState<ProjectItem[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [baseCurrency, setBaseCurrencyState] = useState<Currency>(getBaseCurrency);
  const [currencyMode, setCurrencyModeState] = useState<CurrencyMode>(getCurrencyMode);
  const [currencyDisplayMode, setCurrencyDisplayModeState] = useState<CurrencyDisplayMode>(getCurrencyDisplayMode);
  const [ratesVersion, setRatesVersion] = useState(0);
  const [projectionMonths, setProjectionMonthsState] = useState<number>(readStoredProjectionMonths);
  const [projectionDate, setProjectionDateState] = useState<string | null>(readStoredProjectionDate);
  const [projectCategoriesEnabled, setProjectCategoriesEnabledState] = useState<boolean>(readStoredProjectCategoriesEnabled);
  const [projectsForecastMode, setProjectsForecastModeState] = useState<'switch' | 'stages'>(readStoredProjectsForecastMode);
  const [overbudgetHeaderStyle, setOverbudgetHeaderStyleState] = useState<'total' | 'budget-plus-over'>(readStoredOverbudgetHeaderStyle);
  const [transactionsLayout, setTransactionsLayoutState] = useState<'feed' | 'table'>(readStoredTransactionsLayout);
  const [dashboardForecastLayout, setDashboardForecastLayoutState] = useState<'math-flow' | 'result-first' | 'split-top'>(readStoredDashboardForecastLayout);
  const [dashboardSeparateCurrentCash, setDashboardSeparateCurrentCashState] = useState<boolean>(readStoredDashboardSeparateCurrentCash);
  const [reviewLayout, setReviewLayoutState] = useState<ReviewLayout>(getStoredReviewLayout);
  const [reviewSecondaryActionPlacement, setReviewSecondaryActionPlacementState] = useState<ReviewSecondaryActionPlacement>(
    getStoredReviewSecondaryActionPlacement,
  );
  const [reviewPrimaryButtonStyle, setReviewPrimaryButtonStyleState] = useState<ReviewPrimaryButtonStyle>(
    getStoredReviewPrimaryButtonStyle,
  );
  const [reviewPrimaryButtonIcon, setReviewPrimaryButtonIconState] = useState<ReviewPrimaryButtonIcon>(
    getStoredReviewPrimaryButtonIcon,
  );
  const [reviewRules, setReviewRulesState] = useState<ReviewRulesConfig>(getStoredReviewRules);
  const [storedLastReconciliationAt, setStoredLastReconciliationAt] = useState<string | null>(readStoredLastReconciliationAt);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const lastReconciliationAt = useMemo(
    () => resolveLatestReconciliationAt(storedLastReconciliationAt, transactions),
    [storedLastReconciliationAt, transactions],
  );

  // Refs keep synchronous access to latest arrays so SQL writes never run inside React state updaters
  const accountsRef = useRef<Account[]>(accounts);
  const projectsRef = useRef<Project[]>(projects);
  const projectItemsRef = useRef<ProjectItem[]>(projectItems);
  const transactionsRef = useRef<Transaction[]>(transactions);
  const recurringRef = useRef<RecurringTransaction[]>(recurringTransactions);
  const categoriesRef = useRef<Category[]>(categories);

  useEffect(() => {
    accountsRef.current = accounts;
    projectsRef.current = projects;
    projectItemsRef.current = projectItems;
    transactionsRef.current = transactions;
    recurringRef.current = recurringTransactions;
    categoriesRef.current = categories;
  }, [accounts, projects, projectItems, transactions, recurringTransactions, categories]);

  const tabIdRef = useRef<string>(generateId());
  const channelRef = useRef<BroadcastChannel | null>(null);

  const loadAllFromDB = useCallback(() => {
    const acc = getAllAccounts().map(rowToAccount);
    const proj = getAllProjects().map(rowToProject);
    const pi = getAllProjectItems().map(rowToProjectItem);
    const txs = getAllTransactions().map(rowToTransaction);
    const rts = getAllRecurringTransactions().map(rowToRecurringTransaction);
    const cats = getAllCategories().map(rowToCategory);

    accountsRef.current = acc;
    projectsRef.current = proj;
    projectItemsRef.current = pi;
    transactionsRef.current = txs;
    recurringRef.current = rts;
    categoriesRef.current = cats;

    setAccounts(acc);
    setProjects(proj);
    setProjectItems(pi);
    setTransactions(txs);
    setRecurringTransactions(rts);
    setCategories(cats);

    return { acc, proj, pi, txs, rts, cats };
  }, []);

  const persistAndBroadcast = useCallback(() => {
    void persistDB().then(() => {
      try {
        channelRef.current?.postMessage({ senderId: tabIdRef.current });
      } catch {
        // ignore
      }
    });
  }, []);

  // Adjust stored account balances when unreconciled, post-reconciliation paid transactions
  // are added, deleted, or modified (e.g. changing associated account, amount, type, paid, or ignored).
  const applyAccountBalanceChanges = useCallback((
    pairs: Array<{ prev?: Transaction; next?: Transaction }>,
  ) => {
    if (pairs.length === 0) return;

    const lastReconciliationDate = transactionsRef.current
      .filter(t => (t.description === 'Mise à jour' || t.description === 'Balance Reconciliation') && t.category === 'Adjustment')
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date || null;

    const ignoredProjectIds = new Set(projectsRef.current.filter(p => p.ignored).map(p => p.id));
    const ignoredEstimateIds = new Set(
      projectItemsRef.current
        .filter(item => item.isEstimate && (item.ignored || ignoredProjectIds.has(item.projectId)))
        .map(item => item.id),
    );

    const isTxIgnored = (tx: Transaction): boolean =>
      Boolean(
        tx.ignored ||
        (tx.projectId && ignoredProjectIds.has(tx.projectId)) ||
        (tx.estimateBudgetId && ignoredEstimateIds.has(tx.estimateBudgetId)),
      );

    const isEffectivelyReconciled = (tx: Transaction): boolean => {
      if (tx.reconciled) return true;
      if (lastReconciliationDate && tx.date && tx.date < lastReconciliationDate) return true;
      return false;
    };

    const isActiveOnAccount = (tx: Transaction): boolean =>
      Boolean(
        tx.paid &&
        (tx.accountId || ((tx.type === 'transfer' || tx.type === 'investment') && tx.toAccountId)) &&
        !isTxIgnored(tx) &&
        !isEffectivelyReconciled(tx),
      );

    const accountById = new Map(accountsRef.current.map(a => [a.id, a]));
    const deltas = new Map<string, number>();

    const addDelta = (accountId: string, delta: number) => {
      deltas.set(accountId, (deltas.get(accountId) ?? 0) + delta);
    };

    for (const { prev, next } of pairs) {
      const prevActive = prev ? isActiveOnAccount(prev) : false;
      const nextActive = next ? isActiveOnAccount(next) : false;

      if (
        prevActive &&
        nextActive &&
        prev &&
        next &&
        prev.accountId === next.accountId &&
        prev.toAccountId === next.toAccountId &&
        prev.amount === next.amount &&
        prev.currency === next.currency &&
        prev.type === next.type
      ) {
        continue;
      }

      if (prevActive && prev) {
        if (prev.type === 'transfer' || prev.type === 'investment') {
          if (prev.accountId) {
            const fromAcc = accountById.get(prev.accountId);
            if (fromAcc) {
              addDelta(fromAcc.id, convertCurrency(prev.amount, prev.currency, fromAcc.currency));
            }
          }
          if (prev.toAccountId) {
            const toAcc = accountById.get(prev.toAccountId);
            if (toAcc) {
              addDelta(toAcc.id, -convertCurrency(prev.amount, prev.currency, toAcc.currency));
            }
          }
        } else if (prev.accountId) {
          const prevAcc = accountById.get(prev.accountId);
          if (prevAcc) {
            const converted = convertCurrency(prev.amount, prev.currency, prevAcc.currency);
            const signed = prev.type === 'revenue' ? converted : -converted;
            addDelta(prevAcc.id, -signed);
          }
        }
      }

      if (nextActive && next) {
        if (next.type === 'transfer' || next.type === 'investment') {
          if (next.accountId) {
            const fromAcc = accountById.get(next.accountId);
            if (fromAcc) {
              addDelta(fromAcc.id, -convertCurrency(next.amount, next.currency, fromAcc.currency));
            }
          }
          if (next.toAccountId) {
            const toAcc = accountById.get(next.toAccountId);
            if (toAcc) {
              addDelta(toAcc.id, convertCurrency(next.amount, next.currency, toAcc.currency));
            }
          }
        } else if (next.accountId) {
          const nextAcc = accountById.get(next.accountId);
          if (nextAcc) {
            const converted = convertCurrency(next.amount, next.currency, nextAcc.currency);
            const signed = next.type === 'revenue' ? converted : -converted;
            addDelta(nextAcc.id, signed);
          }
        }
      }
    }

    if (deltas.size === 0) return;

    let anyChanged = false;
    const nextAccounts = accountsRef.current.map(acc => {
      const delta = deltas.get(acc.id);
      if (!delta || Math.abs(delta) < 1e-9) return acc;
      anyChanged = true;
      const updated: Account = {
        ...acc,
        balance: Math.round((acc.balance + delta) * 100) / 100,
      };
      updateAccountRow({
        id: updated.id,
        name: updated.name,
        currency: updated.currency,
        balance: updated.balance,
        excludeFromProjection: updated.excludeFromProjection ? 1 : 0,
      });
      return updated;
    });

    if (anyChanged) {
      accountsRef.current = nextAccounts;
      setAccounts(nextAccounts);
    }
  }, []);

  // Multi-tab BroadcastChannel listener
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ senderId?: string }>) => {
      if (event.data?.senderId && event.data.senderId !== tabIdRef.current) {
        void reloadDatabaseFromIDB().then(() => {
          loadAllFromDB();
          setBaseCurrencyState(getBaseCurrency());
          setCurrencyModeState(getCurrencyMode());
          resetCurrencyDisplayModeCache();
          setCurrencyDisplayModeState(getCurrencyDisplayMode());
          setProjectionMonthsState(readStoredProjectionMonths());
          setProjectionDateState(readStoredProjectionDate());
          setRatesVersion(v => v + 1);
        });
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [loadAllFromDB]);

  // Initialize database and load data
  useEffect(() => {
    initDB().then(() => {
      const { acc, proj, txs, rts } = loadAllFromDB();

      // Flag any planned transactions that have gone unpaid for 7+ days into Unverified
      const overdueIds = findOverdueUnpaidTransactionIds(txs);
      if (overdueIds.length > 0) {
        const overdueSet = new Set(overdueIds);
        const flaggedTxs = txs.map(t => (overdueSet.has(t.id) ? { ...t, needsReview: true } : t));
        for (const t of flaggedTxs) {
          if (!overdueSet.has(t.id)) continue;
          updateTransactionRow({
            id: t.id,
            description: t.description,
            amount: t.amount,
            currency: t.currency,
            type: t.type,
            date: t.date,
            paid: t.paid ? 1 : 0,
            category: t.category ?? null,
            projectId: t.projectId ?? null,
            estimateBudgetId: t.estimateBudgetId ?? null,
            ignored: t.ignored ? 1 : 0,
            reconciled: t.reconciled ? 1 : 0,
            source: t.source || 'manual',
            accountId: t.accountId ?? null,
            toAccountId: t.toAccountId ?? null,
            needsReview: 1,
            createdAt: t.createdAt ?? null,
            recurringId: t.recurringId ?? null,
            originalDescription: t.originalDescription ?? null,
          });
        }
        transactionsRef.current = flaggedTxs;
        setTransactions(flaggedTxs);
        persistAndBroadcast();
      }

      // Strictly protect existing users from ever seeing onboarding or losing CHF default
      const hasData = acc.length > 0 || txs.length > 0 || proj.length > 0 || rts.length > 0;
      const hasLegacySettings = Boolean(
        localStorage.getItem('budgetTracker_currencyMode') ||
        localStorage.getItem('budgetTracker_todoistToken') ||
        localStorage.getItem('budgetTracker_keywordMap') ||
        localStorage.getItem('budgetTracker_projectionMonths')
      );

      if (hasData || hasLegacySettings) {
        localStorage.setItem('budgetTracker_onboardingComplete', 'true');
        if (!localStorage.getItem('budgetTracker_baseCurrency')) {
          persistBaseCurrency('CHF');
          setBaseCurrencyState('CHF');
        }
        setShowOnboarding(false);
      } else if (localStorage.getItem('budgetTracker_onboardingComplete') !== 'true') {
        setShowOnboarding(true);
      }

      setLoading(false);
    }).catch((err) => {
      console.error('Failed to initialize database:', err);
      setLoading(false);
    });
  }, [loadAllFromDB, persistAndBroadcast]);

  // Fetch live exchange rates whenever live mode is active or base currency changes
  useEffect(() => {
    if (currencyMode === 'live') {
      void fetchLiveRates(baseCurrency).then(() => {
        setRatesVersion(v => v + 1);
      });
    }
  }, [currencyMode, baseCurrency]);

  const setBaseCurrency = useCallback((currency: Currency) => {
    persistBaseCurrency(currency);
    setBaseCurrencyState(currency);
    setRatesVersion(v => v + 1);
  }, []);

  const setCurrencyMode = useCallback((mode: CurrencyMode) => {
    persistCurrencyMode(mode);
    setCurrencyModeState(mode);
    setRatesVersion(v => v + 1);
  }, []);

  const setCurrencyDisplayMode = useCallback((mode: CurrencyDisplayMode) => {
    persistCurrencyDisplayMode(mode);
    setCurrencyDisplayModeState(mode);
    setRatesVersion(v => v + 1);
  }, []);

  const setProjectionMonths = useCallback((months: number) => {
    setProjectionMonthsState(months);
    setProjectionDateState(null);
    try {
      localStorage.setItem('budgetTracker_projectionMonths', months.toString());
      localStorage.removeItem('budgetTracker_projectionDate');
    } catch { /* ignore */ }
  }, []);

  const setProjectionDate = useCallback((date: string | null) => {
    const clean = date || null;
    setProjectionDateState(clean);
    try {
      if (clean) {
        localStorage.setItem('budgetTracker_projectionDate', clean);
      } else {
        localStorage.removeItem('budgetTracker_projectionDate');
      }
    } catch { /* ignore */ }
  }, []);

  const setProjectCategoriesEnabled = useCallback((enabled: boolean) => {
    setProjectCategoriesEnabledState(enabled);
    try {
      localStorage.setItem('budgetTracker_projectCategoriesEnabled', enabled ? 'true' : 'false');
    } catch { /* ignore */ }
  }, []);

  const setProjectsForecastMode = useCallback((mode: 'switch' | 'stages') => {
    setProjectsForecastModeState(mode);
    try {
      localStorage.setItem('budgetTracker_projectsForecastMode', mode);
    } catch { /* ignore */ }
  }, []);

  const setOverbudgetHeaderStyle = useCallback((style: 'total' | 'budget-plus-over') => {
    setOverbudgetHeaderStyleState(style);
    try {
      localStorage.setItem('budgetTracker_overbudgetHeaderStyle', style);
    } catch { /* ignore */ }
  }, []);

  const setTransactionsLayout = useCallback((layout: 'feed' | 'table') => {
    setTransactionsLayoutState(layout);
    try {
      localStorage.setItem('budgetTracker_transactionsLayout', layout);
    } catch { /* ignore */ }
  }, []);

  const setDashboardForecastLayout = useCallback((layout: 'math-flow' | 'result-first' | 'split-top') => {
    setDashboardForecastLayoutState(layout);
    try {
      localStorage.setItem('budgetTracker_dashboardForecastLayout', layout);
    } catch { /* ignore */ }
  }, []);

  const setDashboardSeparateCurrentCash = useCallback((separate: boolean) => {
    setDashboardSeparateCurrentCashState(separate);
    try {
      localStorage.setItem('budgetTracker_dashboardSeparateCurrentCash', separate ? 'true' : 'false');
    } catch { /* ignore */ }
  }, []);

  const setReviewLayout = useCallback((layout: ReviewLayout) => {
    setReviewLayoutState(layout);
    try {
      setStoredReviewLayout(layout);
    } catch { /* ignore */ }
  }, []);

  const setReviewSecondaryActionPlacement = useCallback((placement: ReviewSecondaryActionPlacement) => {
    setReviewSecondaryActionPlacementState(placement);
    try {
      setStoredReviewSecondaryActionPlacement(placement);
    } catch { /* ignore */ }
  }, []);

  const setReviewPrimaryButtonStyle = useCallback((style: ReviewPrimaryButtonStyle) => {
    setReviewPrimaryButtonStyleState(style);
    try {
      setStoredReviewPrimaryButtonStyle(style);
    } catch { /* ignore */ }
  }, []);

  const setReviewPrimaryButtonIcon = useCallback((icon: ReviewPrimaryButtonIcon) => {
    setReviewPrimaryButtonIconState(icon);
    try {
      setStoredReviewPrimaryButtonIcon(icon);
    } catch { /* ignore */ }
  }, []);

  const setReviewRules = useCallback((next: ReviewRulesConfig) => {
    setReviewRulesState(next);
    try {
      setStoredReviewRules(next);
    } catch { /* ignore */ }
  }, []);

  const completeOnboarding = useCallback(() => {
    try {
      localStorage.setItem('budgetTracker_onboardingComplete', 'true');
    } catch { /* ignore */ }
    setShowOnboarding(false);
  }, []);

  const openOnboarding = useCallback(() => {
    setShowOnboarding(true);
  }, []);

  const restoreFromBackup = useCallback(async (jsonText: string) => {
    await applyBackupBundle(jsonText);
    loadAllFromDB();
    setBaseCurrencyState(getBaseCurrency());
    setCurrencyModeState(getCurrencyMode());
    setProjectionMonthsState(readStoredProjectionMonths());
    setProjectionDateState(readStoredProjectionDate());
    setProjectCategoriesEnabledState(readStoredProjectCategoriesEnabled());
    try {
      localStorage.removeItem(LAST_RECONCILIATION_AT_KEY);
    } catch { /* ignore */ }
    setStoredLastReconciliationAt(null);
    setRatesVersion(v => v + 1);
    setShowOnboarding(false);
    try {
      channelRef.current?.postMessage({ senderId: tabIdRef.current });
    } catch { /* ignore */ }
  }, [loadAllFromDB]);

  const restoreFromSqliteBytes = useCallback(async (bytes: Uint8Array) => {
    await replaceDatabaseBytes(bytes);
    loadAllFromDB();
    setRatesVersion(v => v + 1);
    setShowOnboarding(false);
    try {
      localStorage.setItem('budgetTracker_onboardingComplete', 'true');
      channelRef.current?.postMessage({ senderId: tabIdRef.current });
    } catch { /* ignore */ }
  }, [loadAllFromDB]);

  const resetAllLocalData = useCallback(async () => {
    await wipeAllLocalData();
    loadAllFromDB();
    setBaseCurrencyState(getBaseCurrency());
    setCurrencyModeState(getCurrencyMode());
    setProjectionMonthsState(readStoredProjectionMonths());
    setProjectionDateState(readStoredProjectionDate());
    setProjectCategoriesEnabledState(readStoredProjectCategoriesEnabled());
    try {
      localStorage.removeItem(LAST_RECONCILIATION_AT_KEY);
    } catch { /* ignore */ }
    setStoredLastReconciliationAt(null);
    setRatesVersion(v => v + 1);
    setShowOnboarding(true);
    try {
      channelRef.current?.postMessage({ senderId: tabIdRef.current });
    } catch { /* ignore */ }
  }, [loadAllFromDB]);

  // --- Accounts ---
  const addAccount = useCallback((account: Omit<Account, 'id'>) => {
    const id = generateId();
    const nextAcc: Account = { ...account, id, excludeFromProjection: !!account.excludeFromProjection };
    insertAccount({
      id,
      name: account.name,
      currency: account.currency,
      balance: account.balance,
      excludeFromProjection: account.excludeFromProjection ? 1 : 0,
    });
    persistAndBroadcast();
    accountsRef.current = [...accountsRef.current, nextAcc];
    setAccounts(accountsRef.current);
  }, [persistAndBroadcast]);

  const updateAccount = useCallback((account: Account) => {
    const normalized: Account = { ...account, excludeFromProjection: !!account.excludeFromProjection };
    updateAccountRow({
      id: normalized.id,
      name: normalized.name,
      currency: normalized.currency,
      balance: normalized.balance,
      excludeFromProjection: normalized.excludeFromProjection ? 1 : 0,
    });
    persistAndBroadcast();
    accountsRef.current = accountsRef.current.map(a => a.id === normalized.id ? normalized : a);
    setAccounts(accountsRef.current);
  }, [persistAndBroadcast]);

  const deleteAccount = useCallback((id: string) => {
    deleteAccountRow(id);
    const nextAccounts = accountsRef.current.filter(a => a.id !== id);
    const nextTransactions = transactionsRef.current.map(t => {
      if (t.accountId === id || t.toAccountId === id) {
        const nextAccountId = t.accountId === id ? undefined : t.accountId;
        const nextToAccountId = t.toAccountId === id ? undefined : t.toAccountId;
        updateTransactionRow({
          id: t.id, description: t.description, amount: t.amount,
          currency: t.currency, type: t.type, date: t.date,
          paid: t.paid ? 1 : 0, category: t.category ?? null, projectId: t.projectId ?? null,
          estimateBudgetId: t.estimateBudgetId ?? null,
          ignored: t.ignored ? 1 : 0, reconciled: t.reconciled ? 1 : 0, source: t.source || 'manual',
          accountId: nextAccountId ?? null,
          toAccountId: nextToAccountId ?? null,
          needsReview: t.needsReview ? 1 : 0,
          createdAt: t.createdAt ?? null,
          recurringId: t.recurringId ?? null,
          originalDescription: t.originalDescription ?? null,
        });
        return { ...t, accountId: nextAccountId, toAccountId: nextToAccountId };
      }
      return t;
    });
    const nextRecurring = recurringRef.current.map(rt => {
      if (rt.accountId === id || rt.toAccountId === id) {
        const nextAccountId = rt.accountId === id ? undefined : rt.accountId;
        const nextToAccountId = rt.toAccountId === id ? undefined : rt.toAccountId;
        updateRecurringTransactionRow({
          id: rt.id, description: rt.description, amount: rt.amount,
          currency: rt.currency, type: rt.type, frequency: rt.frequency,
          startDate: rt.startDate, anchorDate: rt.anchorDate ?? null, endDate: rt.endDate ?? null,
          category: rt.category ?? null, projectId: rt.projectId ?? null,
          estimateBudgetId: rt.estimateBudgetId ?? null,
          ignored: rt.ignored ? 1 : 0,
          accountId: nextAccountId ?? null,
          toAccountId: nextToAccountId ?? null,
          matchAliases: serializeMatchAliases(rt.matchAliases),
          variableAmount: rt.variableAmount ? 1 : 0,
          isEstimate: rt.isEstimate ? 1 : 0,
          ignoreDuringProjectDays: rt.ignoreDuringProjectDays ? 1 : 0,
        });
        return { ...rt, accountId: nextAccountId, toAccountId: nextToAccountId };
      }
      return rt;
    });

    persistAndBroadcast();
    accountsRef.current = nextAccounts;
    transactionsRef.current = nextTransactions;
    recurringRef.current = nextRecurring;
    setAccounts(nextAccounts);
    setTransactions(nextTransactions);
    setRecurringTransactions(nextRecurring);
  }, [persistAndBroadcast]);

  // --- Projects ---
  const addProject = useCallback((project: Omit<Project, 'id'>) => {
    const id = generateId();
    const archived = project.archived || false;
    const archivedAt = archived ? (project.archivedAt ?? new Date().toISOString()) : undefined;
    const nextProj: Project = { ...project, id, archived, archivedAt, ignored: project.ignored || false };
    insertProject({
      id,
      name: project.name,
      archived: archived ? 1 : 0,
      archivedAt: archivedAt ?? null,
      ignored: project.ignored ? 1 : 0,
      startDate: project.startDate ?? null,
      endDate: project.endDate ?? null,
      emergencyPercent: project.emergencyPercent != null && project.emergencyPercent > 0 ? project.emergencyPercent : null,
      budgetBaseline: project.budgetBaseline != null ? project.budgetBaseline : null,
      budgetBaselineCurrency: project.budgetBaselineCurrency ?? null,
      budgetLockedAt: project.budgetLockedAt ?? null,
      defaultCurrency: project.defaultCurrency ?? null,
      skippedEstimateIds: serializeMatchAliases(project.skippedEstimateIds),
    });
    persistAndBroadcast();
    projectsRef.current = [...projectsRef.current, nextProj];
    setProjects(projectsRef.current);
    return id;
  }, [persistAndBroadcast]);

  const updateProject = useCallback((project: Project) => {
    const existing = projectsRef.current.find(p => p.id === project.id);
    const archivedAt = project.archived
      ? (project.archivedAt ?? existing?.archivedAt ?? new Date().toISOString())
      : undefined;
    const normalized: Project = {
      ...project,
      archivedAt,
      emergencyPercent: project.emergencyPercent != null && project.emergencyPercent > 0 ? project.emergencyPercent : undefined,
      budgetBaseline: project.budgetBaseline != null ? project.budgetBaseline : undefined,
      budgetBaselineCurrency: project.budgetBaseline != null ? project.budgetBaselineCurrency : undefined,
      budgetLockedAt: project.budgetBaseline != null ? project.budgetLockedAt : undefined,
    };
    updateProjectRow({
      id: normalized.id,
      name: normalized.name,
      archived: normalized.archived ? 1 : 0,
      archivedAt: normalized.archivedAt ?? null,
      ignored: normalized.ignored ? 1 : 0,
      startDate: normalized.startDate ?? null,
      endDate: normalized.endDate ?? null,
      emergencyPercent: normalized.emergencyPercent ?? null,
      budgetBaseline: normalized.budgetBaseline ?? null,
      budgetBaselineCurrency: normalized.budgetBaselineCurrency ?? null,
      budgetLockedAt: normalized.budgetLockedAt ?? null,
      defaultCurrency: normalized.defaultCurrency ?? null,
      skippedEstimateIds: serializeMatchAliases(normalized.skippedEstimateIds),
    });
    persistAndBroadcast();
    projectsRef.current = projectsRef.current.map(p => p.id === normalized.id ? normalized : p);
    setProjects(projectsRef.current);
  }, [persistAndBroadcast]);

  const deleteProject = useCallback((id: string) => {
    deleteProjectRow(id); // also deletes associated items in DB
    const nextProjects = projectsRef.current.filter(p => p.id !== id);
    const nextProjectItems = projectItemsRef.current.filter(pi => pi.projectId !== id);
    const nextTransactions = transactionsRef.current.map(t => {
      if (t.projectId === id) {
        updateTransactionRow({
          id: t.id, description: t.description, amount: t.amount,
          currency: t.currency, type: t.type, date: t.date,
          paid: t.paid ? 1 : 0, category: t.category ?? null, projectId: null,
          estimateBudgetId: null,
          ignored: t.ignored ? 1 : 0, reconciled: t.reconciled ? 1 : 0, source: t.source || 'manual',
          accountId: t.accountId ?? null,
          toAccountId: t.toAccountId ?? null,
          needsReview: t.needsReview ? 1 : 0,
          createdAt: t.createdAt ?? null,
          recurringId: t.recurringId ?? null,
          originalDescription: t.originalDescription ?? null,
        });
        return { ...t, projectId: undefined, estimateBudgetId: undefined };
      }
      return t;
    });

    const nextRecurring = recurringRef.current.map(rt => {
      if (rt.projectId === id) {
        updateRecurringTransactionRow({
          id: rt.id, description: rt.description, amount: rt.amount,
          currency: rt.currency, type: rt.type, frequency: rt.frequency,
          startDate: rt.startDate, anchorDate: rt.anchorDate ?? null, endDate: rt.endDate ?? null,
          category: rt.category ?? null, projectId: null, estimateBudgetId: null,
          ignored: rt.ignored ? 1 : 0, accountId: rt.accountId ?? null,
          toAccountId: rt.toAccountId ?? null,
          matchAliases: serializeMatchAliases(rt.matchAliases),
          variableAmount: rt.variableAmount ? 1 : 0,
          isEstimate: rt.isEstimate ? 1 : 0,
          ignoreDuringProjectDays: rt.ignoreDuringProjectDays ? 1 : 0,
        });
        return { ...rt, projectId: undefined, estimateBudgetId: undefined };
      }
      return rt;
    });

    persistAndBroadcast();
    projectsRef.current = nextProjects;
    projectItemsRef.current = nextProjectItems;
    transactionsRef.current = nextTransactions;
    recurringRef.current = nextRecurring;
    setProjects(nextProjects);
    setProjectItems(nextProjectItems);
    setTransactions(nextTransactions);
    setRecurringTransactions(nextRecurring);
  }, [persistAndBroadcast]);

  // --- Project Items ---
  const addProjectItem = useCallback((item: Omit<ProjectItem, 'id'>) => {
    const id = generateId();
    const nextItem: ProjectItem = { ...item, id };
    insertProjectItem(projectItemToRow(nextItem));
    persistAndBroadcast();
    projectItemsRef.current = [...projectItemsRef.current, nextItem];
    setProjectItems(projectItemsRef.current);
  }, [persistAndBroadcast]);

  const updateProjectItem = useCallback((item: ProjectItem) => {
    updateProjectItemRow(projectItemToRow(item));

    if (item.linkedTransactionId) {
      const linkedTx = transactionsRef.current.find(t => t.id === item.linkedTransactionId);
      if (linkedTx) {
        const updatedTx: Transaction = {
          ...linkedTx,
          description: item.description,
          amount: item.amount,
          currency: item.currency,
          type: item.type,
          paid: item.paid,
          date: item.paidDate || item.date || linkedTx.date,
          projectId: item.projectId,
          category: item.category !== undefined ? item.category : linkedTx.category,
          ignored: item.ignored,
          reconciled: item.reconciled,
        };
        updateTransactionRow({
          id: updatedTx.id, description: updatedTx.description, amount: updatedTx.amount,
          currency: updatedTx.currency, type: updatedTx.type, date: updatedTx.date,
          paid: updatedTx.paid ? 1 : 0, category: updatedTx.category ?? null,
          projectId: updatedTx.projectId ?? null,
          estimateBudgetId: updatedTx.estimateBudgetId ?? null,
          ignored: updatedTx.ignored ? 1 : 0, reconciled: updatedTx.reconciled ? 1 : 0, source: updatedTx.source || 'manual',
          accountId: updatedTx.accountId ?? null,
          toAccountId: updatedTx.toAccountId ?? null,
          needsReview: updatedTx.needsReview ? 1 : 0,
          createdAt: updatedTx.createdAt ?? null,
          recurringId: updatedTx.recurringId ?? null,
          originalDescription: updatedTx.originalDescription ?? null,
        });
        applyAccountBalanceChanges([{ prev: linkedTx, next: updatedTx }]);
        transactionsRef.current = transactionsRef.current.map(t => t.id === updatedTx.id ? updatedTx : t);
        setTransactions(transactionsRef.current);
      }
    }

    persistAndBroadcast();
    projectItemsRef.current = projectItemsRef.current.map(pi => pi.id === item.id ? item : pi);
    setProjectItems(projectItemsRef.current);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const deleteProjectItem = useCallback((id: string) => {
    const item = projectItemsRef.current.find(pi => pi.id === id);

    if (item?.linkedTransactionId) {
      const linkedTx = transactionsRef.current.find(t => t.id === item.linkedTransactionId);
      if (linkedTx) {
        applyAccountBalanceChanges([{ prev: linkedTx }]);
      }
      deleteTransactionRow(item.linkedTransactionId);
      transactionsRef.current = transactionsRef.current.filter(t => t.id !== item.linkedTransactionId);
      setTransactions(transactionsRef.current);
    }

    if (item?.isEstimate) {
      const children = projectItemsRef.current.filter(pi => pi.parentEstimateId === id);
      for (const child of children) {
        if (child.linkedTransactionId) {
          updateProjectItemRow({
            id: child.id, projectId: child.projectId, description: child.description,
            amount: child.amount, currency: child.currency, type: child.type,
            paid: child.paid ? 1 : 0, paidDate: child.paidDate ?? null, date: child.date ?? null,
            ignored: child.ignored ? 1 : 0, reconciled: child.reconciled ? 1 : 0,
            linkedTransactionId: child.linkedTransactionId,
            isEstimate: 0, parentEstimateId: null,
            amountFormula: child.amountFormula ?? null,
            category: child.category ?? null,
          });
        } else {
          deleteProjectItemRow(child.id);
        }
      }

      transactionsRef.current = transactionsRef.current.map(t => {
        if (t.estimateBudgetId === id) {
          updateTransactionRow({
            id: t.id, description: t.description, amount: t.amount,
            currency: t.currency, type: t.type, date: t.date,
            paid: t.paid ? 1 : 0, category: t.category ?? null,
            projectId: t.projectId ?? null, estimateBudgetId: null,
            ignored: t.ignored ? 1 : 0, reconciled: t.reconciled ? 1 : 0,
            source: t.source || 'manual', accountId: t.accountId ?? null,
            toAccountId: t.toAccountId ?? null,
            needsReview: t.needsReview ? 1 : 0,
            createdAt: t.createdAt ?? null,
            recurringId: t.recurringId ?? null,
            originalDescription: t.originalDescription ?? null,
          });
          return { ...t, estimateBudgetId: undefined };
        }
        return t;
      });
      setTransactions(transactionsRef.current);

      const hadEstimateRecurring = recurringRef.current.some(rt => rt.estimateBudgetId === id);
      if (hadEstimateRecurring) {
        recurringRef.current = recurringRef.current.map(rt => {
          if (rt.estimateBudgetId === id) {
            updateRecurringTransactionRow({
              id: rt.id, description: rt.description, amount: rt.amount,
              currency: rt.currency, type: rt.type, frequency: rt.frequency,
              startDate: rt.startDate, anchorDate: rt.anchorDate ?? null, endDate: rt.endDate ?? null,
              category: rt.category ?? null, projectId: rt.projectId ?? null, estimateBudgetId: null,
              ignored: rt.ignored ? 1 : 0, accountId: rt.accountId ?? null,
              toAccountId: rt.toAccountId ?? null,
              matchAliases: serializeMatchAliases(rt.matchAliases),
              variableAmount: rt.variableAmount ? 1 : 0,
              isEstimate: rt.isEstimate ? 1 : 0,
              ignoreDuringProjectDays: rt.ignoreDuringProjectDays ? 1 : 0,
            });
            return { ...rt, estimateBudgetId: undefined };
          }
          return rt;
        });
        setRecurringTransactions(recurringRef.current);
      }
    }

    deleteProjectItemRow(id);
    persistAndBroadcast();

    projectItemsRef.current = projectItemsRef.current
      .filter(pi => {
        if (pi.id === id) return false;
        if (pi.parentEstimateId === id && !pi.linkedTransactionId) return false;
        return true;
      })
      .map(pi => {
        if (pi.parentEstimateId === id && pi.linkedTransactionId) {
          return { ...pi, parentEstimateId: undefined };
        }
        return pi;
      });
    setProjectItems(projectItemsRef.current);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const mergeTransactionWithProjectItem = useCallback((
    txId: string,
    projectItemId: string,
    options?: { useItemName?: boolean; useItemAmount?: boolean },
  ) => {
    const tx = transactionsRef.current.find(t => t.id === txId);
    const targetItem = projectItemsRef.current.find(pi => pi.id === projectItemId);
    if (!tx || !targetItem || targetItem.isEstimate) return;

    const parentEstimate = targetItem.parentEstimateId
      ? projectItemsRef.current.find(pi => pi.id === targetItem.parentEstimateId && pi.isEstimate)
      : undefined;

    const useItemName = options?.useItemName ?? true;
    const useItemAmount = Boolean(options?.useItemAmount);
    const namesDiffer =
      Boolean(targetItem.description.trim()) &&
      targetItem.description.trim().toLowerCase() !== tx.description.trim().toLowerCase();
    const renamed = useItemName && namesDiffer;

    const finalDescription = renamed ? targetItem.description.trim() : tx.description;
    const finalTxOriginalDescription = renamed
      ? (tx.originalDescription || tx.description)
      : namesDiffer
        ? (tx.originalDescription || targetItem.description.trim())
        : tx.originalDescription;
    const finalItemOriginalDescription = renamed
      ? (tx.originalDescription || tx.description)
      : namesDiffer
        ? (targetItem.originalDescription || targetItem.description.trim())
        : targetItem.originalDescription;
    const finalCategory = tx.category || targetItem.category || parentEstimate?.category;
    const finalAmount = useItemAmount ? targetItem.amount : tx.amount;
    const finalCurrency = useItemAmount ? targetItem.currency : tx.currency;

    const updatedTx: Transaction = {
      ...tx,
      description: finalDescription,
      originalDescription: finalTxOriginalDescription,
      amount: finalAmount,
      currency: finalCurrency,
      category: finalCategory,
      projectId: targetItem.projectId,
      estimateBudgetId: targetItem.parentEstimateId,
      paid: true,
      needsReview: false,
    };

    updateTransactionRow({
      id: updatedTx.id,
      description: updatedTx.description,
      amount: updatedTx.amount,
      currency: updatedTx.currency,
      type: updatedTx.type,
      date: updatedTx.date,
      paid: 1,
      category: updatedTx.category ?? null,
      projectId: updatedTx.projectId ?? null,
      estimateBudgetId: updatedTx.estimateBudgetId ?? null,
      ignored: updatedTx.ignored ? 1 : 0,
      reconciled: updatedTx.reconciled ? 1 : 0,
      source: updatedTx.source || 'manual',
      accountId: updatedTx.accountId ?? null,
      toAccountId: updatedTx.toAccountId ?? null,
      needsReview: 0,
      createdAt: updatedTx.createdAt ?? null,
      recurringId: updatedTx.recurringId ?? null,
      originalDescription: updatedTx.originalDescription ?? null,
    });

    // If this transaction was already auto-linked to another synthetic ProjectItem, remove that duplicate first
    const existingAutoLinked = projectItemsRef.current.find(
      pi => pi.linkedTransactionId === tx.id && pi.id !== targetItem.id,
    );
    if (existingAutoLinked) {
      deleteProjectItemRow(existingAutoLinked.id);
    }

    const updatedItem: ProjectItem = {
      ...targetItem,
      description: finalDescription,
      originalDescription: finalItemOriginalDescription,
      amount: updatedTx.amount,
      currency: updatedTx.currency,
      type: updatedTx.type,
      paid: true,
      paidDate: updatedTx.date,
      date: updatedTx.date,
      ignored: updatedTx.ignored,
      reconciled: updatedTx.reconciled,
      linkedTransactionId: updatedTx.id,
      category: finalCategory,
    };

    updateProjectItemRow({
      id: updatedItem.id,
      projectId: updatedItem.projectId,
      description: updatedItem.description,
      amount: updatedItem.amount,
      currency: updatedItem.currency,
      type: updatedItem.type,
      paid: 1,
      paidDate: updatedItem.paidDate ?? null,
      date: updatedItem.date ?? null,
      ignored: updatedItem.ignored ? 1 : 0,
      reconciled: updatedItem.reconciled ? 1 : 0,
      linkedTransactionId: updatedItem.linkedTransactionId ?? null,
      isEstimate: 0,
      parentEstimateId: updatedItem.parentEstimateId ?? null,
      amountFormula: updatedItem.amountFormula ?? null,
      category: updatedItem.category ?? null,
      originalDescription: updatedItem.originalDescription ?? null,
    });

    applyAccountBalanceChanges([{ prev: tx, next: updatedTx }]);
    persistAndBroadcast();
    transactionsRef.current = transactionsRef.current.map(t => t.id === updatedTx.id ? updatedTx : t);
    projectItemsRef.current = projectItemsRef.current
      .filter(pi => pi.id !== existingAutoLinked?.id)
      .map(pi => pi.id === updatedItem.id ? updatedItem : pi);
    setTransactions(transactionsRef.current);
    setProjectItems(projectItemsRef.current);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  // --- Transactions ---
  const addTransaction = useCallback((transaction: Omit<Transaction, 'id'>) => {
    const id = generateId();
    const createdAt = transaction.createdAt ?? new Date().toISOString();
    const nextTx: Transaction = { ...transaction, id, createdAt };
    insertTransaction({
      id, description: transaction.description, amount: transaction.amount,
      currency: transaction.currency, type: transaction.type, date: transaction.date,
      paid: transaction.paid ? 1 : 0, category: transaction.category ?? null,
      projectId: transaction.projectId ?? null,
      estimateBudgetId: transaction.estimateBudgetId ?? null,
      ignored: transaction.ignored ? 1 : 0, reconciled: transaction.reconciled ? 1 : 0, source: transaction.source || 'manual',
      accountId: transaction.accountId ?? null,
      toAccountId: transaction.toAccountId ?? null,
      needsReview: transaction.needsReview ? 1 : 0,
      createdAt,
      recurringId: transaction.recurringId ?? null,
      originalDescription: transaction.originalDescription ?? null,
      matchAliases: serializeMatchAliases(transaction.matchAliases),
      variableAmount: transaction.variableAmount ? 1 : 0,
    });

    if (transaction.projectId) {
      const newItem: ProjectItem = {
        id: generateId(),
        projectId: transaction.projectId,
        description: transaction.description,
        amount: transaction.amount,
        currency: transaction.currency,
        type: transaction.type,
        paid: transaction.paid,
        paidDate: transaction.paid ? transaction.date : undefined,
        date: transaction.date,
        ignored: transaction.ignored,
        reconciled: transaction.reconciled,
        linkedTransactionId: id,
        isEstimate: false,
        parentEstimateId: transaction.estimateBudgetId,
        category: transaction.category,
      };
      insertProjectItem({
        id: newItem.id, projectId: newItem.projectId, description: newItem.description,
        amount: newItem.amount, currency: newItem.currency, type: newItem.type,
        paid: newItem.paid ? 1 : 0, paidDate: newItem.paidDate ?? null, date: newItem.date ?? null,
        ignored: newItem.ignored ? 1 : 0, reconciled: newItem.reconciled ? 1 : 0, linkedTransactionId: id,
        isEstimate: 0, parentEstimateId: newItem.parentEstimateId ?? null,
        category: newItem.category ?? null,
      });
      projectItemsRef.current = [...projectItemsRef.current, newItem];
      setProjectItems(projectItemsRef.current);
    }

    applyAccountBalanceChanges([{ next: nextTx }]);
    persistAndBroadcast();
    transactionsRef.current = [...transactionsRef.current, nextTx];
    setTransactions(transactionsRef.current);
    return id;
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const updateTransaction = useCallback((transaction: Transaction) => {
    const prevTx = transactionsRef.current.find(t => t.id === transaction.id);
    const isScrapedSource =
      prevTx?.source === 'todoist' ||
      prevTx?.source === 'email' ||
      prevTx?.source === 'phone' ||
      prevTx?.source === 'siri';
    const descriptionChanged =
      prevTx != null &&
      transaction.description.trim().toLowerCase() !== prevTx.description.trim().toLowerCase();
    const resolvedOriginalDescription =
      transaction.originalDescription ??
      (isScrapedSource && descriptionChanged
        ? (prevTx.originalDescription || prevTx.description)
        : prevTx?.originalDescription);
    const normalizedTx: Transaction = {
      ...transaction,
      originalDescription: resolvedOriginalDescription,
    };

    updateTransactionRow({
      id: normalizedTx.id, description: normalizedTx.description, amount: normalizedTx.amount,
      currency: normalizedTx.currency, type: normalizedTx.type, date: normalizedTx.date,
      paid: normalizedTx.paid ? 1 : 0, category: normalizedTx.category ?? null,
      projectId: normalizedTx.projectId ?? null,
      estimateBudgetId: normalizedTx.estimateBudgetId ?? null,
      ignored: normalizedTx.ignored ? 1 : 0, reconciled: normalizedTx.reconciled ? 1 : 0, source: normalizedTx.source || 'manual',
      accountId: normalizedTx.accountId ?? null,
      toAccountId: normalizedTx.toAccountId ?? null,
      needsReview: normalizedTx.needsReview ? 1 : 0,
      createdAt: normalizedTx.createdAt ?? null,
      recurringId: normalizedTx.recurringId ?? null,
      originalDescription: normalizedTx.originalDescription ?? null,
      matchAliases: serializeMatchAliases(normalizedTx.matchAliases),
      variableAmount: normalizedTx.variableAmount ? 1 : 0,
    });

    const linkedItem = projectItemsRef.current.find(pi => pi.linkedTransactionId === normalizedTx.id);
    if (normalizedTx.projectId) {
      if (linkedItem) {
        const updatedItem: ProjectItem = {
          ...linkedItem,
          projectId: normalizedTx.projectId,
          parentEstimateId: normalizedTx.estimateBudgetId,
          description: normalizedTx.description,
          originalDescription: normalizedTx.originalDescription ?? linkedItem.originalDescription,
          amount: normalizedTx.amount,
          currency: normalizedTx.currency,
          type: normalizedTx.type,
          paid: normalizedTx.paid,
          paidDate: normalizedTx.paid ? normalizedTx.date : undefined,
          date: normalizedTx.date,
          ignored: normalizedTx.ignored,
          reconciled: normalizedTx.reconciled,
          category: normalizedTx.category,
        };
        updateProjectItemRow({
          id: updatedItem.id, projectId: updatedItem.projectId, description: updatedItem.description,
          amount: updatedItem.amount, currency: updatedItem.currency, type: updatedItem.type, paid: updatedItem.paid ? 1 : 0,
          paidDate: updatedItem.paidDate ?? null,
          date: updatedItem.date ?? null,
          ignored: updatedItem.ignored ? 1 : 0, reconciled: updatedItem.reconciled ? 1 : 0,
          linkedTransactionId: normalizedTx.id,
          isEstimate: 0, parentEstimateId: updatedItem.parentEstimateId ?? null,
          amountFormula: updatedItem.amountFormula ?? null,
          category: updatedItem.category ?? null,
          originalDescription: updatedItem.originalDescription ?? null,
        });
        projectItemsRef.current = projectItemsRef.current.map(pi => pi.id === updatedItem.id ? updatedItem : pi);
        setProjectItems(projectItemsRef.current);
      } else {
        const newItem: ProjectItem = {
          id: generateId(),
          projectId: normalizedTx.projectId,
          parentEstimateId: normalizedTx.estimateBudgetId,
          description: normalizedTx.description,
          originalDescription: normalizedTx.originalDescription,
          amount: normalizedTx.amount,
          currency: normalizedTx.currency,
          type: normalizedTx.type,
          paid: normalizedTx.paid,
          paidDate: normalizedTx.paid ? normalizedTx.date : undefined,
          date: normalizedTx.date,
          ignored: normalizedTx.ignored,
          reconciled: normalizedTx.reconciled,
          linkedTransactionId: normalizedTx.id,
          isEstimate: false,
          category: normalizedTx.category,
        };
        insertProjectItem({
          id: newItem.id, projectId: newItem.projectId, description: newItem.description,
          amount: newItem.amount, currency: newItem.currency, type: newItem.type,
          paid: newItem.paid ? 1 : 0, paidDate: newItem.paidDate ?? null, date: newItem.date ?? null,
          ignored: newItem.ignored ? 1 : 0, reconciled: newItem.reconciled ? 1 : 0, linkedTransactionId: normalizedTx.id,
          isEstimate: 0, parentEstimateId: newItem.parentEstimateId ?? null,
          category: newItem.category ?? null,
          originalDescription: newItem.originalDescription ?? null,
        });
        projectItemsRef.current = [...projectItemsRef.current, newItem];
        setProjectItems(projectItemsRef.current);
      }
    } else if (linkedItem) {
      deleteProjectItemRow(linkedItem.id);
      projectItemsRef.current = projectItemsRef.current.filter(pi => pi.id !== linkedItem.id);
      setProjectItems(projectItemsRef.current);
    }

    applyAccountBalanceChanges([{ prev: prevTx, next: normalizedTx }]);
    persistAndBroadcast();
    transactionsRef.current = transactionsRef.current.map(t => t.id === normalizedTx.id ? normalizedTx : t);
    setTransactions(transactionsRef.current);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const deleteTransaction = useCallback((id: string) => {
    const prevTx = transactionsRef.current.find(t => t.id === id);
    deleteTransactionRow(id);
    const linkedItem = projectItemsRef.current.find(pi => pi.linkedTransactionId === id);
    if (linkedItem) {
      deleteProjectItemRow(linkedItem.id);
      projectItemsRef.current = projectItemsRef.current.filter(pi => pi.id !== linkedItem.id);
      setProjectItems(projectItemsRef.current);
    }
    if (prevTx) {
      applyAccountBalanceChanges([{ prev: prevTx }]);
    }
    persistAndBroadcast();
    transactionsRef.current = transactionsRef.current.filter(t => t.id !== id);
    setTransactions(transactionsRef.current);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const updateTransactionsBatch = useCallback((ids: string[], updates: Partial<Omit<Transaction, 'id'>>) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);

    const updatedTxs: Transaction[] = [];
    const changePairs: Array<{ prev: Transaction; next: Transaction }> = [];
    const nextTxs = transactionsRef.current.map(t => {
      if (idSet.has(t.id)) {
        const updated = { ...t, ...updates };
        updatedTxs.push(updated);
        changePairs.push({ prev: t, next: updated });
        return updated;
      }
      return t;
    });

    for (const transaction of updatedTxs) {
      updateTransactionRow({
        id: transaction.id,
        description: transaction.description,
        amount: transaction.amount,
        currency: transaction.currency,
        type: transaction.type,
        date: transaction.date,
        paid: transaction.paid ? 1 : 0,
        category: transaction.category ?? null,
        projectId: transaction.projectId ?? null,
        estimateBudgetId: transaction.estimateBudgetId ?? null,
        ignored: transaction.ignored ? 1 : 0,
        reconciled: transaction.reconciled ? 1 : 0,
        source: transaction.source || 'manual',
        accountId: transaction.accountId ?? null,
        toAccountId: transaction.toAccountId ?? null,
        needsReview: transaction.needsReview ? 1 : 0,
        createdAt: transaction.createdAt ?? null,
        recurringId: transaction.recurringId ?? null,
        originalDescription: transaction.originalDescription ?? null,
      });
    }

    if ('projectId' in updates || 'estimateBudgetId' in updates || 'description' in updates || 'amount' in updates || 'paid' in updates || 'ignored' in updates || 'category' in updates) {
      let nextPi = [...projectItemsRef.current];
      for (const transaction of updatedTxs) {
        const linkedIndex = nextPi.findIndex(pi => pi.linkedTransactionId === transaction.id);
        const linkedItem = linkedIndex >= 0 ? nextPi[linkedIndex] : undefined;

        if (transaction.projectId) {
          if (linkedItem) {
            const updatedItem: ProjectItem = {
              ...linkedItem,
              projectId: transaction.projectId,
              parentEstimateId: transaction.estimateBudgetId,
              description: transaction.description,
              amount: transaction.amount,
              currency: transaction.currency,
              type: transaction.type,
              paid: transaction.paid,
              paidDate: transaction.paid ? transaction.date : undefined,
              date: transaction.date,
              ignored: transaction.ignored,
              reconciled: transaction.reconciled,
              category: transaction.category,
            };
            updateProjectItemRow({
              id: updatedItem.id, projectId: updatedItem.projectId, description: updatedItem.description,
              amount: updatedItem.amount, currency: updatedItem.currency, type: updatedItem.type, paid: updatedItem.paid ? 1 : 0,
              paidDate: updatedItem.paidDate ?? null, date: updatedItem.date ?? null,
              ignored: updatedItem.ignored ? 1 : 0, reconciled: updatedItem.reconciled ? 1 : 0,
              linkedTransactionId: transaction.id,
              isEstimate: 0, parentEstimateId: updatedItem.parentEstimateId ?? null,
              amountFormula: updatedItem.amountFormula ?? null,
              category: updatedItem.category ?? null,
            });
            nextPi[linkedIndex] = updatedItem;
          } else {
            const newItem: ProjectItem = {
              id: generateId(),
              projectId: transaction.projectId,
              parentEstimateId: transaction.estimateBudgetId,
              description: transaction.description,
              amount: transaction.amount,
              currency: transaction.currency,
              type: transaction.type,
              paid: transaction.paid,
              paidDate: transaction.paid ? transaction.date : undefined,
              date: transaction.date,
              ignored: transaction.ignored,
              reconciled: transaction.reconciled,
              linkedTransactionId: transaction.id,
              isEstimate: false,
              category: transaction.category,
            };
            insertProjectItem({
              id: newItem.id, projectId: newItem.projectId, description: newItem.description,
              amount: newItem.amount, currency: newItem.currency, type: newItem.type,
              paid: newItem.paid ? 1 : 0, paidDate: newItem.paidDate ?? null, date: newItem.date ?? null,
              ignored: newItem.ignored ? 1 : 0, reconciled: newItem.reconciled ? 1 : 0, linkedTransactionId: transaction.id,
              isEstimate: 0, parentEstimateId: newItem.parentEstimateId ?? null,
              category: newItem.category ?? null,
            });
            nextPi.push(newItem);
          }
        } else if (linkedItem) {
          deleteProjectItemRow(linkedItem.id);
          nextPi = nextPi.filter(pi => pi.id !== linkedItem.id);
        }
      }
      projectItemsRef.current = nextPi;
      setProjectItems(nextPi);
    }

    applyAccountBalanceChanges(changePairs);
    persistAndBroadcast();
    transactionsRef.current = nextTxs;
    setTransactions(nextTxs);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  const deleteTransactionsBatch = useCallback((ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const deletedPairs = transactionsRef.current
      .filter(t => idSet.has(t.id))
      .map(prev => ({ prev }));
    for (const id of ids) {
      deleteTransactionRow(id);
    }
    const toDelete = projectItemsRef.current.filter(pi => pi.linkedTransactionId && idSet.has(pi.linkedTransactionId));
    for (const pi of toDelete) {
      deleteProjectItemRow(pi.id);
    }
    const nextPi = projectItemsRef.current.filter(pi => !pi.linkedTransactionId || !idSet.has(pi.linkedTransactionId));
    const nextTxs = transactionsRef.current.filter(t => !idSet.has(t.id));

    applyAccountBalanceChanges(deletedPairs);
    persistAndBroadcast();
    projectItemsRef.current = nextPi;
    transactionsRef.current = nextTxs;
    setProjectItems(nextPi);
    setTransactions(nextTxs);
  }, [persistAndBroadcast, applyAccountBalanceChanges]);

  // --- Recurring Transactions ---
  const addRecurringTransaction = useCallback((transaction: Omit<RecurringTransaction, 'id'>) => {
    const id = generateId();
    const cleanedAliases = transaction.matchAliases
      ? Array.from(new Set(transaction.matchAliases.map(a => a.trim()).filter(Boolean)))
      : undefined;
    const nextRt: RecurringTransaction = {
      ...transaction,
      id,
      matchAliases: cleanedAliases && cleanedAliases.length > 0 ? cleanedAliases : undefined,
      variableAmount: !!transaction.variableAmount,
      isEstimate: !!transaction.isEstimate,
      ignoreDuringProjectDays: !!transaction.ignoreDuringProjectDays,
    };
    insertRecurringTransaction({
      id, description: nextRt.description, amount: nextRt.amount,
      currency: nextRt.currency, type: nextRt.type, frequency: nextRt.frequency,
      startDate: nextRt.startDate, anchorDate: nextRt.anchorDate ?? null, endDate: nextRt.endDate ?? null,
      category: nextRt.category ?? null, projectId: nextRt.projectId ?? null,
      estimateBudgetId: nextRt.estimateBudgetId ?? null,
      ignored: nextRt.ignored ? 1 : 0,
      accountId: nextRt.accountId ?? null,
      toAccountId: nextRt.toAccountId ?? null,
      matchAliases: serializeMatchAliases(nextRt.matchAliases),
      variableAmount: nextRt.variableAmount ? 1 : 0,
      isEstimate: nextRt.isEstimate ? 1 : 0,
      ignoreDuringProjectDays: nextRt.ignoreDuringProjectDays ? 1 : 0,
    });
    persistAndBroadcast();
    recurringRef.current = [...recurringRef.current, nextRt];
    setRecurringTransactions(recurringRef.current);
    return id;
  }, [persistAndBroadcast]);

  const updateRecurringTransaction = useCallback((transaction: RecurringTransaction) => {
    const cleanedAliases = transaction.matchAliases
      ? Array.from(new Set(transaction.matchAliases.map(a => a.trim()).filter(Boolean)))
      : undefined;
    const normalized: RecurringTransaction = {
      ...transaction,
      matchAliases: cleanedAliases && cleanedAliases.length > 0 ? cleanedAliases : undefined,
      variableAmount: !!transaction.variableAmount,
      isEstimate: !!transaction.isEstimate,
      ignoreDuringProjectDays: !!transaction.ignoreDuringProjectDays,
    };
    updateRecurringTransactionRow({
      id: normalized.id, description: normalized.description, amount: normalized.amount,
      currency: normalized.currency, type: normalized.type, frequency: normalized.frequency,
      startDate: normalized.startDate, anchorDate: normalized.anchorDate ?? null, endDate: normalized.endDate ?? null,
      category: normalized.category ?? null, projectId: normalized.projectId ?? null,
      estimateBudgetId: normalized.estimateBudgetId ?? null,
      ignored: normalized.ignored ? 1 : 0,
      accountId: normalized.accountId ?? null,
      toAccountId: normalized.toAccountId ?? null,
      matchAliases: serializeMatchAliases(normalized.matchAliases),
      variableAmount: normalized.variableAmount ? 1 : 0,
      isEstimate: normalized.isEstimate ? 1 : 0,
      ignoreDuringProjectDays: normalized.ignoreDuringProjectDays ? 1 : 0,
    });
    persistAndBroadcast();
    recurringRef.current = recurringRef.current.map(t => t.id === normalized.id ? normalized : t);
    setRecurringTransactions(recurringRef.current);
  }, [persistAndBroadcast]);

  const deleteRecurringTransaction = useCallback((id: string) => {
    deleteRecurringTransactionRow(id);
    const hadLinked = transactionsRef.current.some(t => t.recurringId === id);
    if (hadLinked) {
      transactionsRef.current = transactionsRef.current.map(t =>
        t.recurringId === id ? { ...t, recurringId: undefined } : t
      );
      setTransactions(transactionsRef.current);
    }
    persistAndBroadcast();
    recurringRef.current = recurringRef.current.filter(t => t.id !== id);
    setRecurringTransactions(recurringRef.current);
  }, [persistAndBroadcast]);

  // --- Categories ---
  const addCategory = useCallback((category: Omit<Category, 'id'>) => {
    const id = generateId();
    const row: Category = {
      id,
      name: category.name.trim(),
      color: category.color || '#64748b',
      icon: category.icon || 'Tag',
    };
    try {
      insertCategory(row);
      persistAndBroadcast();
      categoriesRef.current = [...categoriesRef.current, row];
      setCategories(categoriesRef.current);
    } catch (err) {
      console.error('Failed to insert category:', err);
    }
    return id;
  }, [persistAndBroadcast]);

  const updateCategory = useCallback((id: string, updates: Partial<Omit<Category, 'id'>>) => {
    const existing = categoriesRef.current.find(c => c.id === id || (updates.name && c.name.toLowerCase() === updates.name.trim().toLowerCase()));
    if (!existing) {
      console.warn('Category not found for update:', id);
      return;
    }

    const updated: Category = {
      id: existing.id,
      name: updates.name ? updates.name.trim() : existing.name,
      color: updates.color || existing.color || '#64748b',
      icon: updates.icon || existing.icon || 'Tag',
    };

    try {
      updateCategoryRow(updated);

      if (updates.name && updates.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
        const oldName = existing.name;
        const newName = updates.name.trim();
        renameCategoryInTransactions(oldName, newName);
        transactionsRef.current = transactionsRef.current.map(t => (t.category && t.category.toLowerCase() === oldName.toLowerCase()) ? { ...t, category: newName } : t);
        recurringRef.current = recurringRef.current.map(r => (r.category && r.category.toLowerCase() === oldName.toLowerCase()) ? { ...r, category: newName } : r);
        projectItemsRef.current = projectItemsRef.current.map(pi => (pi.category && pi.category.toLowerCase() === oldName.toLowerCase()) ? { ...pi, category: newName } : pi);
        setTransactions(transactionsRef.current);
        setRecurringTransactions(recurringRef.current);
        setProjectItems(projectItemsRef.current);
      }

      persistAndBroadcast();
      categoriesRef.current = categoriesRef.current.map(c => (c.id === existing.id || c.name.toLowerCase() === updated.name.toLowerCase()) ? updated : c);
      setCategories(categoriesRef.current);
    } catch (err) {
      console.error('Failed to update category:', err);
    }
  }, [persistAndBroadcast]);

  const deleteCategory = useCallback((id: string) => {
    const existing = categoriesRef.current.find(c => c.id === id);
    if (!existing) return;

    try {
      deleteCategoryRow(id);
      clearCategoryInTransactions(existing.name);
      persistAndBroadcast();

      transactionsRef.current = transactionsRef.current.map(t => t.category === existing.name ? { ...t, category: undefined } : t);
      recurringRef.current = recurringRef.current.map(r => r.category === existing.name ? { ...r, category: undefined } : r);
      projectItemsRef.current = projectItemsRef.current.map(pi => pi.category === existing.name ? { ...pi, category: undefined } : pi);
      categoriesRef.current = categoriesRef.current.filter(c => c.id !== id);
      setTransactions(transactionsRef.current);
      setRecurringTransactions(recurringRef.current);
      setProjectItems(projectItemsRef.current);
      setCategories(categoriesRef.current);
    } catch (err) {
      console.error('Failed to delete category:', err);
    }
  }, [persistAndBroadcast]);

  const reconcileAllPaid = useCallback(() => {
    const reconciledAt = new Date().toISOString();
    try {
      localStorage.setItem(LAST_RECONCILIATION_AT_KEY, reconciledAt);
    } catch { /* ignore */ }
    setStoredLastReconciliationAt(reconciledAt);

    let changed = false;

    const newProjectItems = projectItemsRef.current.map(item => {
      if (item.paid && !item.reconciled) {
        changed = true;
        const reconciledItem = { ...item, reconciled: true };
        updateProjectItemRow(projectItemToRow(reconciledItem));
        return reconciledItem;
      }
      return item;
    });

    const newTransactions = transactionsRef.current.map(tx => {
      if (tx.paid && !tx.reconciled) {
        changed = true;
        updateTransactionRow({
          id: tx.id, description: tx.description, amount: tx.amount,
          currency: tx.currency, type: tx.type, date: tx.date,
          paid: 1, category: tx.category ?? null, projectId: tx.projectId ?? null,
          estimateBudgetId: tx.estimateBudgetId ?? null,
          ignored: tx.ignored ? 1 : 0, reconciled: 1, source: tx.source || 'manual',
          accountId: tx.accountId ?? null,
          toAccountId: tx.toAccountId ?? null,
          needsReview: tx.needsReview ? 1 : 0,
          createdAt: tx.createdAt ?? null,
          recurringId: tx.recurringId ?? null,
          originalDescription: tx.originalDescription ?? null,
        });
        return { ...tx, reconciled: true };
      }
      return tx;
    });

    if (changed) {
      persistAndBroadcast();
      projectItemsRef.current = newProjectItems;
      transactionsRef.current = newTransactions;
      setProjectItems(newProjectItems);
      setTransactions(newTransactions);
    }
  }, [persistAndBroadcast]);

  const value: DataContextType = {
    loading,
    baseCurrency, setBaseCurrency,
    currencyMode, setCurrencyMode,
    currencyDisplayMode, setCurrencyDisplayMode,
    ratesVersion,
    projectionMonths, setProjectionMonths,
    projectionDate, setProjectionDate,
    projectCategoriesEnabled, setProjectCategoriesEnabled,
    projectsForecastMode, setProjectsForecastMode,
    overbudgetHeaderStyle, setOverbudgetHeaderStyle,
    transactionsLayout, setTransactionsLayout,
    dashboardForecastLayout, setDashboardForecastLayout,
    dashboardSeparateCurrentCash, setDashboardSeparateCurrentCash,
    reviewLayout, setReviewLayout,
    reviewSecondaryActionPlacement, setReviewSecondaryActionPlacement,
    reviewPrimaryButtonStyle, setReviewPrimaryButtonStyle,
    reviewPrimaryButtonIcon, setReviewPrimaryButtonIcon,
    reviewRules, setReviewRules,
    showOnboarding, completeOnboarding, openOnboarding,
    restoreFromBackup, restoreFromSqliteBytes, resetAllLocalData,
    accounts, addAccount, updateAccount, deleteAccount,
    projects, addProject, updateProject, deleteProject,
    projectItems, addProjectItem, updateProjectItem, deleteProjectItem, mergeTransactionWithProjectItem,
    transactions, addTransaction, updateTransaction, updateTransactionsBatch, deleteTransaction, deleteTransactionsBatch,
    recurringTransactions, addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction,
    categories, addCategory, updateCategory, deleteCategory,
    reconcileAllPaid,
    lastReconciliationAt,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
