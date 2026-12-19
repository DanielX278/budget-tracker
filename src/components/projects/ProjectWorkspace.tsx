import { useState, useMemo, useEffect } from 'react';
import {
  ArchiveRestore,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Info,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Repeat,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import {
  cn,
  formatDisplayDate,
  sortProjectItemsDesc,
} from '@/lib/utils';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  isExpenseOverdue,
} from '@/lib/expense-status';
import { getEstimateBudgetCalculations } from '@/lib/estimate-utils';
import { getEstimateDailyRate } from '@/lib/recurring-matcher';
import {
  getProjectRecurringSummary,
  getRecurringGroupedProjectItemIds,
  FREQUENCY_LABELS,
  FREQUENCY_SHORT_UNITS,
  type ProjectRecurringSummary,
} from '@/lib/project-recurring';
import {
  computeProjectStats,
  previewPayRecurringToday,
  previewToggleBudgetForecast,
  previewToggleItemForecast,
  previewToggleItemPaid,
  previewToggleProjectForecast,
  previewToggleRecurringForecast,
} from '@/lib/project-cash-preview';
import { useCashPreviewActions, useCashPreviewState } from '@/contexts/CashPreviewContext';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectDateRange } from '@/components/projects/ProjectDateRange';
import { InlineQuickAdd } from '@/components/projects/InlineQuickAdd';
import { SplitBudgetBlock } from '@/components/projects/SplitBudgetBlock';
import { CashSummary } from '@/components/CashSummary';
import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';

function formatSignedDelta(amount: number, currency: Currency): string {
  const sign = amount > 0 ? '+' : '−';
  return `${sign}${formatCurrency(Math.abs(amount), currency)}`;
}

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function SummaryDeltaPill({
  delta,
  baseCurrency,
  tone = 'default',
}: {
  delta: number;
  baseCurrency: Currency;
  tone?: 'default' | 'sky';
}) {
  const visible = Math.abs(delta) >= 0.005;
  const [displayDelta, setDisplayDelta] = useState<number | null>(visible ? delta : null);

  if (visible && displayDelta !== delta) {
    setDisplayDelta(delta);
  }

  if (displayDelta === null) return null;

  return (
    <span
      aria-hidden={!visible}
      className={cn(
        'rounded-full px-3.5 py-1.5 text-sm font-semibold tabular-nums shrink-0 transition-opacity duration-150 ease-out',
        tone === 'sky'
          ? 'bg-sky-700 text-white'
          : 'bg-primary text-primary-foreground',
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
    >
      {formatSignedDelta(displayDelta, baseCurrency)}
    </span>
  );
}

function WorkspaceSummaryCards({
  paid,
  unpaid,
  paidExpenses,
  paidRevenues,
  unpaidExpenses,
  unpaidRevenues,
  inForecast,
  baseCurrency,
  showForecastSwitch = false,
  onForecastToggle,
  onForecastHover,
  onForecastLeave,
}: {
  paid: number;
  unpaid: number;
  paidExpenses: number;
  paidRevenues: number;
  unpaidExpenses: number;
  unpaidRevenues: number;
  inForecast: boolean;
  baseCurrency: Currency;
  showForecastSwitch?: boolean;
  onForecastToggle?: () => void;
  onForecastHover?: () => void;
  onForecastLeave?: () => void;
}) {
  const { preview } = useCashPreviewState();
  const previewPaid = preview?.projectPaidDelta ?? 0;
  const previewPlanned = preview?.projectPlannedDelta ?? 0;

  const hasPaidPreview = Boolean(preview && Math.abs(previewPaid) >= 0.005);
  const hasPlannedPreview = Boolean(preview && Math.abs(previewPlanned) >= 0.005);

  const isSettled = inForecast && Math.abs(unpaid) < 0.005 && Math.abs(paid) >= 0.005;
  const paidIsNetInflow = paid < -0.005;
  const plannedIsNetInflow = unpaid < -0.005;
  const showPaidBreakdown = paidRevenues > 0.005 && paidExpenses > 0.005;
  const showPlannedBreakdown = unpaidRevenues > 0.005 && unpaidExpenses > 0.005;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* LEFT — Paid / Current Cash (always active even when project future forecast is off) */}
      <div
        className={cn(
          'rounded-3xl px-6 py-5 transition-colors duration-150 ease-out flex items-center justify-between gap-4',
          hasPaidPreview ? 'bg-sky-100' : 'bg-sky-50/90',
        )}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full shrink-0',
                paidIsNetInflow ? 'bg-emerald-700' : 'bg-sky-700',
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                'text-xs font-semibold',
                paidIsNetInflow ? 'text-emerald-900' : 'text-sky-900',
              )}
            >
              {paidIsNetInflow ? 'Earned' : 'Paid'}
            </span>
          </div>
          <p
            className={cn(
              'text-2xl sm:text-[30px] font-semibold tracking-[-0.025em] tabular-nums',
              paidIsNetInflow ? 'text-emerald-700' : 'text-foreground',
            )}
          >
            {paidIsNetInflow
              ? `+ ${formatCurrency(Math.abs(paid), baseCurrency)}`
              : formatCurrency(Math.max(0, paid), baseCurrency)}
          </p>
          {showPaidBreakdown && (
            <p className="text-xs text-sky-900/65 tabular-nums">
              {formatCurrency(paidExpenses, baseCurrency)} out · {formatCurrency(paidRevenues, baseCurrency)} in
            </p>
          )}
        </div>

        <SummaryDeltaPill delta={previewPaid} baseCurrency={baseCurrency} tone="sky" />
      </div>

      {/* RIGHT — Planned / Future Cash */}
      <div
        className={cn(
          'relative rounded-3xl px-6 py-5 transition-[background-color,opacity] duration-150 ease-out flex items-center justify-between gap-4',
          !inForecast
            ? hasPlannedPreview
              ? 'bg-[#E4E1D8]/80 opacity-75'
              : 'bg-card/55 opacity-60'
            : isSettled
              ? hasPlannedPreview
                ? 'bg-emerald-100/85'
                : 'bg-emerald-50/85'
              : hasPlannedPreview
                ? 'bg-[#E4E1D8]'
                : 'bg-card',
        )}
      >
        {showForecastSwitch && onForecastToggle && (
          <div
            aria-hidden={hasPlannedPreview}
            className={cn(
              'absolute top-4 right-5 inline-flex h-7 items-center justify-end gap-2 rounded-full bg-background px-2.5 transition-opacity duration-150 ease-out',
              hasPlannedPreview ? 'opacity-0 pointer-events-none' : 'opacity-100',
            )}
          >
            <span className="text-[11px] font-semibold whitespace-nowrap text-right text-foreground/75">
              {inForecast ? 'Included in projection' : 'Excluded from projection'}
            </span>
            <span
              className="inline-flex items-center"
              onMouseEnter={onForecastHover}
              onMouseLeave={onForecastLeave}
              onFocus={onForecastHover}
              onBlur={onForecastLeave}
            >
              <Switch
                size="sm"
                checked={inForecast}
                onCheckedChange={onForecastToggle}
                aria-label={inForecast ? 'Exclude project from projection' : 'Include project in projection'}
              />
            </span>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {(isSettled || (inForecast && plannedIsNetInflow)) && (
              <span className="h-2 w-2 rounded-full shrink-0 bg-emerald-700" aria-hidden="true" />
            )}
            <span
              className={cn(
                'text-xs font-semibold',
                !inForecast
                  ? 'text-muted-foreground'
                  : isSettled || plannedIsNetInflow
                    ? 'text-emerald-900'
                    : 'text-foreground/80',
              )}
            >
              {plannedIsNetInflow ? 'Planned to come in' : 'Planned to pay'}
            </span>
          </div>
          <p
            className={cn(
              'text-2xl sm:text-[30px] font-semibold tracking-[-0.025em] tabular-nums',
              !inForecast
                ? 'text-foreground/60'
                : isSettled
                  ? 'text-emerald-800'
                  : plannedIsNetInflow
                    ? 'text-emerald-700'
                    : 'text-foreground',
            )}
          >
            {plannedIsNetInflow
              ? `+ ${formatCurrency(Math.abs(unpaid), baseCurrency)}`
              : formatCurrency(Math.max(0, unpaid), baseCurrency)}
          </p>
          {showPlannedBreakdown && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatCurrency(unpaidExpenses, baseCurrency)} out · {formatCurrency(unpaidRevenues, baseCurrency)} in
            </p>
          )}
        </div>

        <SummaryDeltaPill delta={previewPlanned} baseCurrency={baseCurrency} />
      </div>
    </div>
  );
}

interface ProjectWorkspaceProps {
  project: Project;
  projectItems: ProjectItem[];
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
  forecastMode: 'switch' | 'stages';
  projectCategoriesEnabled: boolean;
  existingCategories: string[];
  settledIds: Set<string>;
  expandedBudgets: Set<string>;
  expandedRecurring: Set<string>;
  onToggleExpandBudget: (id: string) => void;
  onToggleExpandRecurring: (id: string) => void;
  onJumpToBudget: (id: string) => void;
  onBack: () => void;
  onUpdateProjectDates: (startDate: string | undefined, endDate: string | undefined) => void;
  onUpdateProjectSkippedEstimates: (skippedEstimateIds: string[]) => void;
  onToggleProjectForecast: (project: Project) => void;
  onToggleLockPlan: (project: Project) => void;
  onAddEmergencyBuffer: (project: Project) => void;
  onEditProject: (project: Project) => void;
  onToggleArchiveProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onQuickAddStandalone: (opts: { paid: boolean; ignored: boolean; description: string; amount: number; currency: Currency; type?: 'expense' | 'revenue' }) => void;
  onOpenAddItemDialog: (opts: { paid: boolean; mode?: 'one-off' | 'recurring'; prefill?: { description: string; amount: string; currency?: Currency } }) => void;
  onOpenAddBudgetDialog: () => void;
  onQuickAddBudgetChild: (budget: ProjectItem, paid: boolean, description: string, amount: number, currency: Currency, type?: 'expense' | 'revenue') => void;
  onOpenAddBudgetChildDialog: (budget: ProjectItem, paid: boolean, prefill?: { description: string; amount: string; currency?: Currency }) => void;
  onToggleItemPaid: (item: ProjectItem) => void;
  onToggleItemForecast: (item: ProjectItem) => void;
  onPromoteIdeaToPaid: (item: ProjectItem) => void;
  onEditItem: (item: ProjectItem) => void;
  onDeleteItem: (item: ProjectItem) => void;
  onUpdateItemCategory: (item: ProjectItem, category: string | undefined) => void;
  onToggleBudgetDone: (budget: ProjectItem) => void;
  onEditBudget: (budget: ProjectItem) => void;
  onToggleExcludeFromEmergency: (budget: ProjectItem) => void;
  onUpdateRecurringCategory: (rt: RecurringTransaction, category: string | undefined) => void;
  onPayRecurringToday: (rt: RecurringTransaction) => void;
  onToggleRecurringForecast: (rt: RecurringTransaction) => void;
  onEditRecurring: (rt: RecurringTransaction) => void;
  onRemoveRecurring: (rt: RecurringTransaction) => void;
}

export function ProjectWorkspace({
  project,
  projectItems,
  transactions,
  recurringTransactions,
  baseCurrency,
  horizonDateStr,
  forecastMode,
  projectCategoriesEnabled,
  existingCategories,
  settledIds,
  expandedBudgets,
  expandedRecurring,
  onToggleExpandBudget,
  onToggleExpandRecurring,
  onJumpToBudget,
  onBack,
  onUpdateProjectDates,
  onUpdateProjectSkippedEstimates,
  onToggleProjectForecast,
  onToggleLockPlan,
  onAddEmergencyBuffer,
  onEditProject,
  onToggleArchiveProject,
  onDeleteProject,
  onQuickAddStandalone,
  onOpenAddItemDialog,
  onOpenAddBudgetDialog,
  onQuickAddBudgetChild,
  onOpenAddBudgetChildDialog,
  onToggleItemPaid,
  onToggleItemForecast,
  onPromoteIdeaToPaid,
  onEditItem,
  onDeleteItem,
  onUpdateItemCategory,
  onToggleBudgetDone,
  onEditBudget,
  onToggleExcludeFromEmergency,
  onUpdateRecurringCategory,
  onPayRecurringToday,
  onToggleRecurringForecast,
  onEditRecurring,
  onRemoveRecurring,
}: ProjectWorkspaceProps) {
  const { setPreview, clearPreview, triggerPulse } = useCashPreviewActions();
  const [highlightedCashMetric, setHighlightedCashMetric] = useState<'current' | 'projected' | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [skipEstimatesOpen, setSkipEstimatesOpen] = useState(false);

  const availableEstimates = useMemo(
    () => recurringTransactions.filter((rt) => rt.isEstimate && !rt.ignored),
    [recurringTransactions],
  );
  const skippedEstimateIds = project.skippedEstimateIds ?? [];
  const hasProjectDates = Boolean(project.startDate || project.endDate);

  const toggleSkippedEstimate = (estimateId: string) => {
    const exists = skippedEstimateIds.includes(estimateId);
    const next = exists
      ? skippedEstimateIds.filter((id) => id !== estimateId)
      : [...skippedEstimateIds, estimateId];
    onUpdateProjectSkippedEstimates(next);
  };

  // Session-scoped quick-add currency: starts at the project's default currency,
  // remembers the last currency chosen/used while staying in this project,
  // and resets back to the project's default whenever leaving & re-entering.
  const projectDefaultCurrency: Currency = project.defaultCurrency || baseCurrency;
  const [sessionCurrency, setSessionCurrency] = useState<Currency>(projectDefaultCurrency);

  useEffect(() => {
    setSessionCurrency(projectDefaultCurrency);
  }, [project.id, projectDefaultCurrency]);

  const isWishlist = project.name.toLowerCase().includes('wishlist');
  const inForecast = !project.ignored;
  const isLocked = project.budgetBaseline != null;

  const stats = useMemo(
    () =>
      computeProjectStats({
        project,
        projectItems,
        transactions,
        recurringTransactions,
        baseCurrency,
      }),
    [project, projectItems, transactions, recurringTransactions, baseCurrency],
  );

  const allThisProjectItems = useMemo(
    () => projectItems.filter((i) => i.projectId === project.id),
    [projectItems, project.id],
  );

  const groupedRecurringItemIds = useMemo(
    () =>
      getRecurringGroupedProjectItemIds(
        project.id,
        projectItems,
        transactions,
        recurringTransactions,
      ),
    [project.id, projectItems, transactions, recurringTransactions],
  );

  const recurringContext = useMemo(
    () => ({ project, recurringTransactions, transactions }),
    [project, recurringTransactions, transactions],
  );

  const topLevelRecurringSummaries = useMemo(
    () =>
      recurringTransactions
        .filter((rt) => !rt.isEstimate && rt.projectId === project.id && !rt.estimateBudgetId)
        .map((rt) =>
          getProjectRecurringSummary(rt, project, projectItems, transactions, baseCurrency),
        ),
    [recurringTransactions, project, projectItems, transactions, baseCurrency],
  );

  const activeEmergencyBudget = allThisProjectItems.find(
    (i) => i.isEstimate && i.isEmergency && !i.ignored,
  );
  const activeEmergencyCalc = activeEmergencyBudget
    ? getEstimateBudgetCalculations(
      activeEmergencyBudget,
      projectItems,
      baseCurrency,
      recurringContext,
    )
    : undefined;
  const hasEmergencyBudget = Boolean(activeEmergencyBudget);

  const baselineInBase = isLocked
    ? convertCurrency(
      project.budgetBaseline!,
      project.budgetBaselineCurrency || baseCurrency,
      baseCurrency,
    )
    : undefined;
  const baselineDelta = baselineInBase != null ? stats.effectiveTotal - baselineInBase : 0;
  const hasMeaningfulDelta = baselineInBase != null && Math.abs(baselineDelta) >= 0.01;
  const baselineDeltaPct =
    baselineInBase != null && baselineInBase > 0
      ? Math.round((Math.abs(baselineDelta) / baselineInBase) * 100)
      : null;

  // Partition items cleanly
  const topLevelItems = useMemo(
    () =>
      sortProjectItemsDesc(
        allThisProjectItems.filter(
          (i) => !i.parentEstimateId && !groupedRecurringItemIds.has(i.id),
        ),
      ),
    [allThisProjectItems, groupedRecurringItemIds],
  );

  const standaloneAll = topLevelItems.filter((i) => !i.isEstimate);
  const budgetsAll = topLevelItems
    .filter((i) => i.isEstimate)
    .sort((a, b) => Number(Boolean(a.isEmergency)) - Number(Boolean(b.isEmergency)));

  // Mode-aware splits:
  // - In 'switch' mode: ignored items stay inline (hollow/dashed) in their respective lane/section.
  // - In 'stages' mode: ignored items (and ignored sub-items/budgets/recurring) gather in the Ideas zone.
  const paidStandalone = standaloneAll.filter(
    (i) => i.paid && (forecastMode === 'switch' || !i.ignored),
  );
  const plannedStandalone = standaloneAll.filter(
    (i) => !i.paid && (forecastMode === 'switch' || !i.ignored),
  );
  const visibleBudgets = budgetsAll.filter(
    (b) => forecastMode === 'switch' || !b.ignored,
  );
  const visibleRecurring = topLevelRecurringSummaries.filter(
    (s) => forecastMode === 'switch' || !s.rt.ignored,
  );

  // Interleaved Paid lane: standalone paid items + paid recurring summaries (sorted by latest paid date desc)
  type PaidFeedEntry =
    | { kind: 'item'; sortDate: string; item: ProjectItem }
    | { kind: 'recurring'; sortDate: string; summary: ProjectRecurringSummary };

  const paidFeedEntries: PaidFeedEntry[] = [
    ...paidStandalone.map((item): PaidFeedEntry => ({
      kind: 'item',
      sortDate: item.paidDate || item.date || '',
      item,
    })),
    ...topLevelRecurringSummaries
      .filter((summary) => summary.paidCount > 0)
      .map((summary): PaidFeedEntry => {
        const latest = summary.activePaidItems[0];
        return {
          kind: 'recurring',
          sortDate: latest?.paidDate || latest?.date || '',
          summary,
        };
      }),
  ].sort((a, b) => b.sortDate.localeCompare(a.sortDate));

  // Interleaved Planned lane: standalone planned items + active/upcoming recurring rules
  type PlannedFeedEntry =
    | { kind: 'item'; sortDate: string; item: ProjectItem }
    | { kind: 'recurring'; sortDate: string; summary: ProjectRecurringSummary };

  const plannedFeedEntries: PlannedFeedEntry[] = [
    ...plannedStandalone.map((item): PlannedFeedEntry => ({
      kind: 'item',
      sortDate: item.date || '',
      item,
    })),
    ...visibleRecurring
      .filter((summary) => {
        const isCompleted = summary.isBounded && summary.remainingCount === 0;
        return Boolean(summary.nextPaymentDate) && !isCompleted;
      })
      .map((summary): PlannedFeedEntry => ({
        kind: 'recurring',
        sortDate: formatYMD(summary.nextPaymentDate!),
        summary,
      })),
  ].sort((a, b) => {
    if (a.sortDate && b.sortDate) return a.sortDate.localeCompare(b.sortDate);
    if (a.sortDate) return -1;
    if (b.sortDate) return 1;
    return 0;
  });

  // Ideas items (for 3-Stage Flow mode)
  const ideaStandaloneItems = standaloneAll.filter((i) => i.ignored);
  const ideaSubItems = allThisProjectItems.filter(
    (i) => !i.isEstimate && i.parentEstimateId && i.ignored && !groupedRecurringItemIds.has(i.id),
  );
  const ideaBudgets = budgetsAll.filter((b) => b.ignored);
  const ideaRecurring = topLevelRecurringSummaries.filter((s) => s.rt.ignored);
  const totalIdeasCount =
    ideaStandaloneItems.length + ideaSubItems.length + ideaBudgets.length + ideaRecurring.length;

  const handleProjectForecastHover = () => {
    setPreview(
      previewToggleProjectForecast({
        project,
        projectItems,
        transactions,
        recurringTransactions,
        baseCurrency,
        horizonDateStr,
      }),
    );
  };

  const handleProjectForecastClick = () => {
    const delta = previewToggleProjectForecast({
      project,
      projectItems,
      transactions,
      recurringTransactions,
      baseCurrency,
      horizonDateStr,
    });
    onToggleProjectForecast(project);
    triggerPulse(delta);
  };

  const renderStandaloneRow = (item: ProjectItem, side: 'paid' | 'planned') => {
    const itemInForecast = !item.ignored;
    const amountColor = !itemInForecast
      ? 'line-through text-muted-foreground'
      : item.type === 'revenue'
        ? 'text-emerald-700'
        : item.type === 'investment'
          ? 'text-amber-700'
          : 'text-foreground';

    const handlePayHover = () => {
      setPreview(
        previewToggleItemPaid({
          item,
          project,
          projectItems,
          transactions,
          baseCurrency,
          horizonDateStr,
        }),
      );
    };

    const handlePayClick = () => {
      const delta = previewToggleItemPaid({
        item,
        project,
        projectItems,
        transactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleItemPaid(item);
      triggerPulse(delta);
    };

    const handleForecastHover = () => {
      setPreview(
        previewToggleItemForecast({
          item,
          project,
          projectItems,
          transactions,
          baseCurrency,
          horizonDateStr,
        }),
      );
    };

    const handleForecastClick = () => {
      const delta = previewToggleItemForecast({
        item,
        project,
        projectItems,
        transactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleItemForecast(item);
      triggerPulse(delta);
    };

    return (
      <div
        key={item.id}
        className={cn(
          'group/row flex items-center gap-3 min-h-[58px] rounded-2xl px-3.5 py-2.5 transition-[background-color,opacity] duration-150',
          itemInForecast
            ? 'bg-white/80 hover:bg-white'
            : 'bg-white/35 opacity-55 hover:opacity-85',
          getExpenseRowStatusClasses({
            paid: item.paid,
            date: item.date,
            ignored: item.ignored,
            justSettled: settledIds.has(item.id),
            skipLeftAccent: true,
          }),
        )}
      >
        <PaidStatusToggle
          paid={item.paid}
          date={item.date}
          ignored={item.ignored}
          onToggle={handlePayClick}
          onMouseEnter={handlePayHover}
          onMouseLeave={clearPreview}
          onFocus={handlePayHover}
          onBlur={clearPreview}
        />

        <div className="min-w-0 flex-1 flex flex-col justify-center">
          <ExpenseDescription
            description={item.description}
            originalDescription={item.originalDescription}
            paid={true}
            ignored={item.ignored}
            className="text-[14.5px] font-medium leading-[20px]"
          />
          {(item.date || (item.paid && item.paidDate)) && (
            <span
              className={cn(
                'text-[11px] leading-[16px] block tabular-nums mt-0.5',
                isExpenseOverdue(item.paid, item.date, item.ignored)
                  ? 'text-rose-800 font-medium'
                  : 'text-muted-foreground',
              )}
            >
              {item.paid && item.paidDate
                ? formatDisplayDate(item.paidDate)
                : item.date
                  ? formatDisplayDate(item.date)
                  : null}
            </span>
          )}
        </div>

        {projectCategoriesEnabled && (
          <div
            className={cn(
              'shrink-0 hidden sm:block',
              !item.category &&
              'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 transition-opacity',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <CategoryCell
              category={item.category}
              onSelect={(cat) => onUpdateItemCategory(item, cat)}
              existingCategories={existingCategories}
              allowProjectLink={false}
              disabled={item.ignored}
            />
          </div>
        )}

        <span
          className={cn(
            'shrink-0 tabular-nums text-[14.5px] ml-auto',
            getExpenseAmountClasses({
              paid: true,
              ignored: item.ignored,
              colorClass: amountColor,
            }),
          )}
        >
          {item.type === 'revenue' ? '+ ' : ''}
          {formatCurrency(item.amount, item.currency)}
        </span>

        {/* Forecast switch / Stages demote — only for Planned items (or restoring a legacy ignored paid item) */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {(side === 'planned' || !itemInForecast) && (
            forecastMode === 'switch' ? (
              <div
                className="flex items-center"
                onMouseEnter={handleForecastHover}
                onMouseLeave={clearPreview}
                onFocus={handleForecastHover}
                onBlur={clearPreview}
              >
                <Switch
                  size="sm"
                  checked={itemInForecast}
                  disabled={!inForecast}
                  onCheckedChange={handleForecastClick}
                  aria-label={itemInForecast ? `Exclude ${item.description} from forecast` : `Include ${item.description} in forecast`}
                  title={itemInForecast ? 'Included in projection — switch off to test without it' : 'Excluded from projection — switch on to include'}
                />
              </div>
            ) : (
              <Button
                variant="ghost"
                size="icon-xs"
                onMouseEnter={handleForecastHover}
                onMouseLeave={clearPreview}
                onClick={handleForecastClick}
                className="sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity"
                title="Move to Ideas"
                aria-label={`Move ${item.description} to Ideas`}
              >
                <ArrowDownRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            )
          )}

          <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onEditItem(item)}
              title="Edit"
              aria-label={`Edit ${item.description}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onDeleteItem(item)}
              title="Delete"
              aria-label={`Delete ${item.description}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const renderPaidRecurringRow = (summary: ProjectRecurringSummary) => {
    const { rt, paidCount, paidAmountInRuleCur, paidItems, activePaidItems } = summary;
    const latest = activePaidItems[0] ?? paidItems[0];
    const lastPaidDate = latest?.paidDate || latest?.date;
    const isExpanded = expandedRecurring.has(rt.id);
    const amountColor =
      rt.type === 'revenue'
        ? 'text-emerald-700'
        : rt.type === 'investment'
          ? 'text-amber-700'
          : 'text-foreground';

    return (
      <div
        key={`paid-rt-${rt.id}`}
        className="rounded-2xl bg-white/80 hover:bg-white transition-colors duration-150 overflow-hidden"
      >
        <div
          onClick={() => onToggleExpandRecurring(rt.id)}
          className="group/row flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          >
            <Check className="h-3 w-3 stroke-[2.25]" />
          </span>

          <div className="min-w-0 flex-1">
            <ExpenseDescription
              description={rt.description}
              paid={true}
              className="text-[14.5px] font-medium"
            />
            <div
              className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 min-w-0 tabular-nums"
              title={`${lastPaidDate ? `${formatDisplayDate(lastPaidDate)} · ` : ''}paid ${paidCount} ${paidCount === 1 ? 'time' : 'times'}`}
            >
              <Repeat className="h-3 w-3 shrink-0 text-violet-700" aria-hidden="true" />
              <span className="truncate">
                {lastPaidDate ? `${formatDisplayDate(lastPaidDate)} · ` : ''}
                paid {paidCount} {paidCount === 1 ? 'time' : 'times'}
              </span>
            </div>
          </div>

          {projectCategoriesEnabled && (
            <div
              className={cn(
                'shrink-0 hidden sm:block',
                !rt.category &&
                'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 transition-opacity',
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <CategoryCell
                category={rt.category}
                onSelect={(cat) => onUpdateRecurringCategory(rt, cat)}
                existingCategories={existingCategories}
                allowProjectLink={false}
              />
            </div>
          )}

          <span className={cn('shrink-0 tabular-nums text-[14.5px] font-semibold ml-auto', amountColor)}>
            {rt.type === 'revenue' ? '+ ' : ''}
            {formatCurrency(paidAmountInRuleCur, rt.currency)}
          </span>

          <div
            className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onEditRecurring(rt)}
              title="Edit recurring"
              aria-label={`Edit ${rt.description}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemoveRecurring(rt)}
              title="Unlink or delete"
              aria-label={`Remove ${rt.description}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>

        {isExpanded && paidItems.length > 0 && (
          <div className="border-t border-black/[0.05] px-3 py-1.5 space-y-0.5 bg-sky-50/30">
            {paidItems.map((paidItem) => {
              const dateStr = paidItem.paidDate || paidItem.date;
              return (
                <div
                  key={paidItem.id}
                  className="group/sub flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/80 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-medium text-foreground/85 truncate block">
                      {dateStr ? formatDisplayDate(dateStr) : paidItem.description}
                    </span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-foreground/85 shrink-0">
                    {formatCurrency(paidItem.amount, paidItem.currency)}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/sub:opacity-100 transition-opacity">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => onEditItem(paidItem)}
                      title="Edit payment"
                      aria-label={`Edit ${paidItem.description}`}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => onDeleteItem(paidItem)}
                      title="Delete payment"
                      aria-label={`Delete ${paidItem.description}`}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPlannedRecurringRow = (summary: ProjectRecurringSummary) => {
    const { rt, nextPaymentDate, effectiveEndDate } = summary;
    const rtInForecast = !rt.ignored;
    const nextPaymentStr = nextPaymentDate ? formatDisplayDate(formatYMD(nextPaymentDate)) : null;
    const amountColor = !rtInForecast
      ? 'line-through text-muted-foreground'
      : rt.type === 'revenue'
        ? 'text-emerald-700'
        : rt.type === 'investment'
          ? 'text-amber-700'
          : 'text-foreground';

    const handlePayOneHover = () => {
      setPreview(previewPayRecurringToday({ summary, project, baseCurrency }));
    };

    const handlePayOneClick = () => {
      const delta = previewPayRecurringToday({ summary, project, baseCurrency });
      onPayRecurringToday(rt);
      triggerPulse(delta);
    };

    const handleForecastHover = () => {
      setPreview(
        previewToggleRecurringForecast({
          summary,
          project,
          transactions,
          baseCurrency,
          horizonDateStr,
        }),
      );
    };

    const handleForecastClick = () => {
      const delta = previewToggleRecurringForecast({
        summary,
        project,
        transactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleRecurringForecast(rt);
      triggerPulse(delta);
    };

    return (
      <div
        key={`planned-rt-${rt.id}`}
        className={cn(
          'group/row flex items-center gap-3 min-h-[58px] rounded-2xl px-3.5 py-2.5 transition-[background-color,opacity] duration-150',
          rtInForecast
            ? 'bg-white/80 hover:bg-white'
            : 'bg-white/35 opacity-55 hover:opacity-85',
        )}
      >
        {/* Circular pay-one-occurrence button (distinct icon inside circle) */}
        <button
          type="button"
          disabled={!rtInForecast || !nextPaymentDate}
          onMouseEnter={handlePayOneHover}
          onMouseLeave={clearPreview}
          onFocus={handlePayOneHover}
          onBlur={clearPreview}
          onClick={handlePayOneClick}
          title={`Mark one occurrence paid today (${formatCurrency(rt.amount, rt.currency)})`}
          aria-label={`Pay one occurrence of ${rt.description} today`}
          className={cn(
            'group/payone relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring',
            !rtInForecast || !nextPaymentDate
              ? 'border-foreground/25 text-foreground/30 cursor-not-allowed'
              : 'border-violet-500/70 bg-violet-50/70 text-violet-700 hover:border-solid hover:border-primary hover:bg-primary hover:text-primary-foreground cursor-pointer',
          )}
        >
          <Repeat className="h-2.5 w-2.5 group-hover/payone:hidden" aria-hidden="true" />
          <Check className="h-3 w-3 hidden group-hover/payone:block stroke-[2.25]" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <ExpenseDescription
            description={rt.description}
            paid={true}
            ignored={rt.ignored}
            className="text-[14.5px] font-medium"
          />
          {(() => {
            const subline = [
              nextPaymentStr,
              `${FREQUENCY_LABELS[rt.frequency]}${effectiveEndDate ? ` until ${formatDisplayDate(effectiveEndDate)}` : ''}`,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <span
                className="block truncate text-[11px] text-muted-foreground mt-0.5 tabular-nums"
                title={subline}
              >
                {subline}
              </span>
            );
          })()}
        </div>

        {projectCategoriesEnabled && (
          <div
            className={cn(
              'shrink-0 hidden sm:block',
              !rt.category &&
              'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100 transition-opacity',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <CategoryCell
              category={rt.category}
              onSelect={(cat) => onUpdateRecurringCategory(rt, cat)}
              existingCategories={existingCategories}
              allowProjectLink={false}
              disabled={rt.ignored}
            />
          </div>
        )}

        <span
          className={cn(
            'shrink-0 tabular-nums text-[14.5px] ml-auto',
            getExpenseAmountClasses({
              paid: true,
              ignored: rt.ignored,
              colorClass: amountColor,
            }),
          )}
        >
          {rt.type === 'revenue' ? '+ ' : ''}
          {formatCurrency(rt.amount, rt.currency)}
        </span>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {forecastMode === 'switch' ? (
            <div
              className="flex items-center"
              onMouseEnter={handleForecastHover}
              onMouseLeave={clearPreview}
              onFocus={handleForecastHover}
              onBlur={clearPreview}
            >
              <Switch
                size="sm"
                checked={rtInForecast}
                disabled={!inForecast}
                onCheckedChange={handleForecastClick}
                aria-label={rtInForecast ? `Exclude ${rt.description} from forecast` : `Include ${rt.description} in forecast`}
                title={rtInForecast ? 'Included in projection — switch off to test without it' : 'Excluded from projection — switch on to include'}
              />
            </div>
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              onMouseEnter={handleForecastHover}
              onMouseLeave={clearPreview}
              onClick={handleForecastClick}
              className="sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity"
              title="Move to Ideas"
              aria-label={`Move ${rt.description} to Ideas`}
            >
              <ArrowDownRight className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          )}

          <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onEditRecurring(rt)}
              title="Edit recurring"
              aria-label={`Edit ${rt.description}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemoveRecurring(rt)}
              title="Unlink or delete"
              aria-label={`Remove ${rt.description}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Sticky Top Workspace Navbar */}
      <nav
        aria-label="Project workspace navigation"
        className="sticky top-0 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 py-2.5 sm:h-14 bg-background/95 backdrop-blur-md flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-semibold text-foreground/80 hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Projects</span>
          </button>
          <CashSummary variant="pill" hideBaselineNet highlightedMetric={highlightedCashMetric} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {visibleBudgets.length === 0 && (
            <>
              {!hasEmergencyBudget && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onAddEmergencyBuffer(project)}
                  className="h-8 bg-transparent text-foreground hover:bg-rose-100/90 hover:text-rose-800"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Add emergency buffer
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={onOpenAddBudgetDialog}
                className="h-8"
              >
                <Plus className="h-3.5 w-3.5" />
                Add budget
              </Button>
            </>
          )}

          {project.archived && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onToggleArchiveProject(project)}
              className="h-8"
            >
              <ArchiveRestore className="h-3.5 w-3.5" />
              Restore
            </Button>
          )}

          <Popover open={infoOpen} onOpenChange={setInfoOpen}>
            <PopoverTrigger asChild>
              <Button
                size="icon-sm"
                variant="secondary"
                title="Project info & settings"
                aria-label="Project info & settings"
              >
                <Info className="h-3.5 w-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 rounded-3xl p-4 space-y-3.5">
              {/* Total & Target summary */}
              <div className="rounded-2xl bg-card p-3.5 space-y-2.5 tabular-nums">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {stats.effectiveTotal < -0.005 ? 'Net gain' : 'Total'}
                  </span>
                  <span
                    className={cn(
                      'text-base font-semibold',
                      stats.effectiveTotal < -0.005 ? 'text-emerald-700' : 'text-foreground',
                    )}
                  >
                    {stats.effectiveTotal < -0.005
                      ? `+ ${formatCurrency(Math.abs(stats.effectiveTotal), baseCurrency)}`
                      : formatCurrency(Math.max(0, stats.effectiveTotal), baseCurrency)}
                  </span>
                </div>

                {!isWishlist && !project.archived && (
                  <div className="pt-2.5 border-t border-border/60 flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
                        {isLocked ? (
                          <Lock className="h-3.5 w-3.5 text-foreground/75 shrink-0" aria-hidden="true" />
                        ) : (
                          <LockOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                        )}
                        <span>Target</span>
                        {isLocked && baselineInBase != null && (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                              !hasMeaningfulDelta
                                ? 'bg-white text-foreground/75'
                                : baselineDelta > 0
                                  ? 'bg-rose-100/90 text-rose-800'
                                  : 'bg-emerald-100/90 text-emerald-800',
                            )}
                          >
                            {!hasMeaningfulDelta
                              ? 'On target'
                              : baselineDeltaPct && baselineDeltaPct > 0
                                ? `${baselineDelta > 0 ? '+' : '−'}${baselineDeltaPct}%`
                                : `${baselineDelta > 0 ? '+' : '−'} ${formatCurrency(Math.abs(baselineDelta), baseCurrency)}`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {isLocked && baselineInBase != null
                          ? formatCurrency(Math.max(0, baselineInBase), baseCurrency)
                          : 'Not locked yet'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleLockPlan(project)}
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-xs font-medium text-foreground/85 hover:text-foreground transition-colors cursor-pointer shrink-0"
                    >
                      {isLocked ? 'Unlock' : 'Lock current'}
                    </button>
                  </div>
                )}
              </div>

              {/* Project Dates */}
              {!isWishlist && (
                <div className="px-1 space-y-2.5">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground block">
                      Dates
                    </span>
                    <ProjectDateRange
                      startDate={project.startDate}
                      endDate={project.endDate}
                      onChange={onUpdateProjectDates}
                    />
                  </div>

                  {hasProjectDates && (
                    <div className="rounded-2xl bg-[#F4F3EF]">
                      <button
                        type="button"
                        onClick={() => setSkipEstimatesOpen((prev) => !prev)}
                        aria-expanded={skipEstimatesOpen}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left rounded-2xl hover:bg-[#ECEAE4]/70 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-foreground truncate">
                            Skip estimates
                          </span>
                          {skippedEstimateIds.length > 0 && (
                            <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/80">
                              {skippedEstimateIds.length}
                            </span>
                          )}
                        </span>
                        <ChevronDown
                          className={cn(
                            'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                            skipEstimatesOpen && 'rotate-180',
                          )}
                        />
                      </button>

                      {skipEstimatesOpen && (
                        <div className="px-3 pb-2.5 pt-0.5 space-y-1">
                          {availableEstimates.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground py-1">
                              No daily estimates yet.
                            </p>
                          ) : (
                            availableEstimates.map((est) => {
                              const checked = skippedEstimateIds.includes(est.id);
                              const daily = getEstimateDailyRate(est.amount, est.frequency);
                              return (
                                <button
                                  key={est.id}
                                  type="button"
                                  onClick={() => toggleSkippedEstimate(est.id)}
                                  className={cn(
                                    'flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer',
                                    checked
                                      ? 'bg-white text-foreground'
                                      : 'text-foreground/80 hover:bg-white/65 hover:text-foreground',
                                  )}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={cn(
                                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors',
                                        checked
                                          ? 'border-foreground bg-foreground text-white'
                                          : 'border-black/15 bg-white',
                                      )}
                                    >
                                      {checked && <Check className="h-2.5 w-2.5" />}
                                    </span>
                                    <span className="text-xs font-medium truncate">
                                      {est.description}
                                    </span>
                                  </span>
                                  <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                    {formatCurrency(daily, est.currency)}/d
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Edit project details */}
              <div className="pt-2.5 border-t border-border/50">
                <button
                  type="button"
                  onClick={() => {
                    setInfoOpen(false);
                    onEditProject(project);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Edit project details</span>
                </button>
              </div>
            </PopoverContent>
          </Popover>

          <Button
            size="icon-sm"
            variant="secondary"
            onClick={() => onDeleteProject(project)}
            title={`Delete ${isWishlist ? 'wishlist' : 'project'}`}
            aria-label={`Delete ${isWishlist ? 'wishlist' : 'project'}`}
            className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </nav>

      {/* Scrollable Project Title */}
      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] leading-[1.25] pb-0.5 text-foreground truncate">
            {project.name}
          </h1>
          {project.archived && (
            <span className="inline-flex items-center rounded-full bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              Archived
            </span>
          )}
        </div>
      </header>

      {/* Sticky Paid / Planned Summary Strip (docks directly beneath top navbar while scrolling items & budgets) */}
      <div className="mt-3 lg:sticky lg:top-14 z-20 -mx-3 px-3 sm:-mx-4 sm:px-4 pt-1 pb-3 bg-background/95 backdrop-blur-md">
        <WorkspaceSummaryCards
          paid={stats.paid}
          unpaid={stats.unpaid}
          paidExpenses={stats.paidExpenses}
          paidRevenues={stats.paidRevenues}
          unpaidExpenses={stats.unpaidExpenses}
          unpaidRevenues={stats.unpaidRevenues}
          inForecast={inForecast}
          baseCurrency={baseCurrency}
          showForecastSwitch={!project.archived && (!inForecast || Math.abs(stats.unpaid) >= 0.005 || Math.abs(stats.paid) < 0.005)}
          onForecastToggle={handleProjectForecastClick}
          onForecastHover={() => {
            setHighlightedCashMetric('projected');
            handleProjectForecastHover();
          }}
          onForecastLeave={() => {
            setHighlightedCashMetric(null);
            clearPreview();
          }}
        />
      </div>

      {/* Two-Column Standalone Items Split: Left = Paid (Today), Right = Planned (Future) */}
      <section aria-label="Project paid and planned items" className="mt-1">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* LEFT LANE — Paid Items */}
          <div className="rounded-3xl bg-sky-50/45 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-sky-950">Paid</h2>
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-900">
                  {paidFeedEntries.length}
                </span>
              </div>
            </div>

            <InlineQuickAdd
              accent="sky"
              currency={sessionCurrency}
              onCurrencyChange={setSessionCurrency}
              placeholder="Add paid item…"
              onQuickAdd={(description, amount, currency, type) => {
                setSessionCurrency(currency);
                onQuickAddStandalone({ paid: true, ignored: false, description, amount, currency, type });
              }}
              onOpenFullDialog={(prefill) => onOpenAddItemDialog({ paid: true, prefill })}
            />

            {paidFeedEntries.length === 0 ? (
              <p className="text-xs text-foreground/60 text-center py-5">
                Paid items appear here and update your{' '}
                <span
                  onMouseEnter={() => setHighlightedCashMetric('current')}
                  onMouseLeave={() => setHighlightedCashMetric(null)}
                  className="rounded-md px-1 -mx-0.5 py-0.5 font-medium text-sky-900/85 underline decoration-sky-700/35 decoration-dotted underline-offset-3 hover:bg-sky-100 hover:text-sky-950 hover:decoration-sky-700 transition-colors cursor-default"
                >
                  Current Cash
                </span>{' '}
                available.
              </p>
            ) : (
              <div className="space-y-1.5">
                {paidFeedEntries.map((entry) =>
                  entry.kind === 'item'
                    ? renderStandaloneRow(entry.item, 'paid')
                    : renderPaidRecurringRow(entry.summary),
                )}
              </div>
            )}
          </div>

          {/* RIGHT LANE — Planned Items */}
          <div className="rounded-3xl bg-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-foreground">Planned</h2>
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/75">
                  {plannedFeedEntries.length}
                </span>
              </div>
            </div>

            <InlineQuickAdd
              accent="stone"
              currency={sessionCurrency}
              onCurrencyChange={setSessionCurrency}
              placeholder="Add planned item…"
              onQuickAdd={(description, amount, currency, type) => {
                setSessionCurrency(currency);
                onQuickAddStandalone({ paid: false, ignored: false, description, amount, currency, type });
              }}
              onOpenFullDialog={(prefill) => onOpenAddItemDialog({ paid: false, prefill })}
            />

            {plannedFeedEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-5">
                Planned items sit here and affect the{' '}
                <span
                  onMouseEnter={() => setHighlightedCashMetric('projected')}
                  onMouseLeave={() => setHighlightedCashMetric(null)}
                  className="rounded-md px-1 -mx-0.5 py-0.5 font-medium text-foreground/80 underline decoration-foreground/30 decoration-dotted underline-offset-3 hover:bg-white hover:text-foreground hover:decoration-foreground/60 transition-colors cursor-default"
                >
                  Projected Cash
                </span>{' '}
                you&apos;ll own.
              </p>
            ) : (
              <div className="space-y-1.5">
                {plannedFeedEntries.map((entry) =>
                  entry.kind === 'item'
                    ? renderStandaloneRow(entry.item, 'planned')
                    : renderPlannedRecurringRow(entry.summary),
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Split-Across-the-Seam Budgets */}
      {visibleBudgets.length > 0 && (
        <section aria-label="Budgets" className="mt-7 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Budgets
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {!hasEmergencyBudget && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onAddEmergencyBuffer(project)}
                  className="bg-transparent text-foreground hover:bg-rose-100/90 hover:text-rose-800"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Add emergency buffer
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={onOpenAddBudgetDialog}
              >
                <Plus className="h-3.5 w-3.5" />
                Add budget
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {visibleBudgets.map((budget) => {
              const calc = getEstimateBudgetCalculations(
                budget,
                projectItems,
                baseCurrency,
                recurringContext,
              );
              return (
                <SplitBudgetBlock
                  key={budget.id}
                  budget={budget}
                  calc={calc}
                  project={project}
                  allProjectItems={projectItems}
                  transactions={transactions}
                  baseCurrency={baseCurrency}
                  horizonDateStr={horizonDateStr}
                  forecastMode={forecastMode}
                  isExpanded={expandedBudgets.has(budget.id)}
                  onToggleExpand={() => onToggleExpandBudget(budget.id)}
                  settledIds={settledIds}
                  projectCategoriesEnabled={projectCategoriesEnabled}
                  existingCategories={existingCategories}
                  activeEmergencyBudget={activeEmergencyBudget}
                  activeEmergencyCalc={activeEmergencyCalc}
                  expandedRecurring={expandedRecurring}
                  onToggleExpandRecurring={onToggleExpandRecurring}
                  onQuickAddChild={(b, paid, desc, amt, cur, type) => {
                    setSessionCurrency(cur);
                    onQuickAddBudgetChild(b, paid, desc, amt, cur, type);
                  }}
                  quickAddCurrency={sessionCurrency}
                  onQuickAddCurrencyChange={setSessionCurrency}
                  onOpenAddChildDialog={onOpenAddBudgetChildDialog}
                  onToggleChildPaid={onToggleItemPaid}
                  onToggleChildForecast={onToggleItemForecast}
                  onEditItem={onEditItem}
                  onDeleteItem={onDeleteItem}
                  onUpdateItemCategory={onUpdateItemCategory}
                  onToggleBudgetDone={onToggleBudgetDone}
                  onToggleBudgetForecast={onToggleItemForecast}
                  onEditBudget={onEditBudget}
                  onDeleteBudget={onDeleteItem}
                  onToggleExcludeFromEmergency={onToggleExcludeFromEmergency}
                  onJumpToBudget={onJumpToBudget}
                  onUpdateRecurringCategory={onUpdateRecurringCategory}
                  onPayRecurringToday={onPayRecurringToday}
                  onToggleRecurringForecast={onToggleRecurringForecast}
                  onEditRecurring={onEditRecurring}
                  onRemoveRecurring={onRemoveRecurring}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* 3-Stage Flow Mode: Ideas Zone (Zero Cash Impact) */}
      {forecastMode === 'stages' && (
        <section
          aria-label="Ideas not counted in forecast"
          className="mt-7 rounded-3xl bg-card/55 p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-[15px] font-semibold text-foreground">Ideas</h2>
              <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                {totalIdeasCount}
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              Zero cash impact until moved to Planned
            </span>
          </div>

          <InlineQuickAdd
            accent="dashed"
            currency={sessionCurrency}
            onCurrencyChange={setSessionCurrency}
            placeholder="Jot down an idea (off forecast)…"
            onQuickAdd={(description, amount, currency, type) => {
              setSessionCurrency(currency);
              onQuickAddStandalone({ paid: false, ignored: true, description, amount, currency, type });
            }}
          />

          {totalIdeasCount > 0 && (
            <div className="space-y-1.5">
              {/* Idea standalone & sub items */}
              {[...ideaStandaloneItems, ...ideaSubItems].map((item) => {
                const parentBudget = item.parentEstimateId
                  ? allThisProjectItems.find((b) => b.id === item.parentEstimateId)
                  : undefined;

                const handlePromoteHover = () => {
                  setPreview(
                    previewToggleItemForecast({
                      item,
                      project,
                      projectItems,
                      transactions,
                      baseCurrency,
                      horizonDateStr,
                    }),
                  );
                };

                const handlePromoteClick = () => {
                  const delta = previewToggleItemForecast({
                    item,
                    project,
                    projectItems,
                    transactions,
                    baseCurrency,
                    horizonDateStr,
                  });
                  onToggleItemForecast(item);
                  triggerPulse(delta);
                };

                return (
                  <div
                    key={item.id}
                    className="group/idea flex items-center gap-3 rounded-2xl bg-card/65 hover:bg-card px-3.5 py-2.5 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14.5px] font-medium text-foreground/85 truncate">
                          {item.description}
                        </span>
                        {parentBudget && (
                          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {parentBudget.description}
                          </span>
                        )}
                        {item.paid && (
                          <span className="rounded-full bg-sky-100/80 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                            Paid
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="text-[14px] font-medium tabular-nums text-foreground/75 shrink-0">
                      {formatCurrency(item.amount, item.currency)}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onMouseEnter={handlePromoteHover}
                        onMouseLeave={clearPreview}
                        onFocus={handlePromoteHover}
                        onBlur={clearPreview}
                        onClick={handlePromoteClick}
                        className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        <span>{item.paid ? 'Include' : 'Plan'}</span>
                      </button>

                      {!item.paid && (
                        <button
                          type="button"
                          onClick={() => onPromoteIdeaToPaid(item)}
                          className="sm:opacity-0 sm:group-hover/idea:opacity-100 sm:focus-within:opacity-100 inline-flex items-center rounded-full bg-sky-100/80 px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-200/80 transition-all cursor-pointer"
                          title="Mark paid now"
                        >
                          Pay
                        </button>
                      )}

                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="sm:opacity-0 sm:group-hover/idea:opacity-100"
                        onClick={() => onEditItem(item)}
                        title="Edit"
                        aria-label={`Edit ${item.description}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="sm:opacity-0 sm:group-hover/idea:opacity-100"
                        onClick={() => onDeleteItem(item)}
                        title="Delete"
                        aria-label={`Delete ${item.description}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </div>
                );
              })}

              {/* Idea Budgets */}
              {ideaBudgets.map((budget) => {
                const handlePromoteHover = () => {
                  setPreview(
                    previewToggleBudgetForecast({
                      budget,
                      project,
                      projectItems,
                      transactions,
                      baseCurrency,
                      horizonDateStr,
                    }),
                  );
                };

                const handlePromoteClick = () => {
                  const delta = previewToggleBudgetForecast({
                    budget,
                    project,
                    projectItems,
                    transactions,
                    baseCurrency,
                    horizonDateStr,
                  });
                  onToggleItemForecast(budget);
                  triggerPulse(delta);
                };

                return (
                  <div
                    key={budget.id}
                    className="group/idea flex items-center gap-3 rounded-2xl bg-card/65 hover:bg-card px-3.5 py-2.5 transition-colors"
                  >
                    <span className="rounded-full bg-sky-100/85 px-2 py-0.5 text-[11px] font-semibold text-sky-800 shrink-0">
                      Budget
                    </span>
                    <span className="text-[14.5px] font-medium text-foreground/85 truncate flex-1">
                      {budget.description}
                    </span>
                    <span className="text-[14px] font-medium tabular-nums text-foreground/75 shrink-0">
                      {formatCurrency(budget.amount, budget.currency)}
                    </span>
                    <button
                      type="button"
                      onMouseEnter={handlePromoteHover}
                      onMouseLeave={clearPreview}
                      onFocus={handlePromoteHover}
                      onBlur={clearPreview}
                      onClick={handlePromoteClick}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      <span>Plan</span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="sm:opacity-0 sm:group-hover/idea:opacity-100"
                      onClick={() => onEditBudget(budget)}
                      title="Edit budget"
                      aria-label={`Edit ${budget.description}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="sm:opacity-0 sm:group-hover/idea:opacity-100"
                      onClick={() => onDeleteItem(budget)}
                      title="Delete budget"
                      aria-label={`Delete ${budget.description}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                );
              })}

              {/* Idea Recurring */}
              {ideaRecurring.map((summary) => {
                const handlePromoteHover = () => {
                  setPreview(
                    previewToggleRecurringForecast({
                      summary,
                      project,
                      transactions,
                      baseCurrency,
                      horizonDateStr,
                    }),
                  );
                };

                const handlePromoteClick = () => {
                  const delta = previewToggleRecurringForecast({
                    summary,
                    project,
                    transactions,
                    baseCurrency,
                    horizonDateStr,
                  });
                  onToggleRecurringForecast(summary.rt);
                  triggerPulse(delta);
                };

                return (
                  <div
                    key={`idea-rt-${summary.rt.id}`}
                    className="group/idea flex items-center gap-3 rounded-2xl bg-card/65 hover:bg-card px-3.5 py-2.5 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-100/85 px-2 py-0.5 text-[11px] font-semibold text-violet-800 shrink-0">
                      <Repeat className="h-3 w-3" />
                      {FREQUENCY_LABELS[summary.rt.frequency]}
                    </span>
                    <span className="text-[14.5px] font-medium text-foreground/85 truncate flex-1">
                      {summary.rt.description}
                    </span>
                    <span className="text-[14px] font-medium tabular-nums text-foreground/75 shrink-0">
                      {formatCurrency(summary.rt.amount, summary.rt.currency)}
                      {FREQUENCY_SHORT_UNITS[summary.rt.frequency]}
                    </span>
                    <button
                      type="button"
                      onMouseEnter={handlePromoteHover}
                      onMouseLeave={clearPreview}
                      onFocus={handlePromoteHover}
                      onBlur={clearPreview}
                      onClick={handlePromoteClick}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      <span>Plan</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
