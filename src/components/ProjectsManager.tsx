import { Fragment, useState, useCallback, useMemo } from 'react';
import type { CSSProperties } from 'react';
import {
  Plus, Pencil, Trash2, FolderOpen, Eye, EyeOff, Download, Loader2,
  Archive, ArchiveRestore, ChevronDown, Tag, Link2, Gift, Calendar, ShieldAlert,
  Lock, CheckCircle2, RotateCcw, Calculator
} from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import type { Project, ProjectItem, Currency, TransactionType } from '@/lib/types';
import { SUPPORTED_CURRENCIES, CURRENCY_NAMES } from '@/lib/types';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Accordion, AccordionContent, AccordionItem } from '@/components/ui/accordion';
import { Accordion as AccordionPrimitive } from 'radix-ui';
import { toast } from 'sonner';
import {
  evaluateMathExpression,
  isMathOperation,
  normalizeMathExpression,
  formatMathFormulaDisplay,
  cn,
  formatDisplayDate,
  sortProjectItemsDesc,
} from '@/lib/utils';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { MathInput } from '@/components/ui/MathInput';
import { getEstimateBudgetCalculations } from '@/lib/estimate-utils';
import type { EstimateBudgetCalculation } from '@/lib/estimate-utils';
import { isProjectActiveOnDate } from '@/lib/project-matcher';
import { ProjectDateRange } from '@/components/projects/ProjectDateRange';
import { QuickCalcOverlay } from '@/components/projects/QuickCalcOverlay';
import {
  getInMemoryQuickCalcState,
  setInMemoryQuickCalcState,
  hasInMemoryQuickCalcContent,
} from '@/lib/quick-calc';
import type { QuickCalcState } from '@/lib/quick-calc';
import { CategoryCell } from '@/components/transactions/CategoryCell';

interface EstimateVisualState {
  progressPct: number;
  washStyle?: CSSProperties;
  railClass: string;
  parentRowClass: string;
  childRowClass: string;
  chevronClass: string;
}

function getEstimateVisualState(
  item: ProjectItem,
  calc: EstimateBudgetCalculation,
  isExpanded: boolean,
): EstimateVisualState {
  if (item.ignored) {
    return {
      progressPct: 0,
      railClass: 'shadow-[inset_3px_0_0_var(--color-muted-foreground)]',
      parentRowClass: 'opacity-40 grayscale-[0.8] bg-muted/20',
      childRowClass: 'bg-muted/15 hover:bg-muted/25',
      chevronClass: 'text-muted-foreground',
    };
  }

  const progressPct =
    calc.originalAmount <= 0
      ? (calc.subItemsSum > 0 ? 100 : 0)
      : Math.min(100, Math.max(0, (calc.subItemsSum / calc.originalAmount) * 100));

  const isEmergency = Boolean(item.isEmergency);
  const tone: 'emergency' | 'destructive' | 'emerald' | 'amber' | 'default' = calc.isClosed
    ? 'emerald'
    : isEmergency
      ? 'emergency'
      : calc.isOverBudget
        ? 'destructive'
        : progressPct >= 85
          ? 'amber'
          : 'default';

  const toneConfig = {
    default: {
      washVar: 'var(--estimate-wash-default)',
      railClass: 'shadow-[inset_3px_0_0_var(--color-primary)]',
      parentRowClass: isExpanded
        ? 'bg-muted/35 hover:bg-muted/50'
        : 'bg-muted/15 hover:bg-muted/35',
      childRowClass: 'bg-muted/25 hover:bg-muted/45',
      chevronClass: isExpanded ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
    },
    amber: {
      washVar: 'var(--estimate-wash-amber)',
      railClass: 'shadow-[inset_3px_0_0_rgb(245_158_11)]',
      parentRowClass: isExpanded
        ? 'bg-amber-50/45 hover:bg-amber-50/70 dark:bg-amber-950/20 dark:hover:bg-amber-950/35'
        : 'bg-amber-50/20 hover:bg-amber-50/45 dark:bg-amber-950/10 dark:hover:bg-amber-950/25',
      childRowClass: 'bg-amber-50/30 hover:bg-amber-50/55 dark:bg-amber-950/15 dark:hover:bg-amber-950/30',
      chevronClass: isExpanded ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground hover:text-foreground',
    },
    destructive: {
      washVar: 'var(--estimate-wash-destructive)',
      railClass: 'shadow-[inset_3px_0_0_var(--color-destructive)]',
      parentRowClass: isExpanded
        ? 'bg-red-50/45 hover:bg-red-50/70 dark:bg-red-950/20 dark:hover:bg-red-950/35'
        : 'bg-red-50/20 hover:bg-red-50/45 dark:bg-red-950/10 dark:hover:bg-red-950/25',
      childRowClass: 'bg-red-50/30 hover:bg-red-50/55 dark:bg-red-950/15 dark:hover:bg-red-950/30',
      chevronClass: isExpanded ? 'text-destructive' : 'text-muted-foreground hover:text-foreground',
    },
    emerald: {
      washVar: 'var(--estimate-wash-emerald)',
      railClass: 'shadow-[inset_3px_0_0_rgb(16_185_129)]',
      parentRowClass: isExpanded
        ? 'bg-emerald-50/45 hover:bg-emerald-50/70 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/35'
        : 'bg-emerald-50/20 hover:bg-emerald-50/45 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/25',
      childRowClass: 'bg-emerald-50/30 hover:bg-emerald-50/55 dark:bg-emerald-950/15 dark:hover:bg-emerald-950/30',
      chevronClass: isExpanded ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:text-foreground',
    },
    emergency: {
      washVar: 'var(--estimate-wash-emergency)',
      railClass: 'shadow-[inset_3px_0_0_rgb(239_68_68)]',
      parentRowClass: isExpanded
        ? 'bg-red-50/55 hover:bg-red-50/80 dark:bg-red-950/25 dark:hover:bg-red-950/40'
        : 'bg-red-50/35 hover:bg-red-50/65 dark:bg-red-950/15 dark:hover:bg-red-950/30',
      childRowClass: 'bg-red-50/30 hover:bg-red-50/55 dark:bg-red-950/15 dark:hover:bg-red-950/30',
      chevronClass: isExpanded ? 'text-red-600 dark:text-red-400' : 'text-red-500/80 hover:text-red-600',
    },
  }[tone];

  const washStyle: CSSProperties | undefined =
    progressPct > 0
      ? ({
          '--est-wash': toneConfig.washVar,
          '--est-pct': `${progressPct.toFixed(1)}%`,
        } as CSSProperties)
      : undefined;

  return {
    progressPct,
    washStyle,
    railClass: toneConfig.railClass,
    parentRowClass: toneConfig.parentRowClass,
    childRowClass: toneConfig.childRowClass,
    chevronClass: toneConfig.chevronClass,
  };
}

export function ProjectsManager() {
  const {
    projects, addProject, updateProject, deleteProject,
    projectItems, addProjectItem, updateProjectItem, deleteProjectItem,
    categories, projectCategoriesEnabled,
    baseCurrency, ratesVersion,
  } = useData();
  const { settledIds, triggerIfSettling } = useRecentlySettled();

  const existingCategories = useMemo(
    () => categories.map(c => c.name).filter(Boolean),
    [categories],
  );

  // Project / Wishlist dialog
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectStartDate, setProjectStartDate] = useState('');
  const [projectEndDate, setProjectEndDate] = useState('');
  const [projectDialogType, setProjectDialogType] = useState<'project' | 'wishlist'>('project');

  // Item dialog
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ProjectItem | null>(null);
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

  // Estimate Budget dialog
  const [estimateDialogOpen, setEstimateDialogOpen] = useState(false);
  const [editingEstimate, setEditingEstimate] = useState<ProjectItem | null>(null);
  const [estimateForm, setEstimateForm] = useState({
    projectId: '',
    description: '',
    amount: '',
    amountFormula: '',
    currency: baseCurrency,
    type: 'expense' as TransactionType,
    date: '',
    category: '',
  });

  // Expanded estimate items
  const [expandedEstimates, setExpandedEstimates] = useState<Set<string>>(new Set());

  // Delete dialogs
  const [deleteProjectDialogOpen, setDeleteProjectDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleteItemDialogOpen, setDeleteItemDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<ProjectItem | null>(null);

  // Todoist Sync State
  const [isSyncingTodoist, setIsSyncingTodoist] = useState(false);

  // Emergency % custom dialog (used when project total is 0 or choosing a custom %)
  const [emergencyDialogProject, setEmergencyDialogProject] = useState<Project | null>(null);
  const [emergencyPercentInput, setEmergencyPercentInput] = useState('10');

  // Ephemeral Quick Calc overlay (in-memory only during current tab session)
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

  const toggleExpandEstimate = useCallback((id: string) => {
    setExpandedEstimates(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const getProjectStats = useCallback((projectId: string) => {
    void ratesVersion;
    const items = projectItems.filter(i => i.projectId === projectId && !i.ignored);
    const standaloneItems = items.filter(i => !i.isEstimate && !i.parentEstimateId);
    const estimateBudgets = items.filter(i => i.isEstimate);

    let totalExpenses = 0;
    let totalRevenues = 0;
    let paidExpenses = 0;
    let unpaidExpenses = 0;
    let paidRevenues = 0;
    let unpaidRevenues = 0;

    // 1. Standalone items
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

    // 2. Estimate budgets (incorporate their sub-items and overdraft/remaining calculations)
    for (const est of estimateBudgets) {
      const calc = getEstimateBudgetCalculations(est, projectItems, baseCurrency);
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

    return { total, paid, unpaid, count: items.length, totalExpenses, totalRevenues };
  }, [projectItems, baseCurrency, ratesVersion]);

  const handleEmergencyButtonClick = useCallback((project: Project) => {
    const stats = getProjectStats(project.id);
    const amount = Math.round(Math.max(0, stats.total) * 0.1 * 100) / 100;
    if (amount <= 0) {
      setEmergencyDialogProject(project);
      setEmergencyPercentInput('10');
      return;
    }

    addProjectItem({
      projectId: project.id,
      description: 'Emergency (10%)',
      amount,
      currency: baseCurrency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      isEmergency: true,
    });
    if (project.emergencyPercent) {
      updateProject({ ...project, emergencyPercent: undefined });
    }
    toast.success(`Added 10% Emergency (${formatCurrency(amount, baseCurrency)})`);
  }, [getProjectStats, addProjectItem, updateProject, baseCurrency]);

  const handleEmergencySubmit = useCallback(() => {
    if (!emergencyDialogProject) return;
    const parsed = parseFloat(emergencyPercentInput);
    if (isNaN(parsed) || parsed <= 0 || parsed > 1000) {
      toast.error('Please enter a valid percentage (e.g. 10 or 15)');
      return;
    }
    const stats = getProjectStats(emergencyDialogProject.id);
    const amount = Math.round(Math.max(0, stats.total) * (parsed / 100) * 100) / 100;
    if (amount <= 0) {
      updateProject({ ...emergencyDialogProject, emergencyPercent: parsed });
      toast.success(`Set ${parsed}% live emergency buffer (applies once items are added)`);
      setEmergencyDialogProject(null);
      return;
    }
    addProjectItem({
      projectId: emergencyDialogProject.id,
      description: `Emergency (${parsed}%)`,
      amount,
      currency: baseCurrency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      isEmergency: true,
    });
    if (emergencyDialogProject.emergencyPercent) {
      updateProject({ ...emergencyDialogProject, emergencyPercent: undefined });
    }
    toast.success(`Added ${parsed}% Emergency (${formatCurrency(amount, baseCurrency)})`);
    setEmergencyDialogProject(null);
  }, [emergencyDialogProject, emergencyPercentInput, updateProject, getProjectStats, addProjectItem, baseCurrency]);

  const handleToggleEstimateClosed = useCallback((item: ProjectItem) => {
    const nextClosed = !item.closed;
    updateProjectItem({ ...item, closed: nextClosed });
    if (nextClosed) {
      toast.success(`Closed "${item.description}" and released unused remainder`);
    } else {
      toast.info(`Reopened "${item.description}"`);
    }
  }, [updateProjectItem]);

  const handleToggleLockPlan = useCallback((project: Project) => {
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
      i => i.projectId === project.id && i.isEstimate && i.isEmergency && !i.ignored,
    );
    const emergencyPct = !hasExistingEmergencyEst && project.emergencyPercent && project.emergencyPercent > 0
      ? project.emergencyPercent
      : 0;
    const emergencyAmount = emergencyPct > 0 ? Math.max(0, stats.total) * (emergencyPct / 100) : 0;
    const roundedEmergency = Math.round(emergencyAmount * 100) / 100;
    const baseline = Math.round((stats.total + roundedEmergency) * 100) / 100;
    const today = new Date().toISOString().slice(0, 10);

    if (emergencyPct > 0 && roundedEmergency > 0) {
      addProjectItem({
        projectId: project.id,
        description: `Emergency (${emergencyPct}%)`,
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
  }, [getProjectStats, projectItems, addProjectItem, updateProject, baseCurrency]);

  // Project CRUD
  const openAddProject = useCallback(() => {
    setEditingProject(null);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setProjectDialogType('project');
    setProjectDialogOpen(true);
  }, []);

  const openAddWishlist = useCallback(() => {
    setEditingProject(null);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setProjectDialogType('wishlist');
    setProjectDialogOpen(true);
  }, []);

  const openEditProject = useCallback((project: Project) => {
    setEditingProject(project);
    setProjectName(project.name);
    setProjectStartDate(project.startDate || '');
    setProjectEndDate(project.endDate || '');
    setProjectDialogType(project.name.toLowerCase().includes('wishlist') ? 'wishlist' : 'project');
    setProjectDialogOpen(true);
  }, []);

  const handleToggleProjectType = useCallback(() => {
    if (projectDialogType === 'project') {
      setProjectDialogType('wishlist');
      setProjectName(prev => {
        const trimmed = prev.trim();
        if (!trimmed) return 'Wishlist';
        if (trimmed.toLowerCase().includes('wishlist')) return trimmed;
        return `${trimmed} Wishlist`;
      });
      toast.info('Switched to Wishlist');
    } else {
      setProjectDialogType('project');
      setProjectName(prev => {
        const stripped = prev.replace(/\s*wishlist/gi, '').trim();
        return stripped || 'Project';
      });
      toast.info('Switched to Project');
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
      updateProject({ ...editingProject, name: finalName, startDate, endDate });
      toast.success(projectDialogType === 'wishlist' ? 'Wishlist updated' : 'Project updated');
    } else {
      addProject({ name: finalName, startDate, endDate });
      toast.success(projectDialogType === 'wishlist' ? 'Wishlist added' : 'Project added');
    }
    setProjectDialogOpen(false);
    setProjectName('');
    setProjectStartDate('');
    setProjectEndDate('');
    setEditingProject(null);
  }, [projectName, projectStartDate, projectEndDate, projectDialogType, editingProject, addProject, updateProject]);

  const confirmDeleteProject = useCallback(() => {
    if (projectToDelete) {
      deleteProject(projectToDelete.id);
      toast.success('Project deleted');
      setDeleteProjectDialogOpen(false);
      setProjectToDelete(null);
    }
  }, [projectToDelete, deleteProject]);

  // Item CRUD
  const openAddItem = useCallback((projectId: string) => {
    setEditingItem(null);
    setItemForm({
      projectId,
      parentEstimateId: undefined,
      description: '',
      amount: '',
      currency: baseCurrency,
      type: 'expense',
      paid: false,
      paidDate: '',
      date: '',
      category: '',
    });
    setItemDialogOpen(true);
  }, [baseCurrency]);

  const openAddSubItem = useCallback((projectId: string, parentEstimateId: string) => {
    const parentEst = projectItems.find(i => i.id === parentEstimateId);
    setEditingItem(null);
    setItemForm({
      projectId,
      parentEstimateId,
      description: '',
      amount: '',
      currency: parentEst?.currency || baseCurrency,
      type: parentEst?.type || 'expense',
      paid: false,
      paidDate: '',
      date: '',
      category: parentEst?.category || '',
    });
    setExpandedEstimates(prev => new Set(prev).add(parentEstimateId));
    setItemDialogOpen(true);
  }, [baseCurrency, projectItems]);

  const openEditItem = useCallback((item: ProjectItem) => {
    setEditingItem(item);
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

  const handleItemSubmit = useCallback(() => {
    const amount = evaluateMathExpression(itemForm.amount);
    if (!itemForm.description.trim() || isNaN(amount) || !itemForm.projectId) {
      toast.error('Please enter a valid amount (e.g. 100 or 50+50)');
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
        paidDate: itemForm.paid ? (itemForm.paidDate || new Date().toISOString().split('T')[0]) : undefined,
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
        paidDate: itemForm.paid ? (itemForm.paidDate || new Date().toISOString().split('T')[0]) : undefined,
        date: itemForm.date ? itemForm.date : undefined,
        category: cleanCategory,
        isEstimate: false,
      });
      toast.success(itemForm.parentEstimateId ? 'Sub-item added' : 'Item added');
    }
    setItemDialogOpen(false);
    setItemForm({
      projectId: '',
      parentEstimateId: undefined,
      description: '',
      amount: '',
      currency: baseCurrency,
      type: 'expense',
      paid: false,
      paidDate: '',
      date: '',
      category: '',
    });
    setEditingItem(null);
  }, [itemForm, editingItem, addProjectItem, updateProjectItem, baseCurrency]);

  // Estimate Budget CRUD
  const openAddEstimate = useCallback((projectId: string) => {
    setEditingEstimate(null);
    setEstimateForm({
      projectId,
      description: '',
      amount: '',
      amountFormula: '',
      currency: baseCurrency,
      type: 'expense',
      date: '',
      category: '',
    });
    setEstimateDialogOpen(true);
  }, [baseCurrency]);

  const openEditEstimate = useCallback((item: ProjectItem) => {
    setEditingEstimate(item);
    setEstimateForm({
      projectId: item.projectId,
      description: item.description,
      amount: item.amountFormula || item.amount.toString(),
      amountFormula: item.amountFormula || '',
      currency: item.currency,
      type: item.type,
      date: item.date || '',
      category: item.category || '',
    });
    setEstimateDialogOpen(true);
  }, []);

  const handleEstimateSubmit = useCallback(() => {
    const amount = evaluateMathExpression(estimateForm.amount);
    if (!estimateForm.description.trim() || isNaN(amount) || !estimateForm.projectId) {
      toast.error('Please enter a valid estimate budget amount');
      return;
    }
    const resolvedFormula = isMathOperation(estimateForm.amount)
      ? normalizeMathExpression(estimateForm.amount)
      : (estimateForm.amountFormula || undefined);
    const cleanCategory = estimateForm.category.trim() || undefined;
    if (editingEstimate) {
      updateProjectItem({
        ...editingEstimate,
        description: estimateForm.description.trim(),
        amount,
        amountFormula: resolvedFormula,
        currency: estimateForm.currency,
        type: estimateForm.type,
        projectId: estimateForm.projectId,
        date: estimateForm.date ? estimateForm.date : undefined,
        category: cleanCategory,
        isEstimate: true,
      });
      toast.success('Estimate budget updated');
    } else {
      addProjectItem({
        projectId: estimateForm.projectId,
        description: estimateForm.description.trim(),
        amount,
        amountFormula: resolvedFormula,
        currency: estimateForm.currency,
        type: estimateForm.type,
        paid: false,
        date: estimateForm.date ? estimateForm.date : undefined,
        category: cleanCategory,
        isEstimate: true,
      });
      toast.success('Estimate budget added');
    }
    setEstimateDialogOpen(false);
    setEstimateForm({
      projectId: '',
      description: '',
      amount: '',
      amountFormula: '',
      currency: baseCurrency,
      type: 'expense',
      date: '',
      category: '',
    });
    setEditingEstimate(null);
  }, [estimateForm, editingEstimate, addProjectItem, updateProjectItem, baseCurrency]);

  const toggleItemPaid = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      const isNowPaid = !item.paid;
      updateProjectItem({
        ...item,
        paid: isNowPaid,
        paidDate: isNowPaid ? new Date().toISOString().split('T')[0] : undefined
      });
      toast.success(`Item marked as ${isNowPaid ? 'paid' : 'unpaid'}`);
    }
  }, [projectItems, updateProjectItem]);

  const toggleItemIgnored = useCallback((id: string) => {
    const item = projectItems.find(i => i.id === id);
    if (item) {
      updateProjectItem({ ...item, ignored: !item.ignored });
      toast.success(item.ignored ? 'Item included in calculations again' : 'Item hidden from calculations');
    }
  }, [projectItems, updateProjectItem]);

  const confirmDeleteItem = useCallback(() => {
    if (itemToDelete) {
      deleteProjectItem(itemToDelete.id);
      toast.success(itemToDelete.isEstimate ? 'Estimate budget deleted' : 'Item deleted');
      setDeleteItemDialogOpen(false);
      setItemToDelete(null);
    }
  }, [itemToDelete, deleteProjectItem]);

  const toggleProjectArchived = useCallback((project: Project) => {
    const isNowArchived = !project.archived;
    updateProject({ ...project, archived: isNowArchived });
    toast.success(isNowArchived ? 'Project archived' : 'Project unarchived');
  }, [updateProject]);

  const toggleProjectIgnored = useCallback((project: Project) => {
    const isNowIgnored = !project.ignored;
    updateProject({ ...project, ignored: isNowIgnored });
    toast.success(isNowIgnored ? 'Project hidden from future projections' : 'Project included in future projections again');
  }, [updateProject]);

  const handleSyncTodoist = useCallback(async () => {
    const token = localStorage.getItem('budgetTracker_todoistToken');
    const projectId = localStorage.getItem('budgetTracker_todoistProjectId');

    if (!token || !projectId) {
      toast.error('Todoist integration not configured. Please open Settings (gear icon) to set it up.');
      return;
    }

    setIsSyncingTodoist(true);
    let wishlistProject = projects.find(p => p.name.toLowerCase().includes('wishlist'));

    try {
      const response = await fetch(`https://api.todoist.com/api/v1/tasks?project_id=${projectId}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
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
      const tasks: TodoistWishlistTask[] = Array.isArray(data) ? data : (data.results || []);

      if (!wishlistProject) {
        const id = addProject({ name: 'Wishlist' });
        wishlistProject = { id, name: 'Wishlist' };
      }

      let importedCount = 0;
      for (const task of tasks) {
        if (projectItems.some(i => i.projectId === wishlistProject!.id && i.description === task.content)) {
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
          description: description,
          amount: amount,
          currency: baseCurrency,
          type: 'expense',
          paid: isPaid,
          isEstimate: false,
        });
        importedCount++;
      }

      if (importedCount > 0) {
        toast.success(`Successfully imported ${importedCount} task(s) from Todoist`);
      } else {
        toast.info('Todoist sync completed: No new tasks found.');
      }
    } catch (err: unknown) {
      console.error('Todoist sync error:', err);
      toast.error(`Sync failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsSyncingTodoist(false);
    }
  }, [projects, projectItems, addProject, addProjectItem, baseCurrency]);

  const activeProjects = useMemo(() => projects.filter(p => !p.archived && !p.name.toLowerCase().includes('wishlist')), [projects]);
  const wishlistProjects = useMemo(() => projects.filter(p => !p.archived && p.name.toLowerCase().includes('wishlist')), [projects]);
  const archivedProjects = useMemo(() => projects.filter(p => p.archived), [projects]);

  const renderProject = (project: Project) => {
    const stats = getProjectStats(project.id);
    const canArchive = stats.unpaid === 0;
    const isWishlist = project.name.toLowerCase().includes('wishlist');
    const isLocked = project.budgetBaseline != null;

    const allProjectItems = projectItems.filter(i => i.projectId === project.id);
    const hasEmergencyEstimate = allProjectItems.some(
      i => i.isEstimate && i.isEmergency && !i.ignored,
    );
    const emergencyPct = !isLocked && !hasEmergencyEstimate && project.emergencyPercent && project.emergencyPercent > 0
      ? project.emergencyPercent
      : 0;
    const hasEmergency = emergencyPct > 0;
    const emergencyAmount = hasEmergency ? Math.max(0, stats.total) * (emergencyPct / 100) : 0;
    const totalWithEmergency = stats.total + emergencyAmount;

    const baselineInBase = isLocked
      ? convertCurrency(project.budgetBaseline!, project.budgetBaselineCurrency || baseCurrency, baseCurrency)
      : undefined;
    const currentEffectiveTotal = hasEmergency ? totalWithEmergency : stats.total;
    const baselineDelta = baselineInBase != null ? currentEffectiveTotal - baselineInBase : 0;
    const baselinePctDiff = baselineInBase != null && baselineInBase > 0
      ? (baselineDelta / baselineInBase) * 100
      : 0;
    const hasMeaningfulDelta = baselineInBase != null && Math.abs(baselineDelta) >= 0.01;

    // Top-level items sorted newest-first, with Emergency estimate pinned to the bottom.
    const topLevelItems = sortProjectItemsDesc(
      allProjectItems.filter(i => !i.parentEstimateId),
    ).sort((a, b) => Number(Boolean(a.isEmergency)) - Number(Boolean(b.isEmergency)));

    return (
      <AccordionItem
        key={project.id}
        value={project.id}
        className={cn(
          "border rounded-lg mb-4 px-2 bg-card shadow-sm transition-colors",
          project.archived && "bg-muted/30 border-muted-foreground/20",
          project.ignored && "opacity-55 grayscale-[0.65] bg-muted/25 border-dashed border-muted-foreground/30"
        )}
      >
        <AccordionPrimitive.Header className="flex items-center justify-between py-4 px-2">
          <AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between text-left font-medium transition-all hover:no-underline [&[data-state=open]>svg]:rotate-180 cursor-pointer">
            <div className="flex items-center gap-3 flex-wrap">
              {project.name.toLowerCase().includes('wishlist') ? (
                <Gift className={cn("h-5 w-5 shrink-0", (project.archived || project.ignored) ? "text-muted-foreground" : "text-primary")} />
              ) : (
                <FolderOpen className={cn("h-5 w-5 shrink-0", (project.archived || project.ignored) ? "text-muted-foreground" : "text-primary")} />
              )}
              <span className={cn("text-base font-semibold", (project.archived || project.ignored) && "text-muted-foreground")}>{project.name}</span>
              <Badge
                variant="secondary"
                className="text-xs font-medium text-muted-foreground tabular-nums"
                title={
                  hasEmergency
                    ? `${formatCurrency(stats.total, baseCurrency)} + ${formatCurrency(emergencyAmount, baseCurrency)} (${emergencyPct}% emergency)`
                    : isLocked && baselineInBase != null
                      ? `Locked plan: ${formatCurrency(baselineInBase, baseCurrency)}${project.budgetLockedAt ? ` (${formatDisplayDate(project.budgetLockedAt)})` : ''}`
                      : undefined
                }
              >
                {formatCurrency(currentEffectiveTotal, baseCurrency)}
              </Badge>
              {isLocked && baselineInBase != null && (
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[11px] font-medium inline-flex items-center gap-1',
                    !hasMeaningfulDelta
                      ? 'text-muted-foreground border-border'
                      : baselineDelta > 0
                        ? 'border-red-300 bg-red-50/70 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                        : 'border-emerald-300 bg-emerald-50/70 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
                  )}
                  title={`Locked plan: ${formatCurrency(baselineInBase, baseCurrency)}${project.budgetLockedAt ? ` on ${formatDisplayDate(project.budgetLockedAt)}` : ''}`}
                >
                  <Lock className="h-2.5 w-2.5 shrink-0" />
                  <span>
                    {!hasMeaningfulDelta
                      ? 'On plan'
                      : `${baselineDelta > 0 ? '+' : '-'}${formatCurrency(Math.abs(baselineDelta), baseCurrency)}`}
                  </span>
                </Badge>
              )}
              {project.ignored && (
                <Badge
                  variant="outline"
                  className="text-xs text-muted-foreground border-dashed border-muted-foreground/50 inline-flex items-center gap-1"
                  title="Hidden from future projections — preview only"
                >
                  <EyeOff className="h-3 w-3 shrink-0" />
                  <span>Hidden</span>
                </Badge>
              )}
              {(project.startDate || project.endDate) && (() => {
                const isActiveNow = isProjectActiveOnDate(project);
                const dateLabel = project.startDate && project.endDate
                  ? (project.startDate === project.endDate
                    ? formatDisplayDate(project.startDate)
                    : `${formatDisplayDate(project.startDate)} – ${formatDisplayDate(project.endDate)}`)
                  : project.startDate
                    ? `From ${formatDisplayDate(project.startDate)}`
                    : `Until ${formatDisplayDate(project.endDate)}`;
                return (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-normal inline-flex items-center gap-1",
                      isActiveNow
                        ? "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                        : "text-muted-foreground border-border"
                    )}
                    title={isActiveNow ? 'Currently active — unverified transactions during these dates will suggest this project' : 'Project date range'}
                  >
                    <Calendar className="h-3 w-3 shrink-0" />
                    <span>{dateLabel}</span>
                    {isActiveNow && (
                      <span className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-teal-500" />
                    )}
                  </Badge>
                );
              })()}
              {project.archived && (
                <Badge variant="outline" className="text-xs text-muted-foreground border-muted-foreground/40">
                  Archived
                </Badge>
              )}
            </div>
            <ChevronDown className="pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-200" />
          </AccordionPrimitive.Trigger>
          <div className="flex items-center gap-1 ml-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => toggleProjectIgnored(project)}
              title={project.ignored ? "Include project in future projections" : "Hide project from future projections"}
            >
              {project.ignored ? (
                <Eye className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              ) : (
                <EyeOff className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              )}
            </Button>
            {!project.archived && canArchive && (
              <Button variant="ghost" size="icon" onClick={() => toggleProjectArchived(project)} title="Archive project">
                <Archive className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </Button>
            )}
            {project.archived && (
              <Button variant="ghost" size="icon" onClick={() => toggleProjectArchived(project)} title="Restore project">
                <ArchiveRestore className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={() => openEditProject(project)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => { setProjectToDelete(project); setDeleteProjectDialogOpen(true); }}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        </AccordionPrimitive.Header>
        <AccordionContent>
          <div className="space-y-4 pt-2">
            {/* Summary stats */}
            <div className="grid grid-cols-3 gap-3 px-2">
              <div className="rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-center">
                <p className="text-xs text-muted-foreground">
                  Total{hasEmergency ? ` (+${emergencyPct}% emergency)` : ''}
                </p>
                <p className="text-sm font-semibold tabular-nums">
                  {formatCurrency(stats.total, baseCurrency)}
                  {hasEmergency && (
                    <span className="text-red-600 dark:text-red-400">
                      {' '}+ {formatCurrency(emergencyAmount, baseCurrency)}
                    </span>
                  )}
                  {isLocked && baselineInBase != null && (
                    <span
                      className="ml-1.5 text-xs font-normal text-muted-foreground"
                      title={`Locked plan: ${formatCurrency(baselineInBase, baseCurrency)}${project.budgetLockedAt ? ` on ${formatDisplayDate(project.budgetLockedAt)}` : ''}`}
                    >
                      (Plan: {formatCurrency(baselineInBase, baseCurrency)}
                      {hasMeaningfulDelta && (
                        <span
                          className={cn(
                            'ml-1 font-medium',
                            baselineDelta > 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400',
                          )}
                        >
                          {baselineDelta > 0 ? '+' : ''}
                          {baselinePctDiff.toFixed(0)}%
                        </span>
                      )}
                      )
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/40 px-3 py-2 text-center">
                <p className="text-xs text-emerald-700 dark:text-emerald-400">Paid</p>
                <p className="text-sm font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">{formatCurrency(stats.paid, baseCurrency)}</p>
              </div>
              <div className="rounded-lg border border-amber-200/70 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/40 px-3 py-2 text-center">
                <p className="text-xs text-amber-700 dark:text-amber-400">Unpaid</p>
                <p className="text-sm font-semibold tabular-nums text-amber-800 dark:text-amber-300">{formatCurrency(stats.unpaid, baseCurrency)}</p>
              </div>
            </div>

            {/* Inline Date Range & Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2">
              {!isWishlist ? (
                <ProjectDateRange
                  startDate={project.startDate}
                  endDate={project.endDate}
                  onChange={(startDate, endDate) => {
                    updateProject({ ...project, startDate, endDate });
                  }}
                />
              ) : (
                <div />
              )}
              <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                {!isWishlist && !project.archived && (
                  <Button
                    size="sm"
                    variant={isLocked ? 'secondary' : 'ghost'}
                    className={cn(
                      'h-8 text-xs',
                      !isLocked && 'text-muted-foreground hover:text-foreground',
                    )}
                    onClick={() => handleToggleLockPlan(project)}
                    title={
                      isLocked
                        ? `Locked at ${formatCurrency(baselineInBase ?? 0, baseCurrency)} — click to unlock`
                        : 'Lock current total as your reference budget baseline'
                    }
                  >
                    <Lock className="h-3.5 w-3.5 mr-1" />
                    {isLocked ? 'Locked' : 'Lock Plan'}
                  </Button>
                )}
                {!hasEmergencyEstimate && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-red-600/80 hover:text-red-700 hover:bg-red-50/80 dark:text-red-400/80 dark:hover:text-red-300 dark:hover:bg-red-950/50"
                    onClick={() => handleEmergencyButtonClick(project)}
                    title="Add a 10% Emergency estimate row to this project"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 mr-1" />
                    10% Emergency
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => openAddEstimate(project.id)}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Estimate
                </Button>
                <Button size="sm" className="h-8 text-xs" onClick={() => openAddItem(project.id)}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
                </Button>
              </div>
            </div>

            {topLevelItems.length > 0 ? (
              <div className="pr-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-11 pl-4 pr-1 text-center"></TableHead>
                    <TableHead>Description</TableHead>
                    {projectCategoriesEnabled && <TableHead>Category</TableHead>}
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topLevelItems.map(item => {
                    if (item.isEstimate) {
                      const calc = getEstimateBudgetCalculations(item, projectItems, baseCurrency);
                      const isExpanded = expandedEstimates.has(item.id);
                      const isEmergencyEst = Boolean(item.isEmergency);
                      const visual = getEstimateVisualState(item, calc, isExpanded);

                      return (
                        <Fragment key={item.id}>
                          <TableRow
                            style={visual.washStyle}
                            className={cn(
                              'cursor-pointer transition-colors duration-200',
                              visual.washStyle && 'estimate-progress-row',
                              visual.parentRowClass,
                              isExpanded ? 'border-b border-border/40' : '',
                            )}
                            onClick={() => toggleExpandEstimate(item.id)}
                          >
                            <TableCell
                              className={cn('w-11 pl-4 pr-1 text-center', visual.railClass)}
                              onClick={(e) => { e.stopPropagation(); toggleExpandEstimate(item.id); }}
                            >
                              <Button
                                variant="ghost"
                                size="icon"
                                className={cn('h-6 w-6 p-0 transition-colors', visual.chevronClass)}
                                title={isExpanded ? 'Collapse sub-items' : 'Expand sub-items'}
                              >
                                <ChevronDown className={cn('h-4 w-4 transition-transform duration-200', isExpanded ? 'rotate-180' : '')} />
                              </Button>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {item.ignored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                                  {isEmergencyEst ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-semibold bg-red-100/90 text-red-700 border-red-300 dark:bg-red-950/80 dark:text-red-300 dark:border-red-700 tracking-wide px-1.5 py-0 h-4 inline-flex items-center gap-1"
                                    >
                                      <ShieldAlert className="h-2.5 w-2.5 shrink-0" />
                                      Emergency
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-[10px] font-semibold bg-primary/10 text-primary border-primary/30 tracking-wide px-1.5 py-0 h-4">
                                      Estimate
                                    </Badge>
                                  )}
                                  {item.closed && (
                                    <Badge variant="secondary" className="text-[10px] font-medium text-muted-foreground px-1.5 py-0 h-4">
                                      Closed
                                    </Badge>
                                  )}
                                  <span className={cn('font-semibold', isEmergencyEst ? 'text-red-800 dark:text-red-200' : 'text-foreground')}>
                                    {item.description}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
                                  <span>
                                    {calc.activeSubItemsCount !== calc.subItemsCount
                                      ? `${calc.activeSubItemsCount} of ${calc.subItemsCount} sub-items active`
                                      : `${calc.subItemsCount} sub-item${calc.subItemsCount !== 1 ? 's' : ''}`}
                                  </span>
                                  {item.date && (
                                    <>
                                      <span>•</span>
                                      <span>Expected: {formatDisplayDate(item.date)}</span>
                                    </>
                                  )}
                                  {item.amountFormula && (
                                    <>
                                      <span>•</span>
                                      <span className="font-mono text-[10.5px]" title={`Calculated from: ${item.amountFormula}`}>
                                        {formatMathFormulaDisplay(item.amountFormula)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            {projectCategoriesEnabled && (
                              <TableCell onClick={(e) => e.stopPropagation()}>
                                <CategoryCell
                                  category={item.category}
                                  onSelect={(cat) => updateProjectItem({ ...item, category: cat })}
                                  existingCategories={existingCategories}
                                  allowProjectLink={false}
                                  disabled={item.ignored}
                                />
                              </TableCell>
                            )}
                            <TableCell className="text-right tabular-nums">
                              <div className="flex flex-col items-end gap-0.5">
                                <div className="flex items-center justify-end gap-2">
                                  {calc.isOverBudget ? (
                                    <div className="flex items-baseline gap-1.5">
                                      <span className="font-bold text-destructive text-sm">
                                        {calc.activeSubItemsCount > 1 && calc.breakdownFormula ? `${calc.breakdownFormula}` : formatCurrency(calc.subItemsSum, item.currency)}
                                      </span>
                                      <span className="text-xs text-muted-foreground line-through">
                                        (est. {formatCurrency(item.amount, item.currency)})
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex items-baseline gap-1.5">
                                      <span className="font-semibold text-foreground text-sm">
                                        {calc.activeSubItemsCount > 0 && calc.breakdownFormula ? `${calc.breakdownFormula}` : formatCurrency(0, item.currency)}
                                      </span>
                                      <span className="text-xs text-muted-foreground">
                                        / {formatCurrency(item.amount, item.currency)}
                                      </span>
                                    </div>
                                  )}
                                  <TypeBadge type={item.type} showIcon={false} className="text-[10px] px-1 h-4" />
                                </div>

                                <div className="text-[10px]">
                                  {calc.isOverBudget ? (
                                    <span className="text-destructive font-semibold bg-destructive/10 px-1.5 py-0.5 rounded">
                                      Over budget by +{formatCurrency(calc.overdraftAmount, item.currency)}
                                    </span>
                                  ) : calc.isClosed ? (
                                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                      {calc.savedAmount > 0
                                        ? `Closed · saved ${formatCurrency(calc.savedAmount, item.currency)}`
                                        : 'Closed'}
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">
                                      {formatCurrency(calc.remainingAmount, item.currency)} remaining
                                    </span>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openAddSubItem(project.id, item.id)}
                                title="Add Sub-item to this estimate"
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                              {!item.ignored && (calc.isClosed || calc.remainingAmount > 0) && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleToggleEstimateClosed(item)}
                                  title={
                                    calc.isClosed
                                      ? 'Reopen estimate (restore remaining budget)'
                                      : 'Close estimate & release unused remainder'
                                  }
                                >
                                  {calc.isClosed ? (
                                    <RotateCcw className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  )}
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" onClick={() => toggleItemIgnored(item.id)} title={item.ignored ? "Unhide" : "Hide from calculations"}>
                                {item.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => openEditEstimate(item)} title="Edit Estimate Budget">
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => { setItemToDelete(item); setDeleteItemDialogOpen(true); }} title="Delete Estimate Budget">
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </TableCell>
                          </TableRow>

                          {/* Expanded native same-size sub-item rows */}
                          {isExpanded && (
                            <>
                              {calc.subItems.map(sub => (
                                <TableRow
                                  key={sub.id}
                                  className={cn(
                                    'transition-[background-color,opacity] duration-200 border-b border-border/40',
                                    visual.childRowClass,
                                    getExpenseRowStatusClasses({
                                      paid: sub.paid,
                                      date: sub.date,
                                      ignored: sub.ignored,
                                      justSettled: settledIds.has(sub.id),
                                      skipLeftAccent: true,
                                    }),
                                    sub.ignored && 'opacity-40 grayscale-[0.8]',
                                  )}
                                >
                                  <TableCell className={cn('w-11 pl-4 pr-1 text-center', visual.railClass)}>
                                    <PaidStatusToggle
                                      paid={sub.paid}
                                      date={sub.date}
                                      ignored={sub.ignored}
                                      disabled={sub.ignored}
                                      onToggle={() => {
                                        triggerIfSettling(sub.id, sub.paid);
                                        toggleItemPaid(sub.id);
                                      }}
                                    />
                                  </TableCell>
                                  <TableCell className="pl-5">
                                    <div className="flex flex-col min-w-0">
                                      <div className="flex items-center gap-2 min-w-0">
                                        {sub.ignored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                                        {sub.linkedTransactionId && (
                                          <span title="Linked to transaction">
                                            <Link2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                          </span>
                                        )}
                                        <ExpenseDescription
                                          description={sub.description}
                                          originalDescription={sub.originalDescription}
                                          paid={sub.paid}
                                          ignored={sub.ignored}
                                          className="font-medium"
                                        />
                                      </div>
                                      {(sub.date || (sub.paid && sub.paidDate)) && (
                                        <span className="text-[11px] text-muted-foreground mt-0.5">
                                          {sub.date && `Expected: ${formatDisplayDate(sub.date)}`}
                                          {sub.date && sub.paid && sub.paidDate && ' • '}
                                          {sub.paid && sub.paidDate && `Paid: ${formatDisplayDate(sub.paidDate)}`}
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                  {projectCategoriesEnabled && (
                                    <TableCell onClick={(e) => e.stopPropagation()}>
                                      <div
                                        className={cn(!sub.category && item.category ? 'opacity-75' : '')}
                                        title={!sub.category && item.category ? `Inherited from "${item.description}" — click to override` : undefined}
                                      >
                                        <CategoryCell
                                          category={sub.category || item.category}
                                          onSelect={(cat) => updateProjectItem({ ...sub, category: cat })}
                                          existingCategories={existingCategories}
                                          allowProjectLink={false}
                                          disabled={sub.ignored}
                                        />
                                      </div>
                                    </TableCell>
                                  )}
                                  <TableCell className="text-right tabular-nums">
                                    <div className="flex items-center justify-end gap-2">
                                      <span
                                        className={getExpenseAmountClasses({
                                          paid: sub.paid,
                                          ignored: sub.ignored,
                                          colorClass: sub.ignored
                                            ? 'line-through text-muted-foreground'
                                            : sub.type === 'revenue'
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : sub.type === 'investment'
                                                ? 'text-amber-600 dark:text-amber-400'
                                                : 'text-red-600 dark:text-red-400',
                                        })}
                                      >
                                        {sub.type === 'revenue' ? '+' : '-'}{formatCurrency(sub.amount, sub.currency)}
                                      </span>
                                      <TypeBadge type={sub.type} showIcon={false} className="text-[10px] px-1 h-4" />
                                    </div>
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <Button variant="ghost" size="icon" onClick={() => toggleItemIgnored(sub.id)} title={sub.ignored ? 'Unhide' : 'Hide from calculations'}>
                                      {sub.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                                    </Button>
                                    <Button variant="ghost" size="icon" onClick={() => openEditItem(sub)} title="Edit">
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button variant="ghost" size="icon" onClick={() => { setItemToDelete(sub); setDeleteItemDialogOpen(true); }} title="Delete">
                                      <Trash2 className="h-4 w-4 text-destructive" />
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}

                              {/* Sleek ghost footer row */}
                              <TableRow
                                key={`${item.id}-footer`}
                                className={cn(
                                  'transition-colors border-b border-border',
                                  visual.childRowClass,
                                )}
                              >
                                <TableCell className={cn('w-11 py-1.5 pl-4 pr-1', visual.railClass)} />
                                <TableCell colSpan={projectCategoriesEnabled ? 4 : 3} className="py-1.5 pl-5">
                                  <div className="flex items-center justify-between gap-3">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2 -ml-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                                      onClick={() => openAddSubItem(project.id, item.id)}
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      Add sub-item
                                    </Button>
                                    {calc.subItems.length === 0 && (
                                      <span className="text-xs text-muted-foreground">
                                        No sub-items yet — add one or link from Transactions
                                      </span>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            </>
                          )}
                        </Fragment>
                      );
                    }

                    // Regular standalone item
                    return (
                      <TableRow
                        key={item.id}
                        className={cn(
                          'transition-all',
                          getExpenseRowStatusClasses({
                            paid: item.paid,
                            date: item.date,
                            ignored: item.ignored,
                            justSettled: settledIds.has(item.id),
                          }),
                          item.ignored && 'opacity-40 grayscale-[0.8] bg-muted/20',
                        )}
                      >
                        <TableCell className="w-11 pl-4 pr-1 text-center">
                          <PaidStatusToggle
                            paid={item.paid}
                            date={item.date}
                            ignored={item.ignored}
                            disabled={item.ignored}
                            onToggle={() => {
                              triggerIfSettling(item.id, item.paid);
                              toggleItemPaid(item.id);
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              {item.ignored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
                              <ExpenseDescription
                                description={item.description}
                                originalDescription={item.originalDescription}
                                paid={item.paid}
                                ignored={item.ignored}
                                className="font-medium"
                              />
                            </div>
                            {(item.date || (item.paid && item.paidDate)) && (
                              <span className="text-[11px] text-muted-foreground mt-0.5">
                                {item.date && `Expected: ${formatDisplayDate(item.date)}`}
                                {item.date && item.paid && item.paidDate && ' • '}
                                {item.paid && item.paidDate && `Paid: ${formatDisplayDate(item.paidDate)}`}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        {projectCategoriesEnabled && (
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <CategoryCell
                              category={item.category}
                              onSelect={(cat) => updateProjectItem({ ...item, category: cat })}
                              existingCategories={existingCategories}
                              allowProjectLink={false}
                              disabled={item.ignored}
                            />
                          </TableCell>
                        )}
                        <TableCell className="text-right tabular-nums">
                          <div className="flex items-center justify-end gap-2">
                            <span
                              className={getExpenseAmountClasses({
                                paid: item.paid,
                                ignored: item.ignored,
                                colorClass: item.type === 'revenue'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : item.type === 'investment'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-red-600 dark:text-red-400',
                              })}
                            >
                              {item.type === 'revenue' ? '+' : '-'}{formatCurrency(item.amount, item.currency)}
                            </span>
                            <TypeBadge type={item.type} showIcon={false} className="text-[10px] px-1 h-4" />
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" onClick={() => toggleItemIgnored(item.id)} title={item.ignored ? "Unhide" : "Hide from calculations"}>
                            {item.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEditItem(item)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => { setItemToDelete(item); setDeleteItemDialogOpen(true); }}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">No items in this project yet.</p>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>
    );
  };

  return (
    <div className="space-y-8">
      {/* Page Header + Active Projects */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
            <p className="text-sm text-muted-foreground">Manage projects, budgets, and wishlists</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQuickCalcOpen(true)}
              title="Open ephemeral quick calculation & comparison scratchpad"
            >
              <Calculator className="h-4 w-4 mr-1.5" />
              <span>Quick Calc</span>
              {quickCalcHasContent && (
                <span
                  className="ml-1.5 h-1.5 w-1.5 rounded-full bg-primary"
                  aria-label="Active scratchpad in memory"
                />
              )}
            </Button>
            <Button size="sm" onClick={openAddProject}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Project
            </Button>
          </div>
        </div>

        {activeProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card/50 py-10 text-center text-sm text-muted-foreground">
            No active projects yet. Click &ldquo;Add Project&rdquo; to create one.
          </div>
        ) : (
          <Accordion type="multiple" className="w-full">
            {activeProjects.map(renderProject)}
          </Accordion>
        )}
      </section>

      {/* Wishlists */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight flex items-center gap-2">
            <Gift className="h-4 w-4 text-muted-foreground" />
            <span>Wishlists</span>
          </h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleSyncTodoist} disabled={isSyncingTodoist}>
              {isSyncingTodoist ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Download className="h-4 w-4 mr-1.5" />}
              Sync Todoist
            </Button>
            <Button size="sm" variant="outline" onClick={openAddWishlist}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Wishlist
            </Button>
          </div>
        </div>

        {wishlistProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card/50 py-8 text-center text-sm text-muted-foreground">
            No wishlists yet.
          </div>
        ) : (
          <Accordion type="multiple" className="w-full">
            {wishlistProjects.map(renderProject)}
          </Accordion>
        )}
      </section>

      {/* Archived Projects */}
      {archivedProjects.length > 0 && (
        <section className="space-y-3 opacity-75 hover:opacity-100 transition-opacity duration-200">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Archive className="h-4 w-4" />
            <h2 className="text-base font-semibold tracking-tight">Archived Projects</h2>
            <Badge variant="secondary" className="text-xs font-normal tabular-nums">{archivedProjects.length}</Badge>
          </div>
          <Accordion type="multiple" className="w-full">
            {archivedProjects.map(renderProject)}
          </Accordion>
        </section>
      )}

      {/* Project / Wishlist Dialog */}
      <Dialog open={projectDialogOpen} onOpenChange={(open) => {
        setProjectDialogOpen(open);
        if (!open) {
          setProjectName('');
          setProjectStartDate('');
          setProjectEndDate('');
          setEditingProject(null);
          setProjectDialogType('project');
        }
      }}>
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
                  ? (projectDialogType === 'wishlist' ? 'Edit Wishlist' : 'Edit Project')
                  : (projectDialogType === 'wishlist' ? 'Add Wishlist' : 'Add Project')
                }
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
                onChange={e => setProjectName(e.target.value)}
                placeholder={projectDialogType === 'wishlist' ? 'e.g. Gear Wishlist' : 'e.g. Home Renovation'}
                onKeyDown={e => { if (e.key === 'Enter') handleProjectSubmit(); }}
              />
            </div>

            {projectDialogType === 'project' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="project-start-date">Start Date (Optional)</Label>
                    <Input
                      id="project-start-date"
                      type="date"
                      value={projectStartDate}
                      onChange={e => setProjectStartDate(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="project-end-date">End Date (Optional)</Label>
                    <Input
                      id="project-end-date"
                      type="date"
                      value={projectEndDate}
                      min={projectStartDate || undefined}
                      onChange={e => setProjectEndDate(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Optional date range (e.g. for a trip or conference). Unverified transactions during these dates will suggest this project and matching sub-budgets.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProjectDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleProjectSubmit}>
              {editingProject
                ? 'Save Changes'
                : (projectDialogType === 'wishlist' ? 'Add Wishlist' : 'Add Project')
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Estimate Budget Dialog */}
      <Dialog open={estimateDialogOpen} onOpenChange={(open) => {
        setEstimateDialogOpen(open);
        if (!open) {
          setEstimateForm({ projectId: '', description: '', amount: '', amountFormula: '', currency: baseCurrency, type: 'expense', date: '', category: '' });
          setEditingEstimate(null);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingEstimate ? 'Edit Estimate Budget' : 'Add Estimate Budget'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!editingEstimate && (
              <div className="space-y-1.5">
                <Label htmlFor="estimate-project">Project</Label>
                <Select value={estimateForm.projectId} onValueChange={(v) => setEstimateForm(f => ({ ...f, projectId: v }))}>
                  <SelectTrigger id="estimate-project"><SelectValue placeholder="Select project" /></SelectTrigger>
                  <SelectContent>
                    {projects.filter(p => !p.archived || p.id === estimateForm.projectId).map(p => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor="estimate-desc">Budget Description / Category</Label>
              <Input id="estimate-desc" value={estimateForm.description} onChange={e => setEstimateForm(f => ({ ...f, description: e.target.value }))} placeholder="e.g. Food, Flights, Entertainment" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="estimate-amount">Estimated Budget Amount</Label>
                <MathInput
                  id="estimate-amount"
                  value={estimateForm.amount}
                  onValueChange={val => setEstimateForm(f => ({ ...f, amount: val }))}
                  onFormulaChange={formula => setEstimateForm(f => ({ ...f, amountFormula: formula || '' }))}
                  placeholder="e.g. 50 or 10*2*5"
                />
                {estimateForm.amountFormula && (
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                    {formatMathFormulaDisplay(estimateForm.amountFormula)}
                    {isMathOperation(estimateForm.amount) && !isNaN(evaluateMathExpression(estimateForm.amount))
                      ? ` = ${formatCurrency(evaluateMathExpression(estimateForm.amount), estimateForm.currency)}`
                      : ''}
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="estimate-currency">Currency</Label>
                  <Select value={estimateForm.currency} onValueChange={(v) => setEstimateForm(f => ({ ...f, currency: v as Currency }))}>
                    <SelectTrigger id="estimate-currency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex-1">
                  <Label htmlFor="estimate-type">Type</Label>
                  <Select value={estimateForm.type} onValueChange={(v) => setEstimateForm(f => ({ ...f, type: v as TransactionType }))}>
                    <SelectTrigger id="estimate-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="revenue">Revenue</SelectItem>
                      <SelectItem value="investment">Investment</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div>
              <Label htmlFor="estimate-date">Expected Date (Optional)</Label>
              <Input
                id="estimate-date"
                type="date"
                value={estimateForm.date}
                onChange={e => setEstimateForm(f => ({ ...f, date: e.target.value }))}
                className="w-full"
              />
            </div>
            {projectCategoriesEnabled && (
              <div className="space-y-1.5">
                <Label>Category (Optional)</Label>
                <CategoryCell
                  triggerVariant="field"
                  allowProjectLink={false}
                  category={estimateForm.category || undefined}
                  onSelect={(cat) => setEstimateForm(f => ({ ...f, category: cat || '' }))}
                  existingCategories={existingCategories}
                  suppressToast
                />
                <p className="text-[11px] text-muted-foreground">
                  Used for Analytics insights and automatically matching project expenses to this estimate.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEstimateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleEstimateSubmit}>{editingEstimate ? 'Save Changes' : 'Add Estimate Budget'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Item Dialog (for standard items or sub-items) */}
      <Dialog open={itemDialogOpen} onOpenChange={(open) => {
        setItemDialogOpen(open);
        if (!open) {
          setItemForm({
            projectId: '',
            parentEstimateId: undefined,
            description: '',
            amount: '',
            currency: baseCurrency,
            type: 'expense',
            paid: false,
            paidDate: '',
            date: '',
            category: '',
          });
          setEditingItem(null);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingItem
                ? (editingItem.parentEstimateId ? 'Edit Sub-item' : 'Edit Item')
                : (itemForm.parentEstimateId ? 'Add Sub-item' : 'Add Item')
              }
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!editingItem && !itemForm.parentEstimateId && (
              <div className="space-y-1.5">
                <Label htmlFor="item-project">Project</Label>
                <Select value={itemForm.projectId} onValueChange={(v) => setItemForm(f => ({ ...f, projectId: v }))}>
                  <SelectTrigger id="item-project"><SelectValue placeholder="Select project" /></SelectTrigger>
                  <SelectContent>
                    {projects.filter(p => !p.archived || p.id === itemForm.projectId).map(p => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {itemForm.parentEstimateId && (
              <div className="p-2 rounded bg-primary/10 text-xs font-medium text-primary flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5" />
                <span>
                  Adding under estimate: <strong>{projectItems.find(i => i.id === itemForm.parentEstimateId)?.description}</strong>
                </span>
              </div>
            )}

            <div>
              <Label htmlFor="item-desc">Description</Label>
              <Input id="item-desc" value={itemForm.description} onChange={e => setItemForm(f => ({ ...f, description: e.target.value }))} placeholder={itemForm.parentEstimateId ? "e.g. Lunch, Dinner" : "e.g. Kitchen Remodel"} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="item-amount">Amount</Label>
                <MathInput id="item-amount" value={itemForm.amount} onValueChange={val => setItemForm(f => ({ ...f, amount: val }))} placeholder="0.00 or e.g. 10+5" />
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="item-currency">Currency</Label>
                  <Select value={itemForm.currency} onValueChange={(v) => setItemForm(f => ({ ...f, currency: v as Currency }))}>
                    <SelectTrigger id="item-currency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map(c => <SelectItem key={c} value={c}>{c} — {CURRENCY_NAMES[c]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex-1">
                  <Label htmlFor="item-type">Type</Label>
                  <Select value={itemForm.type} onValueChange={(v) => setItemForm(f => ({ ...f, type: v as TransactionType }))}>
                    <SelectTrigger id="item-type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="revenue">Revenue</SelectItem>
                      <SelectItem value="investment">Investment</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div>
              <Label htmlFor="item-date">Date / Expected Date (Optional)</Label>
              <Input
                id="item-date"
                type="date"
                value={itemForm.date}
                onChange={e => setItemForm(f => ({ ...f, date: e.target.value }))}
                className="w-full"
              />
            </div>
            {projectCategoriesEnabled && (
              <div className="space-y-1.5">
                <Label>Category (Optional)</Label>
                <CategoryCell
                  triggerVariant="field"
                  allowProjectLink={false}
                  category={itemForm.category || undefined}
                  onSelect={(cat) => setItemForm(f => ({ ...f, category: cat || '' }))}
                  existingCategories={existingCategories}
                  suppressToast
                />
              </div>
            )}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Checkbox id="item-paid" checked={itemForm.paid} onCheckedChange={(c) => setItemForm(f => ({ ...f, paid: !!c }))} />
                <Label htmlFor="item-paid">Already paid</Label>
              </div>
              {itemForm.paid && (
                <div className="flex items-center gap-2 flex-1">
                  <Label htmlFor="item-paid-date" className="whitespace-nowrap text-muted-foreground text-sm">Paid Date</Label>
                  <Input
                    id="item-paid-date"
                    type="date"
                    value={itemForm.paidDate}
                    onChange={e => setItemForm(f => ({ ...f, paidDate: e.target.value }))}
                    className="h-8"
                  />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setItemDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleItemSubmit}>{editingItem ? 'Save Changes' : 'Add Item'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Custom Emergency Percentage Dialog */}
      <Dialog
        open={!!emergencyDialogProject}
        onOpenChange={(open) => {
          if (!open) setEmergencyDialogProject(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
              Emergency Buffer Percentage
            </DialogTitle>
          </DialogHeader>
          {emergencyDialogProject && (() => {
            const dialogStats = getProjectStats(emergencyDialogProject.id);
            const parsedPct = parseFloat(emergencyPercentInput);
            const previewPct = !isNaN(parsedPct) && parsedPct > 0 ? parsedPct : 0;
            const previewEmergency = Math.max(0, dialogStats.total) * (previewPct / 100);
            const previewFinal = dialogStats.total + previewEmergency;
            return (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">
                  Choose the emergency contingency percentage for <strong>{emergencyDialogProject.name}</strong>.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 20, 25].map(pct => (
                    <Button
                      key={pct}
                      type="button"
                      size="sm"
                      variant={emergencyPercentInput === String(pct) ? 'default' : 'outline'}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setEmergencyPercentInput(String(pct))}
                    >
                      {pct}%
                    </Button>
                  ))}
                </div>
                <div>
                  <Label htmlFor="emergency-percent">Percentage (%)</Label>
                  <Input
                    id="emergency-percent"
                    type="number"
                    min="0"
                    max="1000"
                    step="any"
                    value={emergencyPercentInput}
                    onChange={e => setEmergencyPercentInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleEmergencySubmit(); }}
                    className="mt-1"
                    autoFocus
                  />
                </div>
                {previewPct > 0 && (
                  <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Total display</span>
                      <span className="font-semibold">
                        {formatCurrency(dialogStats.total, baseCurrency)}
                        <span className="text-red-600 dark:text-red-400">
                          {' '}+ {formatCurrency(previewEmergency, baseCurrency)}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Final sum</span>
                      <span className="font-semibold">{formatCurrency(previewFinal, baseCurrency)}</span>
                    </div>
                  </div>
                )}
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
            ) : <div />}
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setEmergencyDialogProject(null)}>Cancel</Button>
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
          <p className="text-muted-foreground">
            Are you sure you want to delete <strong>{projectToDelete?.name}</strong>?
            {projectToDelete && projectItems.filter(i => i.projectId === projectToDelete.id).length > 0 && (
              <span className="text-destructive"> This will also delete all {projectItems.filter(i => i.projectId === projectToDelete.id).length} associated items.</span>
            )}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteProjectDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteProject}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Item / Estimate Dialog */}
      <Dialog open={deleteItemDialogOpen} onOpenChange={setDeleteItemDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{itemToDelete?.isEstimate ? 'Delete Estimate Budget' : 'Delete Item'}</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">
            Are you sure you want to delete <strong>{itemToDelete?.description}</strong>?
            {itemToDelete?.isEstimate && (
              <span className="text-destructive"> Any direct sub-items under this budget will also be deleted, and attached transactions will be detached from this estimate.</span>
            )}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteItemDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteItem}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
