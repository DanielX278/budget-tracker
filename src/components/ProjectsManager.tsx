import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  Check,
  FolderOpen,
  Gift,
  Info,
  Repeat,
  ShieldAlert,
  Tag,
  Unlink,
  X,
} from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useCashPreviewActions } from '@/contexts/CashPreviewContext';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import type {
  Project,
  ProjectItem,
  Currency,
  TransactionType,
  RecurrenceFrequency,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';
import { COMMON_CURRENCIES, SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';

const OTHER_CURRENCIES = SUPPORTED_CURRENCIES.filter(
  (c) => !COMMON_CURRENCIES.includes(c),
);
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MathInput } from '@/components/ui/MathInput';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { QuickCalcOverlay } from '@/components/projects/QuickCalcOverlay';
import { ProjectHub } from '@/components/projects/ProjectHub';
import { ProjectWorkspace } from '@/components/projects/ProjectWorkspace';
import { useRecentlySettled } from '@/lib/expense-status';
import { getNextRecurringOccurrence } from '@/lib/recurring-matcher';
import {
  computeProjectStats,
  getProjectionHorizonDateStr,
} from '@/lib/project-cash-preview';
import {
  getInMemoryQuickCalcState,
  setInMemoryQuickCalcState,
  hasInMemoryQuickCalcContent,
  type QuickCalcState,
} from '@/lib/quick-calc';
import {
  cn,
  evaluateMathExpression,
  isMathOperation,
  normalizeMathExpression,
  formatMathFormulaDisplay,
  formatDisplayDate,
} from '@/lib/utils';
import { toast } from 'sonner';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface ProjectsManagerProps {
  initialProjectId?: string | null;
  onInitialProjectConsumed?: () => void;
}

export function ProjectsManager({ initialProjectId, onInitialProjectConsumed }: ProjectsManagerProps = {}) {
  const {
    projects, addProject, updateProject, deleteProject,
    projectItems, addProjectItem, updateProjectItem, deleteProjectItem,
    accounts, transactions, addTransaction,
    recurringTransactions, addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction,
    categories, projectCategoriesEnabled,
    projectsForecastMode,
    projectionDate, projectionMonths,
    baseCurrency, ratesVersion,
  } = useData();
  const { clearPreview, triggerPulse } = useCashPreviewActions();
  const { settledIds, triggerIfSettling } = useRecentlySettled();

  // Active workspace navigation (null = Project Hub)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId ?? null);

  useEffect(() => {
    if (!initialProjectId) return;
    if (projects.some((p) => p.id === initialProjectId)) {
      setSelectedProjectId(initialProjectId);
    }
    onInitialProjectConsumed?.();
  }, [initialProjectId, projects, onInitialProjectConsumed]);

  useEffect(() => {
    return () => {
      clearPreview();
    };
  }, [clearPreview]);

  const horizonDateStr = useMemo(
    () => getProjectionHorizonDateStr(projectionDate, projectionMonths),
    [projectionDate, projectionMonths],
  );

  const existingCategories = useMemo(
    () => categories.map((c) => c.name).filter(Boolean),
    [categories],
  );

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId],
  );

  // Project / Wishlist dialog
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectStartDate, setProjectStartDate] = useState('');
  const [projectEndDate, setProjectEndDate] = useState('');
  const [projectDefaultCurrency, setProjectDefaultCurrency] = useState<Currency>(baseCurrency);
  const [projectDialogType, setProjectDialogType] = useState<'project' | 'wishlist'>('project');

  // Item / Recurring dialog
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [itemDialogMode, setItemDialogMode] = useState<'one-off' | 'recurring'>('one-off');
  const [editingItem, setEditingItem] = useState<ProjectItem | null>(null);
  const [editingRecurring, setEditingRecurring] = useState<RecurringTransaction | null>(null);
  const [itemForm, setItemForm] = useState({
    projectId: '',
    parentEstimateId: '' as string | undefined,
    description: '',
    amount: '',
    currency: baseCurrency,
    type: 'expense' as TransactionType,
    paid: false,
    paidDate: '',
    date: '',
    category: '',
  });
  const [recurringForm, setRecurringForm] = useState({
    projectId: '',
    estimateBudgetId: '' as string | undefined,
    description: '',
    amount: '',
    currency: baseCurrency,
    type: 'expense' as TransactionType,
    frequency: 'monthly' as RecurrenceFrequency,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    category: '',
    accountId: '' as string | undefined,
    variableAmount: true,
  });

  // Budget (Estimate) dialog
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<ProjectItem | null>(null);
  const [budgetForm, setBudgetForm] = useState({
    projectId: '',
    description: '',
    amount: '',
    amountFormula: '',
    currency: baseCurrency,
    type: 'expense' as TransactionType,
    date: '',
    category: '',
  });

  // Expanded budgets & recurring blocks
  const [expandedBudgets, setExpandedBudgets] = useState<Set<string>>(new Set());
  const [expandedRecurring, setExpandedRecurring] = useState<Set<string>>(new Set());

  // Delete / remove dialogs
  const [deleteProjectDialogOpen, setDeleteProjectDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleteItemDialogOpen, setDeleteItemDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<ProjectItem | null>(null);
  const [recurringToRemove, setRecurringToRemove] = useState<RecurringTransaction | null>(null);

  // Todoist Sync
  const [isSyncingTodoist, setIsSyncingTodoist] = useState(false);

  // Safety buffer % / manual dialog
  const [emergencyDialogProject, setEmergencyDialogProject] = useState<Project | null>(null);
  const [emergencyInputMode, setEmergencyInputMode] = useState<'percent' | 'manual'>('percent');
  const [emergencyPercentInput, setEmergencyPercentInput] = useState('10');
  const [emergencyCustomPctActive, setEmergencyCustomPctActive] = useState(false);
  const [emergencyManualInput, setEmergencyManualInput] = useState('');
  const [emergencyManualCurrency, setEmergencyManualCurrency] = useState<Currency>(baseCurrency);
  const [emergencyCurrencyOpen, setEmergencyCurrencyOpen] = useState(false);
  const emergencyCurrencyCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (emergencyCurrencyCloseTimerRef.current) clearTimeout(emergencyCurrencyCloseTimerRef.current);
    };
  }, []);

  const openEmergencyCurrencyMenu = () => {
    if (emergencyCurrencyCloseTimerRef.current) {
      clearTimeout(emergencyCurrencyCloseTimerRef.current);
      emergencyCurrencyCloseTimerRef.current = null;
    }
    setEmergencyCurrencyOpen(true);
  };

  const scheduleCloseEmergencyCurrencyMenu = () => {
    if (emergencyCurrencyCloseTimerRef.current) clearTimeout(emergencyCurrencyCloseTimerRef.current);
    emergencyCurrencyCloseTimerRef.current = setTimeout(() => {
      setEmergencyCurrencyOpen(false);
      emergencyCurrencyCloseTimerRef.current = null;
    }, 120);
  };

  // Quick Calc overlay
  const [quickCalcOpen, setQuickCalcOpen] = useState(false);
  const [quickCalcState, setQuickCalcStateRaw] = useState<QuickCalcState>(() => getInMemoryQuickCalcState());
  const setQuickCalcState: React.Dispatch<React.SetStateAction<QuickCalcState>> = useCallback((action) => {
    setQuickCalcStateRaw((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      setInMemoryQuickCalcState(next);
      return next;
    });
  }, []);
  const quickCalcHasContent = useMemo(
    () => hasInMemoryQuickCalcContent(quickCalcState),
    [quickCalcState],
  );

  const toggleExpandBudget = useCallback((id: string) => {
    setExpandedBudgets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleExpandRecurring = useCallback((id: string) => {
    setExpandedRecurring((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const getProjectStats = useCallback(
    (projectId: string) => {
      void ratesVersion;
      const project = projects.find((p) => p.id === projectId);
      if (!project) {
        return {
          total: 0,
          paid: 0,
          unpaid: 0,
          count: 0,
          totalExpenses: 0,
          totalRevenues: 0,
          emergencyAmount: 0,
          effectiveTotal: 0,
        };
      }
      return computeProjectStats({
        project,
        projectItems,
        transactions,
        recurringTransactions,
        baseCurrency,
      });
    },
    [projects, projectItems, transactions, recurringTransactions, baseCurrency, ratesVersion],
  );

  const handleOpenProject = useCallback((projectId: string) => {
    clearPreview();
    setSelectedProjectId(projectId);
  }, [clearPreview]);

  const handleBackToHub = useCallback(() => {
    clearPreview();
    setSelectedProjectId(null);
  }, [clearPreview]);

  // ── Safety Buffer & Lock Plan ────────────────────────────────────────
  const handleEmergencyButtonClick = useCallback(
    (project: Project) => {
      const initialPct = project.emergencyPercent ? String(project.emergencyPercent) : '10';
      const isPreset = ['5', '10', '15', '20'].includes(initialPct);
      setEmergencyDialogProject(project);
      setEmergencyInputMode('percent');
      setEmergencyPercentInput(initialPct);
      setEmergencyCustomPctActive(!isPreset);
      setEmergencyManualInput('');
      setEmergencyManualCurrency(project.defaultCurrency || baseCurrency);
      setEmergencyCurrencyOpen(false);
    },
    [baseCurrency],
  );

  const handleEmergencySubmit = useCallback(() => {
    if (!emergencyDialogProject) return;

    let amount = 0;
    let bufferCurrency: Currency = baseCurrency;
    if (emergencyInputMode === 'manual') {
      const parsedManual = parseFloat(emergencyManualInput);
      if (isNaN(parsedManual) || parsedManual <= 0) {
        toast.error('Please enter a valid emergency buffer amount');
        return;
      }
      amount = Math.round(parsedManual * 100) / 100;
      bufferCurrency = emergencyManualCurrency;
    } else {
      const parsed = parseFloat(emergencyPercentInput);
      if (isNaN(parsed) || parsed <= 0 || parsed > 1000) {
        toast.error('Please enter a valid percentage (e.g. 10 or 15)');
        return;
      }
      const stats = getProjectStats(emergencyDialogProject.id);
      amount = Math.round(Math.max(0, stats.total) * (parsed / 100) * 100) / 100;
      if (amount <= 0) {
        updateProject({ ...emergencyDialogProject, emergencyPercent: parsed });
        toast.success(`Set ${parsed}% emergency buffer (applies once items are added)`);
        setEmergencyDialogProject(null);
        return;
      }
    }

    addProjectItem({
      projectId: emergencyDialogProject.id,
      description: 'Emergency buffer',
      amount,
      currency: bufferCurrency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      isEmergency: true,
    });
    if (emergencyDialogProject.emergencyPercent) {
      updateProject({ ...emergencyDialogProject, emergencyPercent: undefined });
    }
    if (!emergencyDialogProject.ignored) {
      const amountBase = convertCurrency(amount, bufferCurrency, baseCurrency);
      triggerPulse({ currentDelta: 0, projectedDelta: -amountBase });
    }
    toast.success(`Added emergency buffer (${formatCurrency(amount, bufferCurrency)})`);
    setEmergencyDialogProject(null);
  }, [
    emergencyDialogProject,
    emergencyInputMode,
    emergencyPercentInput,
    emergencyManualInput,
    emergencyManualCurrency,
    updateProject,
    getProjectStats,
    addProjectItem,
    baseCurrency,
    triggerPulse,
  ]);

  const handleToggleBudgetDone = useCallback(
    (item: ProjectItem) => {
      const nextClosed = !item.closed;
      updateProjectItem({ ...item, closed: nextClosed });
      if (nextClosed) {
        toast.success(`Marked "${item.description}" done`);
      } else {
        toast.info(`Reopened "${item.description}"`);
      }
    },
    [updateProjectItem],
  );

  const handleToggleExcludeFromEmergency = useCallback(
    (item: ProjectItem) => {
      const nextExcluded = !item.excludeFromEmergency;
      updateProjectItem({ ...item, excludeFromEmergency: nextExcluded });
      if (nextExcluded) {
        toast.info(`"${item.description}" overbudget will not use the emergency buffer`);
      } else {
        toast.success(`"${item.description}" overbudget covered by emergency buffer`);
      }
    },
    [updateProjectItem],
  );

  const handleJumpToBudget = useCallback((budgetId: string) => {
    setExpandedBudgets((prev) => {
      if (prev.has(budgetId)) return prev;
      const next = new Set(prev);
      next.add(budgetId);
      return next;
    });
    requestAnimationFrame(() => {
      document.getElementById(`project-item-${budgetId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
  }, []);

  const handleToggleLockPlan = useCallback(
    (project: Project) => {
      if (project.budgetBaseline != null) {
        updateProject({
          ...project,
          budgetBaseline: undefined,
          budgetBaselineCurrency: undefined,
          budgetLockedAt: undefined,
        });
        toast.info(`Unlocked plan for "${project.name}"`);
        return;
      }

      const stats = getProjectStats(project.id);
      const hasExistingEmergencyEst = projectItems.some(
        (i) => i.projectId === project.id && i.isEstimate && i.isEmergency && !i.ignored,
      );
      const emergencyPct =
        !hasExistingEmergencyEst && project.emergencyPercent && project.emergencyPercent > 0
          ? project.emergencyPercent
          : 0;
      const emergencyAmount = emergencyPct > 0 ? Math.max(0, stats.total) * (emergencyPct / 100) : 0;
      const roundedEmergency = Math.round(emergencyAmount * 100) / 100;
      const baseline = Math.round((stats.total + roundedEmergency) * 100) / 100;
      const today = new Date().toISOString().slice(0, 10);

      if (emergencyPct > 0 && roundedEmergency > 0) {
        addProjectItem({
          projectId: project.id,
          description: 'Emergency buffer',
          amount: roundedEmergency,
          currency: baseCurrency,
          type: 'expense',
          paid: false,
          isEstimate: true,
          isEmergency: true,
        });
      }

      updateProject({
        ...project,
        emergencyPercent: undefined,
        budgetBaseline: baseline,
        budgetBaselineCurrency: baseCurrency,
        budgetLockedAt: today,
      });

      toast.success(`Plan locked at ${formatCurrency(baseline, baseCurrency)}`);
    },
    [getProjectStats, projectItems, addProjectItem, updateProject, baseCurrency],
  );

  // ── Project CRUD ─────────────────────────────────────────────────────
  const openAddProject = useCallback(() => {
    setEditingProject(null);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setProjectDefaultCurrency(baseCurrency);
    setProjectDialogType('project');
    setProjectDialogOpen(true);
  }, [baseCurrency]);

  const openAddWishlist = useCallback(() => {
    setEditingProject(null);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setProjectDefaultCurrency(baseCurrency);
    setProjectDialogType('wishlist');
    setProjectDialogOpen(true);
  }, [baseCurrency]);

  const openEditProject = useCallback((project: Project) => {
    setEditingProject(project);
    setProjectName(project.name);
    setProjectStartDate(project.startDate || '');
    setProjectEndDate(project.endDate || '');
    setProjectDefaultCurrency(project.defaultCurrency || baseCurrency);
    setProjectDialogType(project.name.toLowerCase().includes('wishlist') ? 'wishlist' : 'project');
    setProjectDialogOpen(true);
  }, [baseCurrency]);

  const handleToggleProjectType = useCallback(() => {
    if (projectDialogType === 'project') {
      setProjectDialogType('wishlist');
      setProjectName((prev) => {
        const trimmed = prev.trim();
        if (!trimmed) return 'Wishlist';
        if (trimmed.toLowerCase().includes('wishlist')) return trimmed;
        return `${trimmed} Wishlist`;
      });
    } else {
      setProjectDialogType('project');
      setProjectName((prev) => {
        const stripped = prev.replace(/\s*wishlist/gi, '').trim();
        return stripped || 'Project';
      });
    }
  }, [projectDialogType]);

  const handleProjectSubmit = useCallback(() => {
    const trimmed = projectName.trim();
    if (!trimmed) {
      toast.error(projectDialogType === 'wishlist' ? 'Please enter a wishlist name' : 'Please enter a project name');
      return;
    }

    let finalName = trimmed;
    if (projectDialogType === 'wishlist') {
      if (!trimmed.toLowerCase().includes('wishlist')) {
        finalName = `${trimmed} Wishlist`;
      }
    } else {
      const stripped = trimmed.replace(/\s*wishlist/gi, '').trim();
      finalName = stripped || trimmed;
    }

    if (projectStartDate && projectEndDate && projectEndDate < projectStartDate) {
      toast.error('End date cannot be earlier than start date');
      return;
    }

    const startDate = projectDialogType === 'project' && projectStartDate ? projectStartDate : undefined;
    const endDate = projectDialogType === 'project' && projectEndDate ? projectEndDate : undefined;

    if (editingProject) {
      updateProject({
        ...editingProject,
        name: finalName,
        startDate,
        endDate,
        defaultCurrency: projectDefaultCurrency,
      });
      toast.success(projectDialogType === 'wishlist' ? 'Wishlist updated' : 'Project updated');
    } else {
      // New wishlists default to off-forecast (safe sandbox)
      const createdId = addProject({
        name: finalName,
        startDate,
        endDate,
        defaultCurrency: projectDefaultCurrency,
        ignored: projectDialogType === 'wishlist' ? true : false,
      });
      toast.success(
        projectDialogType === 'wishlist'
          ? 'Wishlist created (off forecast)'
          : 'Project created',
      );
      setSelectedProjectId(createdId);
    }
    setProjectDialogOpen(false);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setProjectDefaultCurrency(baseCurrency);
    setEditingProject(null);
  }, [projectName, projectStartDate, projectEndDate, projectDefaultCurrency, projectDialogType, editingProject, addProject, updateProject, baseCurrency]);

  const confirmDeleteProject = useCallback(() => {
    if (projectToDelete) {
      const deletedId = projectToDelete.id;
      deleteProject(deletedId);
      if (selectedProjectId === deletedId) {
        setSelectedProjectId(null);
      }
      toast.success('Project deleted');
      setDeleteProjectDialogOpen(false);
      setProjectToDelete(null);
    }
  }, [projectToDelete, deleteProject, selectedProjectId]);

  // ── Quick Add & Item / Recurring CRUD ────────────────────────────────
  const handleQuickAddStandalone = useCallback(
    (opts: {
      paid: boolean;
      ignored: boolean;
      description: string;
      amount: number;
      currency: Currency;
      type?: 'expense' | 'revenue';
    }) => {
      if (!selectedProject) return;
      const todayStr = new Date().toISOString().split('T')[0];
      const itemType = opts.type ?? 'expense';
      addProjectItem({
        projectId: selectedProject.id,
        description: opts.description,
        amount: opts.amount,
        currency: opts.currency,
        type: itemType,
        paid: opts.paid,
        paidDate: opts.paid ? todayStr : undefined,
        ignored: opts.ignored,
        isEstimate: false,
      });

      if (!opts.ignored) {
        const amtBase = convertCurrency(opts.amount, opts.currency, baseCurrency);
        const sign = itemType === 'revenue' ? 1 : -1;
        if (opts.paid) {
          triggerPulse({ currentDelta: amtBase * sign, projectedDelta: amtBase * sign });
        } else if (!selectedProject.ignored) {
          triggerPulse({ currentDelta: 0, projectedDelta: amtBase * sign });
        }
      }
    },
    [selectedProject, addProjectItem, baseCurrency, triggerPulse],
  );

  const handleQuickAddBudgetChild = useCallback(
    (
      budget: ProjectItem,
      paid: boolean,
      description: string,
      amount: number,
      currency: Currency,
      type?: 'expense' | 'revenue',
    ) => {
      if (!selectedProject) return;
      const todayStr = new Date().toISOString().split('T')[0];
      const itemType = type ?? budget.type;
      addProjectItem({
        projectId: selectedProject.id,
        parentEstimateId: budget.id,
        description,
        amount,
        currency,
        type: itemType,
        paid,
        paidDate: paid ? todayStr : undefined,
        category: budget.category,
        isEstimate: false,
      });

      if (paid) {
        const amtBase = convertCurrency(amount, currency, baseCurrency);
        const sign = itemType === 'revenue' ? 1 : -1;
        const parentActive = !selectedProject.ignored && !budget.ignored;
        triggerPulse({ currentDelta: amtBase * sign, projectedDelta: parentActive ? 0 : amtBase * sign });
      }
    },
    [selectedProject, addProjectItem, baseCurrency, triggerPulse],
  );

  const openAddItemDialog = useCallback(
    (opts: {
      projectId: string;
      paid: boolean;
      parentEstimateId?: string;
      mode?: 'one-off' | 'recurring';
      prefill?: { description: string; amount: string; currency?: Currency };
    }) => {
      const proj = projects.find((p) => p.id === opts.projectId);
      const parentEst = opts.parentEstimateId
        ? projectItems.find((i) => i.id === opts.parentEstimateId)
        : undefined;
      const defaultCur = opts.prefill?.currency || parentEst?.currency || proj?.defaultCurrency || baseCurrency;
      const todayStr = new Date().toISOString().split('T')[0];
      setEditingItem(null);
      setEditingRecurring(null);
      setItemDialogMode(opts.mode ?? 'one-off');
      setItemForm({
        projectId: opts.projectId,
        parentEstimateId: opts.parentEstimateId,
        description: opts.prefill?.description ?? '',
        amount: opts.prefill?.amount ?? '',
        currency: defaultCur,
        type: parentEst?.type || 'expense',
        paid: opts.paid,
        paidDate: opts.paid ? todayStr : '',
        date: '',
        category: parentEst?.category || '',
      });
      setRecurringForm({
        projectId: opts.projectId,
        estimateBudgetId: opts.parentEstimateId,
        description: opts.prefill?.description ?? '',
        amount: opts.prefill?.amount ?? '',
        currency: defaultCur,
        type: parentEst?.type || 'expense',
        frequency: 'monthly',
        startDate: proj?.startDate || todayStr,
        endDate: '',
        category: parentEst?.category || '',
        accountId: undefined,
        variableAmount: true,
      });
      if (opts.parentEstimateId) {
        setExpandedBudgets((prev) => new Set(prev).add(opts.parentEstimateId!));
      }
      setItemDialogOpen(true);
    },
    [baseCurrency, projectItems, projects],
  );

  const openEditItem = useCallback((item: ProjectItem) => {
    setEditingItem(item);
    setEditingRecurring(null);
    setItemDialogMode('one-off');
    setItemForm({
      projectId: item.projectId,
      parentEstimateId: item.parentEstimateId,
      description: item.description,
      amount: item.amount.toString(),
      currency: item.currency,
      type: item.type,
      paid: item.paid,
      paidDate: item.paidDate || '',
      date: item.date || '',
      category: item.category || '',
    });
    setItemDialogOpen(true);
  }, []);

  const openEditRecurring = useCallback((rt: RecurringTransaction) => {
    setEditingItem(null);
    setEditingRecurring(rt);
    setItemDialogMode('recurring');
    setRecurringForm({
      projectId: rt.projectId || '',
      estimateBudgetId: rt.estimateBudgetId,
      description: rt.description,
      amount: rt.amount.toString(),
      currency: rt.currency,
      type: rt.type,
      frequency: rt.frequency,
      startDate: rt.startDate,
      endDate: rt.endDate || '',
      category: rt.category || '',
      accountId: rt.accountId,
      variableAmount: Boolean(rt.variableAmount),
    });
    setItemDialogOpen(true);
  }, []);

  const handleSwitchItemDialogMode = useCallback(
    (nextMode: 'one-off' | 'recurring') => {
      if (nextMode === itemDialogMode) return;
      if (nextMode === 'recurring') {
        const proj = projects.find((p) => p.id === itemForm.projectId);
        setRecurringForm((prev) => ({
          ...prev,
          projectId: itemForm.projectId,
          estimateBudgetId: itemForm.parentEstimateId,
          description: itemForm.description,
          amount: itemForm.amount,
          currency: itemForm.currency,
          type: itemForm.type,
          category: itemForm.category,
          startDate: itemForm.date || prev.startDate || proj?.startDate || new Date().toISOString().split('T')[0],
        }));
      } else {
        setItemForm((prev) => ({
          ...prev,
          projectId: recurringForm.projectId,
          parentEstimateId: recurringForm.estimateBudgetId,
          description: recurringForm.description,
          amount: recurringForm.amount,
          currency: recurringForm.currency,
          type: recurringForm.type,
          category: recurringForm.category,
        }));
      }
      setItemDialogMode(nextMode);
    },
    [itemDialogMode, itemForm, recurringForm, projects],
  );

  const handleItemSubmit = useCallback(() => {
    const amount = evaluateMathExpression(itemForm.amount);
    if (!itemForm.description.trim() || isNaN(amount) || !itemForm.projectId) {
      toast.error('Please enter a valid description and amount');
      return;
    }
    const cleanCategory = itemForm.category.trim() || undefined;
    if (editingItem) {
      updateProjectItem({
        ...editingItem,
        description: itemForm.description.trim(),
        amount,
        currency: itemForm.currency,
        type: itemForm.type,
        paid: itemForm.paid,
        projectId: itemForm.projectId,
        parentEstimateId: itemForm.parentEstimateId,
        paidDate: itemForm.paid ? itemForm.paidDate || new Date().toISOString().split('T')[0] : undefined,
        date: itemForm.date ? itemForm.date : undefined,
        category: cleanCategory,
        isEstimate: false,
      });
      toast.success('Item updated');
    } else {
      addProjectItem({
        projectId: itemForm.projectId,
        parentEstimateId: itemForm.parentEstimateId,
        description: itemForm.description.trim(),
        amount,
        currency: itemForm.currency,
        type: itemForm.type,
        paid: itemForm.paid,
        paidDate: itemForm.paid ? itemForm.paidDate || new Date().toISOString().split('T')[0] : undefined,
        date: itemForm.date ? itemForm.date : undefined,
        category: cleanCategory,
        isEstimate: false,
      });
      toast.success('Item added');
    }
    setItemDialogOpen(false);
    setEditingItem(null);
  }, [itemForm, editingItem, addProjectItem, updateProjectItem]);

  const handleRecurringSubmit = useCallback(() => {
    const amount = evaluateMathExpression(recurringForm.amount);
    if (!recurringForm.description.trim() || isNaN(amount) || !recurringForm.projectId) {
      toast.error('Please enter a valid description and amount');
      return;
    }
    if (!recurringForm.startDate) {
      toast.error('Please select a start date');
      return;
    }
    if (recurringForm.endDate && recurringForm.endDate < recurringForm.startDate) {
      toast.error('End date cannot be earlier than start date');
      return;
    }

    const cleanCategory = recurringForm.category.trim() || undefined;
    if (editingRecurring) {
      updateRecurringTransaction({
        ...editingRecurring,
        description: recurringForm.description.trim(),
        amount,
        currency: recurringForm.currency,
        type: recurringForm.type,
        frequency: recurringForm.frequency,
        startDate: recurringForm.startDate,
        endDate: recurringForm.endDate || undefined,
        category: cleanCategory,
        projectId: recurringForm.projectId || undefined,
        estimateBudgetId: recurringForm.projectId ? recurringForm.estimateBudgetId || undefined : undefined,
        accountId: recurringForm.accountId || undefined,
        variableAmount: recurringForm.variableAmount,
      });
      toast.success('Recurring updated');
    } else {
      addRecurringTransaction({
        description: recurringForm.description.trim(),
        amount,
        currency: recurringForm.currency,
        type: recurringForm.type,
        frequency: recurringForm.frequency,
        startDate: recurringForm.startDate,
        endDate: recurringForm.endDate || undefined,
        category: cleanCategory,
        projectId: recurringForm.projectId,
        estimateBudgetId: recurringForm.estimateBudgetId || undefined,
        accountId: recurringForm.accountId || undefined,
        variableAmount: recurringForm.variableAmount,
        isEstimate: false,
      });
      toast.success('Recurring added');
    }

    setItemDialogOpen(false);
    setEditingRecurring(null);
    setItemDialogMode('one-off');
  }, [recurringForm, editingRecurring, addRecurringTransaction, updateRecurringTransaction]);

  const handlePayRecurringToday = useCallback(
    (rt: RecurringTransaction) => {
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
      const verb = rt.type === 'revenue' ? 'Received' : 'Paid';
      if (nextOccurrence) {
        toast.success(
          `${verb} "${rt.description}" — next: ${formatDisplayDate(formatYMD(nextOccurrence))}`,
        );
      } else {
        toast.success(`${verb} "${rt.description}"`);
      }
    },
    [addTransaction, updateRecurringTransaction, transactions],
  );

  // ── Budget Dialog CRUD ───────────────────────────────────────────────
  const openAddBudgetDialog = useCallback(
    (projectId: string) => {
      const proj = projects.find((p) => p.id === projectId);
      setEditingBudget(null);
      setBudgetForm({
        projectId,
        description: '',
        amount: '',
        amountFormula: '',
        currency: proj?.defaultCurrency || baseCurrency,
        type: 'expense',
        date: '',
        category: '',
      });
      setBudgetDialogOpen(true);
    },
    [baseCurrency, projects],
  );

  const openEditBudgetDialog = useCallback((item: ProjectItem) => {
    setEditingBudget(item);
    setBudgetForm({
      projectId: item.projectId,
      description: item.description,
      amount: item.amountFormula || item.amount.toString(),
      amountFormula: item.amountFormula || '',
      currency: item.currency,
      type: item.type,
      date: item.date || '',
      category: item.category || '',
    });
    setBudgetDialogOpen(true);
  }, []);

  const handleBudgetSubmit = useCallback(() => {
    const amount = evaluateMathExpression(budgetForm.amount);
    if (!budgetForm.description.trim() || isNaN(amount) || !budgetForm.projectId) {
      toast.error('Please enter a valid budget name and amount');
      return;
    }
    const resolvedFormula = isMathOperation(budgetForm.amount)
      ? normalizeMathExpression(budgetForm.amount)
      : budgetForm.amountFormula || undefined;
    const cleanCategory = budgetForm.category.trim() || undefined;
    if (editingBudget) {
      updateProjectItem({
        ...editingBudget,
        description: budgetForm.description.trim(),
        amount,
        amountFormula: resolvedFormula,
        currency: budgetForm.currency,
        type: budgetForm.type,
        projectId: budgetForm.projectId,
        date: budgetForm.date ? budgetForm.date : undefined,
        category: cleanCategory,
        isEstimate: true,
      });
      toast.success('Budget updated');
    } else {
      addProjectItem({
        projectId: budgetForm.projectId,
        description: budgetForm.description.trim(),
        amount,
        amountFormula: resolvedFormula,
        currency: budgetForm.currency,
        type: budgetForm.type,
        paid: false,
        date: budgetForm.date ? budgetForm.date : undefined,
        category: cleanCategory,
        isEstimate: true,
      });
      const proj = projects.find((p) => p.id === budgetForm.projectId);
      if (proj && !proj.ignored) {
        const amtBase = convertCurrency(amount, budgetForm.currency, baseCurrency);
        triggerPulse({
          currentDelta: 0,
          projectedDelta: budgetForm.type === 'revenue' ? amtBase : -amtBase,
        });
      }
      toast.success('Budget added');
    }
    setBudgetDialogOpen(false);
    setEditingBudget(null);
  }, [budgetForm, editingBudget, addProjectItem, updateProjectItem, projects, baseCurrency, triggerPulse]);

  // ── Item & Project State Toggles ─────────────────────────────────────
  const handleToggleItemPaid = useCallback(
    (item: ProjectItem) => {
      const isNowPaid = !item.paid;
      triggerIfSettling(item.id, item.paid);
      updateProjectItem({
        ...item,
        paid: isNowPaid,
        ignored: isNowPaid && item.ignored ? false : item.ignored,
        paidDate: isNowPaid ? new Date().toISOString().split('T')[0] : undefined,
      });
    },
    [triggerIfSettling, updateProjectItem],
  );

  const handleToggleItemForecast = useCallback(
    (item: ProjectItem) => {
      updateProjectItem({ ...item, ignored: !item.ignored });
    },
    [updateProjectItem],
  );

  const handlePromoteIdeaToPaid = useCallback(
    (item: ProjectItem) => {
      const todayStr = new Date().toISOString().split('T')[0];
      updateProjectItem({
        ...item,
        ignored: false,
        paid: true,
        paidDate: todayStr,
      });
      if (selectedProject && !selectedProject.ignored) {
        const amtBase = convertCurrency(item.amount, item.currency, baseCurrency);
        const sign = item.type === 'revenue' ? 1 : -1;
        triggerPulse({ currentDelta: amtBase * sign, projectedDelta: amtBase * sign });
      }
    },
    [updateProjectItem, selectedProject, baseCurrency, triggerPulse],
  );

  const handleToggleRecurringForecast = useCallback(
    (rt: RecurringTransaction) => {
      updateRecurringTransaction({ ...rt, ignored: !rt.ignored });
    },
    [updateRecurringTransaction],
  );

  const handleToggleProjectForecast = useCallback(
    (project: Project) => {
      updateProject({ ...project, ignored: !project.ignored });
    },
    [updateProject],
  );

  const handleToggleProjectArchived = useCallback(
    (project: Project) => {
      const isNowArchived = !project.archived;
      updateProject({ ...project, archived: isNowArchived });
      toast.success(isNowArchived ? 'Project archived' : 'Project restored');
    },
    [updateProject],
  );

  const confirmDeleteItem = useCallback(() => {
    if (itemToDelete) {
      deleteProjectItem(itemToDelete.id);
      toast.success(itemToDelete.isEstimate ? 'Budget deleted' : 'Item deleted');
      setDeleteItemDialogOpen(false);
      setItemToDelete(null);
    }
  }, [itemToDelete, deleteProjectItem]);

  const handleUnlinkRecurring = useCallback(() => {
    if (!recurringToRemove) return;
    updateRecurringTransaction({
      ...recurringToRemove,
      projectId: undefined,
      estimateBudgetId: undefined,
    });
    toast.success(`Unlinked "${recurringToRemove.description}" from project`);
    setRecurringToRemove(null);
  }, [recurringToRemove, updateRecurringTransaction]);

  const handleDeleteRecurringCompletely = useCallback(() => {
    if (!recurringToRemove) return;
    deleteRecurringTransaction(recurringToRemove.id);
    toast.success(`Deleted "${recurringToRemove.description}"`);
    setRecurringToRemove(null);
  }, [recurringToRemove, deleteRecurringTransaction]);

  // ── Todoist Sync ─────────────────────────────────────────────────────
  const handleSyncTodoist = useCallback(async () => {
    const token = localStorage.getItem('budgetTracker_todoistToken');
    const projectId = localStorage.getItem('budgetTracker_todoistProjectId');

    if (!token || !projectId) {
      toast.error('Todoist integration not configured. Open Settings to connect it.');
      return;
    }

    setIsSyncingTodoist(true);
    let wishlistProject = projects.find((p) => p.name.toLowerCase().includes('wishlist'));

    try {
      const response = await fetch(`https://api.todoist.com/api/v1/tasks?project_id=${projectId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new Error(`Failed to fetch tasks: ${response.status} ${response.statusText} - ${errorText}`);
      }

      interface TodoistWishlistTask {
        content: string;
        checked?: boolean;
        is_completed?: boolean;
      }
      const data = (await response.json()) as TodoistWishlistTask[] | { results?: TodoistWishlistTask[] };
      const tasks: TodoistWishlistTask[] = Array.isArray(data) ? data : data.results || [];

      if (!wishlistProject) {
        const id = addProject({ name: 'Wishlist', ignored: true });
        wishlistProject = { id, name: 'Wishlist', ignored: true };
      }

      let importedCount = 0;
      for (const task of tasks) {
        if (projectItems.some((i) => i.projectId === wishlistProject!.id && i.description === task.content)) {
          continue;
        }

        const words = task.content.split(' ');
        const lastWord = words[words.length - 1];
        let amount = 0;
        let description = task.content;

        const parsedAmount = parseFloat(lastWord);
        if (!isNaN(parsedAmount) && parsedAmount > 0) {
          amount = parsedAmount;
          description = words.slice(0, -1).join(' ');
        }

        const isPaid = task.checked === true || task.is_completed === true;

        addProjectItem({
          projectId: wishlistProject!.id,
          description,
          amount,
          currency: baseCurrency,
          type: 'expense',
          paid: isPaid,
          isEstimate: false,
        });
        importedCount++;
      }

      if (importedCount > 0) {
        toast.success(`Imported ${importedCount} item(s) from Todoist`);
      } else {
        toast.info('Todoist sync complete: no new items');
      }
    } catch (err: unknown) {
      console.error('Todoist sync error:', err);
      toast.error(`Sync failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsSyncingTodoist(false);
    }
  }, [projects, projectItems, addProject, addProjectItem, baseCurrency]);

  const activeProjects = useMemo(
    () => projects.filter((p) => !p.archived && !p.name.toLowerCase().includes('wishlist')),
    [projects],
  );
  const wishlistProjects = useMemo(
    () => projects.filter((p) => !p.archived && p.name.toLowerCase().includes('wishlist')),
    [projects],
  );
  const archivedProjects = useMemo(() => projects.filter((p) => p.archived), [projects]);

  return (
    <>
      {selectedProject ? (
        <ProjectWorkspace
          key={selectedProject.id}
          project={selectedProject}
          projectItems={projectItems}
          transactions={transactions}
          recurringTransactions={recurringTransactions}
          baseCurrency={baseCurrency}
          horizonDateStr={horizonDateStr}
          forecastMode={projectsForecastMode}
          projectCategoriesEnabled={projectCategoriesEnabled}
          existingCategories={existingCategories}
          settledIds={settledIds}
          expandedBudgets={expandedBudgets}
          expandedRecurring={expandedRecurring}
          onToggleExpandBudget={toggleExpandBudget}
          onToggleExpandRecurring={toggleExpandRecurring}
          onJumpToBudget={handleJumpToBudget}
          onBack={handleBackToHub}
          onUpdateProjectDates={(startDate, endDate) =>
            updateProject({ ...selectedProject, startDate, endDate })
          }
          onUpdateProjectSkippedEstimates={(skippedEstimateIds) =>
            updateProject({
              ...selectedProject,
              skippedEstimateIds: skippedEstimateIds.length > 0 ? skippedEstimateIds : undefined,
            })
          }
          onToggleProjectForecast={handleToggleProjectForecast}
          onToggleLockPlan={handleToggleLockPlan}
          onAddEmergencyBuffer={handleEmergencyButtonClick}
          onEditProject={openEditProject}
          onToggleArchiveProject={handleToggleProjectArchived}
          onDeleteProject={(p) => {
            setProjectToDelete(p);
            setDeleteProjectDialogOpen(true);
          }}
          onQuickAddStandalone={handleQuickAddStandalone}
          onOpenAddItemDialog={(opts) =>
            openAddItemDialog({
              projectId: selectedProject.id,
              paid: opts.paid,
              mode: opts.mode,
              prefill: opts.prefill,
            })
          }
          onOpenAddBudgetDialog={() => openAddBudgetDialog(selectedProject.id)}
          onQuickAddBudgetChild={handleQuickAddBudgetChild}
          onOpenAddBudgetChildDialog={(budget, paid, prefill) =>
            openAddItemDialog({
              projectId: selectedProject.id,
              paid,
              parentEstimateId: budget.id,
              prefill,
            })
          }
          onToggleItemPaid={handleToggleItemPaid}
          onToggleItemForecast={handleToggleItemForecast}
          onPromoteIdeaToPaid={handlePromoteIdeaToPaid}
          onEditItem={openEditItem}
          onDeleteItem={(item) => {
            setItemToDelete(item);
            setDeleteItemDialogOpen(true);
          }}
          onUpdateItemCategory={(item, cat) => updateProjectItem({ ...item, category: cat })}
          onToggleBudgetDone={handleToggleBudgetDone}
          onEditBudget={openEditBudgetDialog}
          onToggleExcludeFromEmergency={handleToggleExcludeFromEmergency}
          onUpdateRecurringCategory={(rt, cat) => updateRecurringTransaction({ ...rt, category: cat })}
          onPayRecurringToday={handlePayRecurringToday}
          onToggleRecurringForecast={handleToggleRecurringForecast}
          onEditRecurring={openEditRecurring}
          onRemoveRecurring={(rt) => setRecurringToRemove(rt)}
        />
      ) : (
        <ProjectHub
          activeProjects={activeProjects}
          wishlistProjects={wishlistProjects}
          archivedProjects={archivedProjects}
          projectItems={projectItems}
          transactions={transactions}
          recurringTransactions={recurringTransactions}
          baseCurrency={baseCurrency}
          horizonDateStr={horizonDateStr}
          quickCalcHasContent={quickCalcHasContent}
          onOpenQuickCalc={() => setQuickCalcOpen(true)}
          onOpenProject={handleOpenProject}
          onAddProject={openAddProject}
          onAddWishlist={openAddWishlist}
          onEditProject={openEditProject}
          onDeleteProject={(p) => {
            setProjectToDelete(p);
            setDeleteProjectDialogOpen(true);
          }}
          onToggleArchive={handleToggleProjectArchived}
          onToggleProjectForecast={handleToggleProjectForecast}
          isSyncingTodoist={isSyncingTodoist}
          onSyncTodoist={handleSyncTodoist}
        />
      )}

      {/* Project / Wishlist Dialog */}
      <Dialog
        open={projectDialogOpen}
        onOpenChange={(open) => {
          setProjectDialogOpen(open);
          if (!open) {
            setProjectName('');
            setProjectStartDate('');
            setProjectEndDate('');
            setEditingProject(null);
            setProjectDialogType('project');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {projectDialogType === 'wishlist' ? (
                <Gift className="h-5 w-5 text-primary" />
              ) : (
                <FolderOpen className="h-5 w-5 text-primary" />
              )}
              <span>
                {editingProject
                  ? projectDialogType === 'wishlist'
                    ? 'Edit Wishlist'
                    : 'Edit Project'
                  : projectDialogType === 'wishlist'
                    ? 'New Wishlist'
                    : 'New Project'}
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {editingProject && (
              <div className="flex items-center justify-between gap-2">
                <Label>Type</Label>
                <SegmentedControl
                  ariaLabel="Project or wishlist type"
                  value={projectDialogType}
                  onValueChange={(next) => {
                    if (next !== projectDialogType) handleToggleProjectType();
                  }}
                  options={[
                    { value: 'project', label: 'Project' },
                    { value: 'wishlist', label: 'Wishlist' },
                  ]}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="project-name">
                {projectDialogType === 'wishlist' ? 'Wishlist Name' : 'Project Name'}
              </Label>
              <Input
                id="project-name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleProjectSubmit();
                }}
                placeholder={projectDialogType === 'wishlist' ? 'e.g. Gear Wishlist' : 'e.g. Japan Trip'}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-default-currency">Default Currency</Label>
              <Select
                value={projectDefaultCurrency}
                onValueChange={(v) => setProjectDefaultCurrency(v as Currency)}
              >
                <SelectTrigger id="project-default-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c} — {CURRENCY_NAMES[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {projectDialogType === 'project' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="project-start-date">Start Date (Optional)</Label>
                  <DatePicker
                    id="project-start-date" clearable rangeStart={projectStartDate} rangeEnd={projectEndDate} defaultMonth={projectEndDate}
                    value={projectStartDate}
                    onChange={v => setProjectStartDate(v)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-end-date">End Date (Optional)</Label>
                  <DatePicker
                    id="project-end-date" clearable rangeStart={projectStartDate} rangeEnd={projectEndDate} defaultMonth={projectStartDate}
                    value={projectEndDate}
                    minDate={projectStartDate || undefined}
                    onChange={v => setProjectEndDate(v)}
                  />
                </div>
              </div>
            )}
            {!editingProject && projectDialogType === 'wishlist' && (
              <p className="text-xs text-muted-foreground">
                Won&apos;t count toward your future balance until you turn it on.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProjectDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleProjectSubmit}>
              {editingProject ? 'Save' : projectDialogType === 'wishlist' ? 'Create Wishlist' : 'Create Project'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Budget Dialog (plain language for Estimate) */}
      <Dialog
        open={budgetDialogOpen}
        onOpenChange={(open) => {
          setBudgetDialogOpen(open);
          if (!open) setEditingBudget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingBudget
                ? editingBudget.isEmergency
                  ? 'Edit Emergency Buffer'
                  : 'Edit Budget'
                : 'New Budget'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="budget-desc">Name</Label>
              <Input
                id="budget-desc"
                value={budgetForm.description}
                onChange={(e) => setBudgetForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="e.g. Food, Transport, Hotels"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="budget-amount">Budget Amount</Label>
                <MathInput
                  id="budget-amount"
                  value={budgetForm.amount}
                  onValueChange={(val) => setBudgetForm((f) => ({ ...f, amount: val }))}
                  onFormulaChange={(formula) =>
                    setBudgetForm((f) => ({ ...f, amountFormula: formula || '' }))
                  }
                  placeholder="e.g. 500 or 50*10"
                />
                {budgetForm.amountFormula && (
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                    {formatMathFormulaDisplay(budgetForm.amountFormula)}
                    {isMathOperation(budgetForm.amount) && !isNaN(evaluateMathExpression(budgetForm.amount))
                      ? ` = ${formatCurrency(evaluateMathExpression(budgetForm.amount), budgetForm.currency)}`
                      : ''}
                  </p>
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="budget-currency">Currency</Label>
                <Select
                  value={budgetForm.currency}
                  onValueChange={(v) => setBudgetForm((f) => ({ ...f, currency: v as Currency }))}
                >
                  <SelectTrigger id="budget-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c} — {CURRENCY_NAMES[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="budget-type">Type</Label>
                <Select
                  value={budgetForm.type}
                  onValueChange={(v) => setBudgetForm((f) => ({ ...f, type: v as TransactionType }))}
                >
                  <SelectTrigger id="budget-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="revenue">Revenue</SelectItem>
                    <SelectItem value="investment">Investment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="budget-date">Expected Date (Optional)</Label>
                <DatePicker
                  id="budget-date" clearable
                  value={budgetForm.date}
                  onChange={v => setBudgetForm((f) => ({ ...f, date: v }))}
                />
              </div>
            </div>
            {projectCategoriesEnabled && (
              <div className="space-y-1.5">
                <Label>Category (Optional)</Label>
                <CategoryCell
                  triggerVariant="field"
                  allowProjectLink={false}
                  category={budgetForm.category || undefined}
                  onSelect={(cat) => setBudgetForm((f) => ({ ...f, category: cat || '' }))}
                  existingCategories={existingCategories}
                  suppressToast
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBudgetDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBudgetSubmit}>
              {editingBudget ? 'Save' : 'Add Budget'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Item / Recurring Dialog */}
      <Dialog
        open={itemDialogOpen}
        onOpenChange={(open) => {
          setItemDialogOpen(open);
          if (!open) {
            setEditingItem(null);
            setEditingRecurring(null);
            setItemDialogMode('one-off');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {itemDialogMode === 'recurring' && <Repeat className="h-4 w-4 text-violet-700" />}
              <span>
                {editingRecurring
                  ? 'Edit Recurring'
                  : editingItem
                    ? 'Edit Item'
                    : itemDialogMode === 'recurring'
                      ? 'New Recurring'
                      : 'New Item'}
              </span>
              {itemDialogMode === 'recurring' && (
                <span
                  className="inline-flex items-center text-muted-foreground hover:text-foreground cursor-help"
                  title="Synced with Transactions → Recurring. Set an End Date to include remaining payments in this project's Planned total."
                >
                  <Info className="h-3.5 w-3.5" />
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {!editingItem && !editingRecurring && (
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs text-muted-foreground">Type</Label>
                <SegmentedControl
                  ariaLabel="Item frequency mode"
                  value={itemDialogMode}
                  onValueChange={handleSwitchItemDialogMode}
                  options={[
                    { value: 'one-off', label: 'One-off' },
                    { value: 'recurring', label: 'Recurring' },
                  ]}
                />
              </div>
            )}

            {itemDialogMode === 'one-off' ? (
              <>
                {itemForm.parentEstimateId && (
                  <div className="px-3 py-2 rounded-2xl bg-sky-50 text-xs font-medium text-sky-900 flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                    <span>
                      Inside budget:{' '}
                      <strong>
                        {projectItems.find((i) => i.id === itemForm.parentEstimateId)?.description}
                      </strong>
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="item-desc">Description</Label>
                  <Input
                    id="item-desc"
                    value={itemForm.description}
                    onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder={itemForm.parentEstimateId ? 'e.g. Lunch, Train' : 'e.g. Flight ticket'}
                    autoFocus
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="item-amount">Amount</Label>
                    <MathInput
                      id="item-amount"
                      value={itemForm.amount}
                      onValueChange={(val) => setItemForm((f) => ({ ...f, amount: val }))}
                      placeholder="0.00 or 10+5"
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="item-currency">Currency</Label>
                    <Select
                      value={itemForm.currency}
                      onValueChange={(v) => setItemForm((f) => ({ ...f, currency: v as Currency }))}
                    >
                      <SelectTrigger id="item-currency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c} — {CURRENCY_NAMES[c]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="item-type">Flow</Label>
                    <Select
                      value={itemForm.type}
                      onValueChange={(v) => setItemForm((f) => ({ ...f, type: v as TransactionType }))}
                    >
                      <SelectTrigger id="item-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="expense">Expense</SelectItem>
                        <SelectItem value="revenue">Revenue</SelectItem>
                        <SelectItem value="investment">Investment</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="item-date">Date (Optional)</Label>
                    <DatePicker
                      id="item-date" clearable
                      value={itemForm.date}
                      onChange={v => setItemForm((f) => ({ ...f, date: v }))}
                    />
                  </div>
                </div>
                {projectCategoriesEnabled && (
                  <div className="space-y-1.5">
                    <Label>Category (Optional)</Label>
                    <CategoryCell
                      triggerVariant="field"
                      allowProjectLink={false}
                      category={itemForm.category || undefined}
                      onSelect={(cat) => setItemForm((f) => ({ ...f, category: cat || '' }))}
                      existingCategories={existingCategories}
                      suppressToast
                    />
                  </div>
                )}
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="item-paid"
                      checked={itemForm.paid}
                      onCheckedChange={(c) => setItemForm((f) => ({ ...f, paid: !!c }))}
                    />
                    <Label htmlFor="item-paid">Already paid</Label>
                  </div>
                  {itemForm.paid && (
                    <div className="flex items-center gap-2 flex-1">
                      <Label htmlFor="item-paid-date" className="whitespace-nowrap text-muted-foreground text-sm">
                        Paid Date
                      </Label>
                      <DatePicker
                        id="item-paid-date"
                        value={itemForm.paidDate}
                        onChange={v => setItemForm((f) => ({ ...f, paidDate: v }))} size="sm"
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {recurringForm.estimateBudgetId && (
                  <div className="px-3 py-2 rounded-2xl bg-sky-50 text-xs font-medium text-sky-900 flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                    <span>
                      Inside budget:{' '}
                      <strong>
                        {projectItems.find((i) => i.id === recurringForm.estimateBudgetId)?.description}
                      </strong>
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="rec-desc">Description</Label>
                  <Input
                    id="rec-desc"
                    value={recurringForm.description}
                    onChange={(e) => setRecurringForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="e.g. Installment, Hosting, Insurance"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-amount">Amount per period</Label>
                    <MathInput
                      id="rec-amount"
                      value={recurringForm.amount}
                      onValueChange={(val) => setRecurringForm((f) => ({ ...f, amount: val }))}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-currency">Currency</Label>
                    <Select
                      value={recurringForm.currency}
                      onValueChange={(v) => setRecurringForm((f) => ({ ...f, currency: v as Currency }))}
                    >
                      <SelectTrigger id="rec-currency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c} — {CURRENCY_NAMES[c]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-type">Flow</Label>
                    <Select
                      value={recurringForm.type}
                      onValueChange={(v) => setRecurringForm((f) => ({ ...f, type: v as TransactionType }))}
                    >
                      <SelectTrigger id="rec-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="expense">Expense</SelectItem>
                        <SelectItem value="revenue">Revenue</SelectItem>
                        <SelectItem value="investment">Investment</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-frequency">Frequency</Label>
                    <Select
                      value={recurringForm.frequency}
                      onValueChange={(v) =>
                        setRecurringForm((f) => ({ ...f, frequency: v as RecurrenceFrequency }))
                      }
                    >
                      <SelectTrigger id="rec-frequency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="daily">Daily</SelectItem>
                        <SelectItem value="weekly">Weekly</SelectItem>
                        <SelectItem value="fortnightly">Fortnightly</SelectItem>
                        <SelectItem value="monthly">Monthly</SelectItem>
                        <SelectItem value="yearly">Yearly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-start-date">Start Date</Label>
                    <DatePicker
                      id="rec-start-date" rangeStart={recurringForm.startDate} rangeEnd={recurringForm.endDate}
                      value={recurringForm.startDate}
                      onChange={v => setRecurringForm((f) => ({ ...f, startDate: v }))}
                    />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-end-date">End Date (Optional)</Label>
                    <DatePicker
                      id="rec-end-date" clearable rangeStart={recurringForm.startDate} rangeEnd={recurringForm.endDate} defaultMonth={recurringForm.startDate}
                      value={recurringForm.endDate}
                      minDate={recurringForm.startDate || undefined}
                      onChange={v => setRecurringForm((f) => ({ ...f, endDate: v }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="rec-account">Account (Optional)</Label>
                    <Select
                      value={recurringForm.accountId || 'none'}
                      onValueChange={(v) =>
                        setRecurringForm((f) => ({ ...f, accountId: v === 'none' ? undefined : v }))
                      }
                    >
                      <SelectTrigger id="rec-account">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({a.currency})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {projectCategoriesEnabled && (
                    <div className="min-w-0 space-y-1.5">
                      <Label>Category (Optional)</Label>
                      <CategoryCell
                        triggerVariant="field"
                        allowProjectLink={false}
                        category={recurringForm.category || undefined}
                        onSelect={(cat) => setRecurringForm((f) => ({ ...f, category: cat || '' }))}
                        existingCategories={existingCategories}
                        suppressToast
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setItemDialogOpen(false)}>
              Cancel
            </Button>
            {itemDialogMode === 'one-off' ? (
              <Button onClick={handleItemSubmit}>{editingItem ? 'Save' : 'Add Item'}</Button>
            ) : (
              <Button onClick={handleRecurringSubmit}>
                {editingRecurring ? 'Save' : 'Add Recurring'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Safety Buffer Dialog */}
      <Dialog
        open={!!emergencyDialogProject}
        onOpenChange={(open) => {
          if (!open) setEmergencyDialogProject(null);
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-700 shrink-0" />
              Emergency Buffer
            </DialogTitle>
            <button
              type="button"
              onClick={() => setEmergencyDialogProject(null)}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer shrink-0 -mr-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          </DialogHeader>
          {emergencyDialogProject &&
            (() => {
              const dialogStats = getProjectStats(emergencyDialogProject.id);
              const parsedPct = parseFloat(emergencyPercentInput);
              const previewPct = !isNaN(parsedPct) && parsedPct > 0 ? parsedPct : 0;
              const parsedManual = parseFloat(emergencyManualInput);
              const previewManual = !isNaN(parsedManual) && parsedManual > 0 ? parsedManual : 0;
              const previewEmergencyBase =
                emergencyInputMode === 'manual'
                  ? convertCurrency(previewManual, emergencyManualCurrency, baseCurrency)
                  : Math.max(0, dialogStats.total) * (previewPct / 100);
              const previewFinal = dialogStats.total + previewEmergencyBase;
              return (
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Extra cushion for <strong className="text-foreground/85">{emergencyDialogProject.name}</strong>.
                    <br />
                    Covers unexpected costs and budget overruns.
                  </p>

                  <div>
                    <SegmentedControl
                      ariaLabel="Emergency buffer input mode"
                      size="sm"
                      value={emergencyInputMode}
                      onValueChange={(next) => setEmergencyInputMode(next)}
                      options={[
                        { value: 'percent', label: 'Percentage' },
                        { value: 'manual', label: 'Manual value' },
                      ]}
                    />
                  </div>

                  <div className="h-9 flex items-center">
                    {emergencyInputMode === 'percent' ? (
                      <div className="flex items-center gap-1.5">
                        {[5, 10, 15, 20].map((pct) => {
                          const isSelected = !emergencyCustomPctActive && emergencyPercentInput === String(pct);
                          return (
                            <Button
                              key={pct}
                              type="button"
                              size="sm"
                              variant={isSelected ? 'default' : 'outline'}
                              className="h-8 rounded-full px-3 text-xs tabular-nums"
                              onClick={() => {
                                setEmergencyCustomPctActive(false);
                                setEmergencyPercentInput(String(pct));
                              }}
                            >
                              {pct}%
                            </Button>
                          );
                        })}
                        {emergencyCustomPctActive ? (
                          <div className="inline-flex h-8 items-center rounded-full bg-primary text-primary-foreground px-3 text-xs font-medium tabular-nums">
                            <input
                              type="number"
                              min="0"
                              max="1000"
                              step="any"
                              value={emergencyPercentInput}
                              onChange={(e) => setEmergencyPercentInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleEmergencySubmit();
                              }}
                              aria-label="Custom percentage"
                              autoFocus
                              className="w-10 bg-transparent text-center text-xs font-medium text-primary-foreground placeholder:text-primary-foreground/60 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <span className="select-none">%</span>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full px-3 text-xs"
                            onClick={() => {
                              setEmergencyCustomPctActive(true);
                              setEmergencyPercentInput('');
                            }}
                          >
                            Other
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-9 w-full items-center gap-2 rounded-xl bg-card px-3 transition-colors focus-within:bg-white focus-within:ring-2 focus-within:ring-foreground/15">
                        <input
                          id="emergency-manual-amount"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="0.00"
                          aria-label={`Emergency buffer amount in ${emergencyManualCurrency}`}
                          value={emergencyManualInput}
                          onChange={(e) => setEmergencyManualInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleEmergencySubmit();
                          }}
                          autoFocus
                          className="min-w-0 flex-1 bg-transparent text-sm font-semibold tabular-nums text-foreground placeholder:text-foreground/45 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <div
                          className="relative shrink-0"
                          onMouseEnter={openEmergencyCurrencyMenu}
                          onMouseLeave={scheduleCloseEmergencyCurrencyMenu}
                        >
                          <button
                            type="button"
                            onClick={() => setEmergencyCurrencyOpen((prev) => !prev)}
                            aria-haspopup="listbox"
                            aria-expanded={emergencyCurrencyOpen}
                            aria-label={`Currency: ${emergencyManualCurrency}. Hover or click to change`}
                            title="Hover or click to change currency"
                            className="font-mono text-xs leading-none font-semibold rounded px-1.5 py-1 -mr-1 text-foreground/80 hover:text-foreground hover:bg-black/[0.06] transition-colors cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {emergencyManualCurrency}
                          </button>

                          {emergencyCurrencyOpen && (
                            <div className="absolute right-0 top-full pt-1.5 z-50">
                              <div
                                role="listbox"
                                aria-label="Select emergency buffer currency"
                                className="w-48 max-h-60 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_14px_38px_-12px_rgba(22,24,29,0.18)] ring-1 ring-black/[0.06]"
                              >
                                <div className="space-y-0.5">
                                  {COMMON_CURRENCIES.map((c) => {
                                    const isSelected = c === emergencyManualCurrency;
                                    return (
                                      <button
                                        key={c}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => {
                                          setEmergencyManualCurrency(c);
                                          setEmergencyCurrencyOpen(false);
                                        }}
                                        className={cn(
                                          'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                                          isSelected
                                            ? 'bg-accent text-foreground font-semibold'
                                            : 'text-foreground/85 hover:bg-accent/70',
                                        )}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <span className="font-mono text-[11px] font-semibold w-8 shrink-0">
                                            {c}
                                          </span>
                                          <span className="truncate text-muted-foreground">
                                            {CURRENCY_NAMES[c]}
                                          </span>
                                        </span>
                                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />}
                                      </button>
                                    );
                                  })}
                                </div>
                                <div className="my-1 border-t border-border/50" />
                                <div className="space-y-0.5">
                                  {OTHER_CURRENCIES.map((c) => {
                                    const isSelected = c === emergencyManualCurrency;
                                    return (
                                      <button
                                        key={c}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => {
                                          setEmergencyManualCurrency(c);
                                          setEmergencyCurrencyOpen(false);
                                        }}
                                        className={cn(
                                          'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                                          isSelected
                                            ? 'bg-accent text-foreground font-semibold'
                                            : 'text-foreground/85 hover:bg-accent/70',
                                        )}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <span className="font-mono text-[11px] font-semibold w-8 shrink-0">
                                            {c}
                                          </span>
                                          <span className="truncate text-muted-foreground">
                                            {CURRENCY_NAMES[c]}
                                          </span>
                                        </span>
                                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-card px-3.5 py-2.5 text-xs space-y-1.5 tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Current total</span>
                      <span className="font-medium text-foreground/85">
                        {formatCurrency(dialogStats.total, baseCurrency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">
                        {emergencyInputMode === 'percent' && previewPct > 0
                          ? `Emergency buffer (${previewPct}%)`
                          : 'Emergency buffer'}
                      </span>
                      <span className="font-semibold text-rose-800">
                        + {formatCurrency(previewEmergencyBase, baseCurrency)}
                      </span>
                    </div>
                    <div className="border-t border-border/70 pt-1.5 flex items-center justify-between">
                      <span className="font-medium text-foreground/80">New total</span>
                      <span className="font-semibold text-foreground">
                        {formatCurrency(previewFinal, baseCurrency)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          <DialogFooter className="flex items-center justify-between sm:justify-between">
            {emergencyDialogProject?.emergencyPercent ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  updateProject({ ...emergencyDialogProject, emergencyPercent: undefined });
                  toast.info('Removed emergency buffer');
                  setEmergencyDialogProject(null);
                }}
              >
                Remove
              </Button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setEmergencyDialogProject(null)}>
                Cancel
              </Button>
              <Button onClick={handleEmergencySubmit}>Apply</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Project Dialog */}
      <Dialog open={deleteProjectDialogOpen} onOpenChange={setDeleteProjectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Delete <strong>{projectToDelete?.name}</strong>?
            {projectToDelete && projectItems.filter((i) => i.projectId === projectToDelete.id).length > 0 && (
              <span className="text-destructive">
                {' '}
                This will also delete {projectItems.filter((i) => i.projectId === projectToDelete.id).length} items inside it.
              </span>
            )}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteProjectDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDeleteProject}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Recurring Dialog */}
      <Dialog
        open={Boolean(recurringToRemove)}
        onOpenChange={(open) => {
          if (!open) setRecurringToRemove(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Unlink className="h-4 w-4 text-muted-foreground" />
              Remove Recurring
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            What would you like to do with <strong>{recurringToRemove?.description}</strong>?
          </p>
          <p className="text-xs text-muted-foreground">
            <strong>Unlink</strong> keeps the rule in Transactions → Recurring.{' '}
            <strong>Delete</strong> removes the schedule everywhere.
          </p>
          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
            <Button variant="destructive" onClick={handleDeleteRecurringCompletely}>
              Delete Everywhere
            </Button>
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setRecurringToRemove(null)}>
                Cancel
              </Button>
              <Button onClick={handleUnlinkRecurring}>Unlink from Project</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Item / Budget Dialog */}
      <Dialog open={deleteItemDialogOpen} onOpenChange={setDeleteItemDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{itemToDelete?.isEstimate ? 'Delete Budget' : 'Delete Item'}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Delete <strong>{itemToDelete?.description}</strong>?
            {itemToDelete?.isEstimate && (
              <span className="text-destructive">
                {' '}
                Any items inside this budget will also be removed.
              </span>
            )}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteItemDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDeleteItem}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Calc Overlay */}
      <QuickCalcOverlay
        open={quickCalcOpen}
        onOpenChange={setQuickCalcOpen}
        baseCurrency={baseCurrency}
        state={quickCalcState}
        onStateChange={setQuickCalcState}
      />
    </>
  );
}
