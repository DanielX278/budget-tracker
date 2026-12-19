import { useState, type CSSProperties } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Link2,
  Pencil,
  RotateCcw,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { getCategoryMeta } from '@/lib/categories';
import { hexToRgb } from '@/lib/oklab';
import { useData } from '@/contexts/DataContext';
import {
  cn,
  formatDisplayDate,
} from '@/lib/utils';
import {
  getExpenseAmountClasses,
  getExpenseRowStatusClasses,
  isExpenseOverdue,
} from '@/lib/expense-status';
import type { EstimateBudgetCalculation } from '@/lib/estimate-utils';
import {
  previewToggleBudgetDone,
  previewToggleBudgetForecast,
  previewToggleExcludeFromEmergency,
  previewToggleItemForecast,
  previewToggleItemPaid,
  previewPayRecurringToday,
  previewToggleRecurringForecast,
} from '@/lib/project-cash-preview';
import { useCashPreviewActions } from '@/contexts/CashPreviewContext';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { InlineQuickAdd } from '@/components/projects/InlineQuickAdd';
import { ProjectRecurringRow } from '@/components/projects/ProjectRecurringRow';
import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';

interface SplitBudgetBlockProps {
  budget: ProjectItem;
  calc: EstimateBudgetCalculation;
  project: Project;
  allProjectItems: ProjectItem[];
  transactions: Transaction[];
  baseCurrency: Currency;
  horizonDateStr: string;
  forecastMode: 'switch' | 'stages';
  isExpanded: boolean;
  onToggleExpand: () => void;
  settledIds: Set<string>;
  projectCategoriesEnabled: boolean;
  existingCategories: string[];
  activeEmergencyBudget?: ProjectItem;
  activeEmergencyCalc?: EstimateBudgetCalculation;
  expandedRecurring: Set<string>;
  onToggleExpandRecurring: (id: string) => void;
  onQuickAddChild: (budget: ProjectItem, paid: boolean, description: string, amount: number, currency: Currency, type?: 'expense' | 'revenue') => void;
  quickAddCurrency: Currency;
  onQuickAddCurrencyChange: (currency: Currency) => void;
  onOpenAddChildDialog: (budget: ProjectItem, paid: boolean, prefill?: { description: string; amount: string; currency?: Currency }) => void;
  onToggleChildPaid: (item: ProjectItem) => void;
  onToggleChildForecast: (item: ProjectItem) => void;
  onEditItem: (item: ProjectItem) => void;
  onDeleteItem: (item: ProjectItem) => void;
  onUpdateItemCategory: (item: ProjectItem, category: string | undefined) => void;
  onToggleBudgetDone: (budget: ProjectItem) => void;
  onToggleBudgetForecast: (budget: ProjectItem) => void;
  onEditBudget: (budget: ProjectItem) => void;
  onDeleteBudget: (budget: ProjectItem) => void;
  onToggleExcludeFromEmergency: (budget: ProjectItem) => void;
  onJumpToBudget: (budgetId: string) => void;
  onUpdateRecurringCategory: (rt: RecurringTransaction, category: string | undefined) => void;
  onPayRecurringToday: (rt: RecurringTransaction) => void;
  onToggleRecurringForecast: (rt: RecurringTransaction) => void;
  onEditRecurring: (rt: RecurringTransaction) => void;
  onRemoveRecurring: (rt: RecurringTransaction) => void;
}

const DEFAULT_WASH_HEX = '#64748B';

function toRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function buildBudgetHeaderWash(pct: number, categoryColor?: string): string {
  const clamped = Math.min(100, Math.max(0, pct));
  const hasCategoryColor = Boolean(categoryColor && /^#[0-9a-fA-F]{6}$/.test(categoryColor));
  const washHex = hasCategoryColor ? categoryColor! : DEFAULT_WASH_HEX;
  const washAlpha = hasCategoryColor ? 0.15 : 0.095;
  const p = `${clamped.toFixed(1)}%`;
  const washRgba = toRgba(washHex, washAlpha);
  return `linear-gradient(to right, ${washRgba} 0%, ${washRgba} ${p}, transparent ${p}, transparent 100%)`;
}

export function SplitBudgetBlock({
  budget,
  calc,
  project,
  allProjectItems,
  transactions,
  baseCurrency,
  horizonDateStr,
  forecastMode,
  isExpanded,
  onToggleExpand,
  settledIds,
  projectCategoriesEnabled,
  existingCategories,
  activeEmergencyBudget,
  activeEmergencyCalc,
  expandedRecurring,
  onToggleExpandRecurring,
  onQuickAddChild,
  quickAddCurrency,
  onQuickAddCurrencyChange,
  onOpenAddChildDialog,
  onToggleChildPaid,
  onToggleChildForecast,
  onEditItem,
  onDeleteItem,
  onUpdateItemCategory,
  onToggleBudgetDone,
  onToggleBudgetForecast,
  onEditBudget,
  onDeleteBudget,
  onToggleExcludeFromEmergency,
  onJumpToBudget,
  onUpdateRecurringCategory,
  onPayRecurringToday,
  onToggleRecurringForecast,
  onEditRecurring,
  onRemoveRecurring,
}: SplitBudgetBlockProps) {
  const { setPreview, clearPreview, triggerPulse } = useCashPreviewActions();
  const { categories, projects, overbudgetHeaderStyle } = useData();
  const [reopenCtaHovered, setReopenCtaHovered] = useState(false);

  const isBuffer = Boolean(budget.isEmergency);
  const inForecast = !budget.ignored;
  const projectInForecast = !project.ignored;
  const displayTitle = isBuffer
    ? (() => {
      const cleaned = budget.description.replace(/\s*\(\d+(?:\.\d+)?%\)\s*$/i, '').trim();
      if (!cleaned || /^(?:safety\s+buffer|emergency\s+fund)$/i.test(cleaned)) return 'Emergency buffer';
      return cleaned;
    })()
    : budget.description;

  // Split child items strictly into Paid (Left) vs Planned (Right)
  const visibleChildren = forecastMode === 'stages'
    ? calc.subItems.filter(s => !s.ignored)
    : calc.subItems;

  const paidChildren = visibleChildren.filter(s => s.paid);
  const plannedChildren = visibleChildren.filter(s => !s.paid);
  const plannedItemsCount = plannedChildren.length + calc.nestedRecurringSummaries.length;

  const usedAmount = isBuffer ? calc.totalUsedAmount : calc.subItemsSum;
  const hasAbsorbedStrip = isBuffer && calc.absorbedOverdrafts.length > 0;

  const ownBufferEntry =
    !isBuffer && !budget.excludeFromEmergency && activeEmergencyCalc
      ? activeEmergencyCalc.absorbedOverdrafts.find((ov) => ov.estimateId === budget.id)
      : undefined;
  const coveredInBudgetCur = (() => {
    if (!ownBufferEntry || ownBufferEntry.coverageStatus === 'exhausted') return 0;
    if (ownBufferEntry.coverageStatus === 'full') return calc.overdraftAmount;
    return convertCurrency(ownBufferEntry.coveredAmountCHF, baseCurrency, budget.currency);
  })();
  const uncoveredOverdraft = Math.max(0, calc.overdraftAmount - coveredInBudgetCur);
  const hasUncoveredOverdraft =
    calc.isOverBudget && (isBuffer || uncoveredOverdraft > 0.005);

  const progressPct =
    calc.originalAmount <= 0
      ? usedAmount > 0
        ? 100
        : 0
      : Math.min(100, Math.max(0, (usedAmount / calc.originalAmount) * 100));

  const tone: 'buffer' | 'over' | 'done' | 'warn' | 'default' = !inForecast
    ? 'default'
    : calc.isClosed
      ? 'done'
      : hasUncoveredOverdraft
        ? 'over'
        : isBuffer
          ? 'buffer'
          : progressPct >= 85
            ? 'warn'
            : 'default';

  const categoryColor =
    !isBuffer && budget.category
      ? getCategoryMeta(budget.category, categories, projects).color
      : undefined;

  const bufferRemainingPct =
    calc.originalAmount <= 0
      ? 0
      : Math.min(100, Math.max(0, (calc.remainingAmount / calc.originalAmount) * 100));

  const headerWashStyle: CSSProperties | undefined = (() => {
    if (!inForecast) return undefined;
    if (isBuffer) {
      if (bufferRemainingPct <= 0) return undefined;
      const p = `${bufferRemainingPct.toFixed(1)}%`;
      return {
        backgroundImage: `linear-gradient(to left, var(--estimate-wash-destructive) 0%, var(--estimate-wash-destructive) ${p}, transparent ${p}, transparent 100%)`,
      };
    }
    if (progressPct <= 0) return undefined;
    return {
      backgroundImage: buildBudgetHeaderWash(progressPct, categoryColor),
    };
  })();

  const dotClass = !inForecast
    ? 'bg-foreground/30'
    : tone === 'done'
      ? 'bg-emerald-600'
      : tone === 'over' || tone === 'buffer'
        ? 'bg-rose-600'
        : tone === 'warn'
          ? 'bg-amber-600'
          : 'bg-sky-600';

  const canToggleBufferAbsorption =
    !isBuffer &&
    inForecast &&
    budget.type === 'expense' &&
    calc.isOverBudget &&
    Boolean(activeEmergencyBudget && activeEmergencyCalc);

  const isFullyCoveredByBuffer =
    !isBuffer &&
    calc.isOverBudget &&
    !budget.excludeFromEmergency &&
    !hasUncoveredOverdraft &&
    coveredInBudgetCur > 0.005;

  const bufferStatusLabel = (() => {
    const overdraftStr = formatCurrency(calc.overdraftAmount, budget.currency);
    if (!activeEmergencyCalc) return `${overdraftStr} over`;
    if (budget.excludeFromEmergency) return 'Not in emergency buffer';
    const entry = activeEmergencyCalc.absorbedOverdrafts.find(
      (ov) => ov.estimateId === budget.id,
    );
    if (entry) {
      if (entry.coverageStatus === 'full') return 'Covered by emergency buffer';
      if (entry.coverageStatus === 'partial') {
        return `${formatCurrency(coveredInBudgetCur, budget.currency)} covered · ${formatCurrency(uncoveredOverdraft, budget.currency)} not covered`;
      }
      return 'Not covered (emergency buffer ran out)';
    }
    if (!activeEmergencyCalc.isOverBudget) return 'Covered by emergency buffer';
    if (activeEmergencyCalc.subItemsSumCHF < activeEmergencyCalc.originalAmountCHF) {
      return `${formatCurrency(coveredInBudgetCur, budget.currency)} covered · ${formatCurrency(uncoveredOverdraft, budget.currency)} not covered`;
    }
    return 'Not covered (emergency buffer ran out)';
  })();

  const handleBufferToggleHover = (targetBudget: ProjectItem = budget) => {
    setPreview(
      previewToggleExcludeFromEmergency({
        budget: targetBudget,
        project,
        projectItems: allProjectItems,
        baseCurrency,
        horizonDateStr,
      }),
    );
  };

  const handleBufferToggleClick = (targetBudget: ProjectItem = budget) => {
    const delta = previewToggleExcludeFromEmergency({
      budget: targetBudget,
      project,
      projectItems: allProjectItems,
      baseCurrency,
      horizonDateStr,
    });
    onToggleExcludeFromEmergency(targetBudget);
    triggerPulse(delta);
  };

  const handleBudgetForecastHover = () => {
    setPreview(
      previewToggleBudgetForecast({
        budget,
        project,
        projectItems: allProjectItems,
        transactions,
        baseCurrency,
        horizonDateStr,
      }),
    );
  };

  const handleBudgetForecastClick = () => {
    const delta = previewToggleBudgetForecast({
      budget,
      project,
      projectItems: allProjectItems,
      transactions,
      baseCurrency,
      horizonDateStr,
    });
    onToggleBudgetForecast(budget);
    triggerPulse(delta);
  };

  const handleBudgetDoneHover = () => {
    setPreview(
      previewToggleBudgetDone({
        budget,
        project,
        projectItems: allProjectItems,
        baseCurrency,
        horizonDateStr,
      }),
    );
  };

  const handleBudgetDoneClick = () => {
    const delta = previewToggleBudgetDone({
      budget,
      project,
      projectItems: allProjectItems,
      baseCurrency,
      horizonDateStr,
    });
    onToggleBudgetDone(budget);
    triggerPulse(delta);
  };

  const renderChildRow = (sub: ProjectItem, side: 'paid' | 'planned') => {
    const subInForecast = !sub.ignored;
    const amountColor = !subInForecast
      ? 'line-through text-muted-foreground'
      : sub.type === 'revenue'
        ? 'text-emerald-700'
        : sub.type === 'investment'
          ? 'text-amber-700'
          : 'text-foreground/85';

    const handlePayHover = () => {
      setPreview(
        previewToggleItemPaid({
          item: sub,
          project,
          projectItems: allProjectItems,
          transactions,
          baseCurrency,
          horizonDateStr,
        }),
      );
    };

    const handlePayClick = () => {
      const delta = previewToggleItemPaid({
        item: sub,
        project,
        projectItems: allProjectItems,
        transactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleChildPaid(sub);
      triggerPulse(delta);
    };

    const handleSubForecastHover = () => {
      setPreview(
        previewToggleItemForecast({
          item: sub,
          project,
          projectItems: allProjectItems,
          transactions,
          baseCurrency,
          horizonDateStr,
        }),
      );
    };

    const handleSubForecastClick = () => {
      const delta = previewToggleItemForecast({
        item: sub,
        project,
        projectItems: allProjectItems,
        transactions,
        baseCurrency,
        horizonDateStr,
      });
      onToggleChildForecast(sub);
      triggerPulse(delta);
    };

    return (
      <div
        key={sub.id}
        className={cn(
          'group/sub flex items-center gap-2.5 min-h-[52px] rounded-xl px-2.5 py-2 transition-[background-color,opacity] duration-150',
          subInForecast
            ? 'bg-white/75 hover:bg-white'
            : 'bg-white/35 opacity-55 hover:opacity-85',
          getExpenseRowStatusClasses({
            paid: sub.paid,
            date: sub.date,
            ignored: sub.ignored,
            justSettled: settledIds.has(sub.id),
            skipLeftAccent: true,
          }),
        )}
      >
        <PaidStatusToggle
          size="sm"
          paid={sub.paid}
          date={sub.date}
          ignored={sub.ignored}
          onToggle={handlePayClick}
          onMouseEnter={handlePayHover}
          onMouseLeave={clearPreview}
          onFocus={handlePayHover}
          onBlur={clearPreview}
        />

        <div className="min-w-0 flex-1 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 min-w-0">
            {sub.linkedTransactionId && (
              <span title="Linked to transaction">
                <Link2 className="h-3 w-3 text-muted-foreground shrink-0" />
              </span>
            )}
            <ExpenseDescription
              description={sub.description}
              originalDescription={sub.originalDescription}
              paid={sub.paid}
              ignored={sub.ignored}
              className="text-[13.5px] font-medium leading-[20px]"
            />
          </div>
          {(sub.date || (sub.paid && sub.paidDate)) && (
            <span
              className={cn(
                'text-[11px] leading-[16px] block tabular-nums',
                isExpenseOverdue(sub.paid, sub.date, sub.ignored)
                  ? 'text-rose-800 font-medium'
                  : 'text-muted-foreground',
              )}
            >
              {sub.paid && sub.paidDate
                ? formatDisplayDate(sub.paidDate)
                : sub.date
                  ? formatDisplayDate(sub.date)
                  : null}
            </span>
          )}
        </div>

        {projectCategoriesEnabled && (
          <div
            className={cn(
              'shrink-0 hidden sm:block',
              !(sub.category || budget.category) &&
              'opacity-0 group-hover/sub:opacity-100 focus-within:opacity-100 transition-opacity',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn(!sub.category && budget.category && 'opacity-70')}>
              <CategoryCell
                category={sub.category || budget.category}
                onSelect={(cat) => onUpdateItemCategory(sub, cat)}
                existingCategories={existingCategories}
                allowProjectLink={false}
                disabled={sub.ignored || budget.ignored}
              />
            </div>
          </div>
        )}

        <span
          className={cn(
            'shrink-0 tabular-nums text-[13.5px]',
            getExpenseAmountClasses({
              paid: false,
              ignored: sub.ignored,
              colorClass: amountColor,
            }),
          )}
        >
          {sub.type === 'revenue' ? '+ ' : ''}
          {formatCurrency(sub.amount, sub.currency)}
        </span>

        {/* Mode-specific forecast control (Planned items only) + edit/delete */}
        <div
          className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/sub:opacity-100 sm:focus-within:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          {(side === 'planned' || !subInForecast) && (
            forecastMode === 'switch' ? (
              <div
                className="px-0.5"
                onMouseEnter={handleSubForecastHover}
                onMouseLeave={clearPreview}
                onFocus={handleSubForecastHover}
                onBlur={clearPreview}
              >
                <Switch
                  size="sm"
                  checked={subInForecast}
                  disabled={budget.ignored}
                  onCheckedChange={handleSubForecastClick}
                  aria-label={subInForecast ? `Exclude ${sub.description}` : `Include ${sub.description}`}
                  title={subInForecast ? 'Switch off to exclude from budget' : 'Switch on to include in budget'}
                />
              </div>
            ) : (
              <Button
                variant="ghost"
                size="icon-xs"
                onMouseEnter={handleSubForecastHover}
                onMouseLeave={clearPreview}
                onClick={handleSubForecastClick}
                title="Move to Ideas"
                aria-label={`Move ${sub.description} to Ideas`}
              >
                <ArrowDownRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            )
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onEditItem(sub)}
            title="Edit"
            aria-label={`Edit ${sub.description}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onDeleteItem(sub)}
            title="Delete"
            aria-label={`Delete ${sub.description}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      </div>
    );
  };

  return (
    <section
      id={`project-item-${budget.id}`}
      className={cn(
        'group/budget rounded-3xl transition-[background-color,opacity] duration-150',
        !inForecast
          ? isBuffer
            ? 'bg-rose-50/40 opacity-55 hover:opacity-85'
            : 'bg-[#ECEAE3]/55 opacity-55 hover:opacity-85'
          : isBuffer
            ? 'bg-rose-50/75'
            : 'bg-[#ECEAE3]',
      )}
    >
      {/* Top unified header spanning across the Left/Right seam with continuous left->right fill wash */}
      <div
        style={headerWashStyle}
        onClick={onToggleExpand}
        onMouseDown={(e) => {
          if (e.detail > 1) e.preventDefault();
        }}
        className={cn(
          'flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 min-h-[54px] px-5 py-3.5 cursor-pointer select-none transition-colors duration-150 overflow-hidden',
          isExpanded ? 'rounded-t-3xl' : 'rounded-3xl',
          inForecast &&
          (isBuffer
            ? 'bg-rose-50/90 hover:bg-rose-100/70'
            : 'bg-[#ECEAE3] hover:bg-[#E4E1D9]'),
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 flex-wrap">
          {isBuffer ? (
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
              <ShieldAlert className="h-4 w-4 text-rose-700" aria-hidden="true" />
            </span>
          ) : projectCategoriesEnabled ? (
            <div
              className={cn(
                'inline-flex h-5 w-5 shrink-0 items-center justify-center',
                !budget.category &&
                'sm:opacity-0 sm:group-hover/budget:opacity-100 sm:focus-within:opacity-100 transition-opacity',
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <CategoryCell
                category={budget.category}
                onSelect={(cat) => onUpdateItemCategory(budget, cat)}
                existingCategories={existingCategories}
                allowProjectLink={false}
                disabled={budget.ignored}
                compactIconOnly
              />
            </div>
          ) : (
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
              <span className={cn('h-2 w-2 rounded-full', dotClass)} aria-hidden="true" />
            </span>
          )}
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
              isExpanded && 'rotate-180 text-foreground',
            )}
          />
          <div className="flex items-baseline gap-1.5 min-w-0">
            <h3
              className={cn(
                'text-[15px] font-semibold tracking-[-0.01em] truncate leading-snug',
                isBuffer ? 'text-rose-950' : 'text-foreground',
              )}
            >
              {displayTitle}
            </h3>

            {/* Bold number always equals this budget's exact effective contribution to the project total */}
            <span className="inline-flex items-baseline gap-1.5 tabular-nums shrink-0 leading-snug">
              {calc.isClosed ? (
                <span className="text-[15px] font-semibold leading-snug text-emerald-800">
                  {formatCurrency(calc.subItemsSum, budget.currency)}
                </span>
              ) : isBuffer ? (
                calc.subItemsSum <= 0.005 ? (
                  <span className="text-[15px] font-semibold leading-snug text-rose-950">
                    {formatCurrency(calc.remainingAmount, budget.currency)} left
                  </span>
                ) : calc.remainingAmount > 0.005 ? (
                  <>
                    <span className="text-[15px] font-semibold leading-snug text-rose-950">
                      {formatCurrency(calc.effectiveAmount, budget.currency)}
                    </span>
                    <span className="text-xs text-rose-900/65 leading-snug">
                      · {formatCurrency(calc.remainingAmount, budget.currency)} left
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className={cn(
                        'text-[15px] font-semibold leading-snug',
                        calc.subItemsSum > budget.amount + 0.005 ? 'text-rose-700' : 'text-rose-950',
                      )}
                    >
                      {formatCurrency(calc.effectiveAmount, budget.currency)}
                    </span>
                    {calc.subItemsSum > budget.amount + 0.005 && (
                      <span className="text-xs text-rose-900/60 leading-snug">
                        / {formatCurrency(budget.amount, budget.currency)}
                      </span>
                    )}
                  </>
                )
              ) : calc.isOverBudget ? (
                overbudgetHeaderStyle === 'budget-plus-over' ? (
                  <>
                    <span className="text-[15px] font-semibold leading-snug text-foreground">
                      {formatCurrency(budget.amount, budget.currency)}
                    </span>
                    <span
                      className={cn(
                        'text-[15px] font-semibold leading-snug',
                        isFullyCoveredByBuffer ? 'text-amber-700' : 'text-rose-700',
                      )}
                    >
                      {`+ ${formatCurrency(calc.overdraftAmount, budget.currency)}`}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className={cn(
                        'text-[15px] font-semibold leading-snug',
                        isFullyCoveredByBuffer ? 'text-amber-700' : 'text-rose-700',
                      )}
                    >
                      {formatCurrency(calc.subItemsSum, budget.currency)}
                    </span>
                    <span className="text-xs text-foreground/55 leading-snug">
                      / {formatCurrency(budget.amount, budget.currency)}
                    </span>
                  </>
                )
              ) : calc.subItemsSum <= 0.005 || calc.remainingAmount <= 0.005 ? (
                <span className="text-[15px] font-semibold leading-snug text-foreground">
                  {formatCurrency(budget.amount, budget.currency)}
                </span>
              ) : isExpanded ? (
                <>
                  <span className="text-[15px] font-semibold leading-snug text-foreground">
                    {formatCurrency(budget.amount, budget.currency)}
                  </span>
                  <span className="text-xs text-foreground/60 leading-snug">
                    · {formatCurrency(calc.remainingAmount, budget.currency)} left
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xs text-foreground/60 leading-snug">
                    {formatCurrency(calc.subItemsSum, budget.currency)} /
                  </span>
                  <span className="text-[15px] font-semibold leading-snug text-foreground">
                    {formatCurrency(budget.amount, budget.currency)}
                  </span>
                </>
              )}
            </span>
          </div>

          {!isBuffer && calc.isOverBudget && (
            canToggleBufferAbsorption ? (
              <button
                type="button"
                onMouseEnter={() => handleBufferToggleHover(budget)}
                onMouseLeave={clearPreview}
                onFocus={() => handleBufferToggleHover(budget)}
                onBlur={clearPreview}
                onClick={(e) => {
                  e.stopPropagation();
                  handleBufferToggleClick(budget);
                }}
                title={
                  budget.excludeFromEmergency
                    ? 'Cover this overbudget with the emergency buffer'
                    : 'Remove this overbudget from the emergency buffer'
                }
                className={cn(
                  'group/buf inline-grid place-items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer shrink-0',
                  budget.excludeFromEmergency
                    ? 'border-dashed border-rose-300 bg-rose-50/70 text-rose-800 hover:border-transparent hover:bg-rose-100/90'
                    : isFullyCoveredByBuffer
                      ? 'border-transparent bg-amber-100/90 text-amber-800 hover:bg-amber-200/85'
                      : 'border-transparent bg-rose-100/90 text-rose-800 hover:bg-rose-200/85',
                )}
              >
                <span className="col-start-1 row-start-1 inline-flex items-center justify-center gap-1 group-hover/buf:invisible group-focus-visible/buf:invisible">
                  {budget.excludeFromEmergency ? (
                    <ShieldOff className="h-3 w-3 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-3 w-3 shrink-0" />
                  )}
                  <span>{bufferStatusLabel}</span>
                </span>
                <span className="col-start-1 row-start-1 inline-flex items-center justify-center gap-1 invisible group-hover/buf:visible group-focus-visible/buf:visible">
                  {budget.excludeFromEmergency ? (
                    <>
                      <ShieldAlert className="h-3 w-3 shrink-0" />
                      <span>Cover with emergency buffer</span>
                    </>
                  ) : (
                    <>
                      <ShieldOff className="h-3 w-3 shrink-0" />
                      <span>Remove from emergency buffer</span>
                    </>
                  )}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center rounded-full bg-rose-100/90 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-rose-800 shrink-0">
                {formatCurrency(calc.overdraftAmount, budget.currency)} over
              </span>
            )
          )}
          {inForecast && calc.isClosed && (
            <button
              type="button"
              onMouseEnter={handleBudgetDoneHover}
              onMouseLeave={clearPreview}
              onFocus={handleBudgetDoneHover}
              onBlur={clearPreview}
              onClick={(e) => {
                e.stopPropagation();
                handleBudgetDoneClick();
              }}
              title={`Reopen ${formatCurrency(budget.amount, budget.currency)} budget`}
              className={cn(
                'group/reopen inline-grid place-items-center rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer shrink-0',
                reopenCtaHovered
                  ? 'bg-white text-foreground ring-2 ring-foreground/15'
                  : 'bg-white/45 text-foreground/55 group-hover/budget:bg-white/85 group-hover/budget:text-foreground/85 hover:bg-white hover:text-foreground focus-visible:bg-white focus-visible:text-foreground',
              )}
            >
              <span
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center justify-center gap-1',
                  reopenCtaHovered
                    ? 'invisible'
                    : 'group-hover/reopen:invisible group-focus-visible/reopen:invisible',
                )}
              >
                Closed
              </span>
              <span
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center justify-center gap-1',
                  reopenCtaHovered
                    ? 'visible'
                    : 'invisible group-hover/reopen:visible group-focus-visible/reopen:visible',
                )}
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                <span>Reopen · {formatCurrency(budget.amount, budget.currency)}</span>
              </span>
            </button>
          )}
          {!inForecast && calc.isClosed && (
            <span className="inline-flex items-center rounded-full bg-white/50 px-2.5 py-0.5 text-xs font-medium text-foreground/55 shrink-0">
              Closed
            </span>
          )}
          {inForecast && !calc.isClosed && calc.remainingAmount > 0 && (
            <button
              type="button"
              onMouseEnter={handleBudgetDoneHover}
              onMouseLeave={clearPreview}
              onFocus={handleBudgetDoneHover}
              onBlur={clearPreview}
              onClick={(e) => {
                e.stopPropagation();
                handleBudgetDoneClick();
              }}
              className="sm:opacity-0 sm:group-hover/budget:opacity-100 sm:focus-within:opacity-100 inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium text-foreground/80 hover:bg-white hover:text-foreground focus-visible:opacity-100 focus-visible:bg-white focus-visible:text-foreground transition-[opacity,background-color,color] duration-150 cursor-pointer shrink-0"
            >
              <Check className="h-3 w-3 shrink-0" />
              <span>Close budget</span>
            </button>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {(!inForecast || (!calc.isClosed && (calc.remainingAmount > 0 || calc.unpaidSubItemsSum > 0))) && (
            forecastMode === 'switch' ? (
              <div
                className="flex items-center px-1"
                onMouseEnter={handleBudgetForecastHover}
                onMouseLeave={clearPreview}
                onFocus={handleBudgetForecastHover}
                onBlur={clearPreview}
              >
                <Switch
                  size="sm"
                  checked={inForecast}
                  disabled={!projectInForecast}
                  onCheckedChange={handleBudgetForecastClick}
                  aria-label={inForecast ? `Remove ${budget.description} from forecast` : `Include ${budget.description} in forecast`}
                  title={inForecast ? 'Included in projection — switch off to test without it' : 'Excluded from projection — switch on to include'}
                />
              </div>
            ) : (
              <button
                type="button"
                onMouseEnter={handleBudgetForecastHover}
                onMouseLeave={clearPreview}
                onClick={handleBudgetForecastClick}
                className="sm:opacity-0 sm:group-hover/budget:opacity-100 sm:focus-within:opacity-100 inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-foreground/75 hover:bg-white hover:text-foreground transition-all cursor-pointer"
                title="Move budget to Ideas"
              >
                <Sparkles className="h-3 w-3" />
                <span>To Ideas</span>
              </button>
            )
          )}

          <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/budget:opacity-100 sm:focus-within:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onEditBudget(budget)}
              title="Edit budget"
              aria-label={`Edit ${budget.description}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onDeleteBudget(budget)}
              title="Delete budget"
              aria-label={`Delete ${budget.description}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </div>

      {/* Split-Across-the-Seam Body: only rendered when expanded */}
      {isExpanded && (
        <div>
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-black/[0.06]">
            {/* LEFT HALF — Paid (Current Cash) */}
            <div
              className={cn(
                'px-5 py-3.5 space-y-2.5',
                !hasAbsorbedStrip && 'lg:rounded-bl-3xl',
                inForecast ? (isBuffer ? 'bg-rose-50/45' : 'bg-sky-50/45') : 'bg-transparent',
              )}
            >
              <div className="flex items-center justify-between gap-2 min-h-7 tabular-nums">
                <div className="flex items-baseline gap-2">
                  <span className="text-[15px] font-normal text-foreground">
                    {formatCurrency(calc.paidSubItemsSum, budget.currency)}
                  </span>
                  <span className="text-xs text-foreground/65">paid</span>
                </div>
              </div>

              <div className="pt-0.5">
                {(!budget.ignored || paidChildren.length > 0) && (
                  <div className="space-y-1.5">
                    {!budget.ignored && (
                      <InlineQuickAdd
                        compact
                        accent={isBuffer ? 'rose' : 'sky'}
                        currency={quickAddCurrency}
                        onCurrencyChange={onQuickAddCurrencyChange}
                        placeholder={
                          isBuffer
                            ? 'Add paid emergency item…'
                            : `Add paid ${displayTitle.toLowerCase()}…`
                        }
                        onQuickAdd={(desc, amt, cur, type) => onQuickAddChild(budget, true, desc, amt, cur, type)}
                        onOpenFullDialog={(prefill) => onOpenAddChildDialog(budget, true, prefill)}
                      />
                    )}

                    {paidChildren.map((sub) => renderChildRow(sub, 'paid'))}
                  </div>
                )}

                {paidChildren.length > 0 && (
                  <div className="mt-2 flex justify-end tabular-nums">
                    <span className="text-xs text-foreground/60">
                      {paidChildren.length} {paidChildren.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT HALF — Planned (Future Cash) */}
            <div
              className={cn(
                'px-5 py-3.5 space-y-2.5',
                !hasAbsorbedStrip && 'rounded-b-3xl lg:rounded-bl-none lg:rounded-br-3xl',
                inForecast
                  ? !isBuffer && hasUncoveredOverdraft
                    ? 'bg-rose-50/45'
                    : calc.isClosed
                      ? 'bg-emerald-50/40'
                      : 'bg-card/85'
                  : 'bg-transparent',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-h-7 tabular-nums">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-[15px] font-normal text-foreground">
                    {formatCurrency(calc.unpaidSubItemsSum, budget.currency)}
                  </span>
                  <span className="text-xs text-foreground/65">planned</span>
                </div>
              </div>

              <div className="pt-0.5">
                <div className="space-y-1.5">
                  {!budget.ignored && !calc.isClosed && (
                    <InlineQuickAdd
                      compact
                      accent="stone"
                      currency={quickAddCurrency}
                      onCurrencyChange={onQuickAddCurrencyChange}
                      placeholder={
                        isBuffer
                          ? 'Plan emergency item…'
                          : `Plan ${displayTitle.toLowerCase()} item…`
                      }
                      onQuickAdd={(desc, amt, cur, type) => onQuickAddChild(budget, false, desc, amt, cur, type)}
                      onOpenFullDialog={(prefill) => onOpenAddChildDialog(budget, false, prefill)}
                    />
                  )}
                  {!budget.ignored && calc.isClosed && (
                    <button
                      type="button"
                      onMouseEnter={() => {
                        setReopenCtaHovered(true);
                        handleBudgetDoneHover();
                      }}
                      onMouseLeave={() => {
                        setReopenCtaHovered(false);
                        clearPreview();
                      }}
                      onFocus={() => {
                        setReopenCtaHovered(true);
                        handleBudgetDoneHover();
                      }}
                      onBlur={() => {
                        setReopenCtaHovered(false);
                        clearPreview();
                      }}
                      onClick={() => {
                        setReopenCtaHovered(false);
                        handleBudgetDoneClick();
                      }}
                      className="w-full h-9 flex items-center gap-2 rounded-2xl px-2.5 py-1.5 bg-white/60 hover:bg-white text-[13.5px] text-foreground/65 hover:text-foreground transition-colors duration-150 cursor-pointer text-left"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span>Re-open the budget to plan items!</span>
                    </button>
                  )}

                  {plannedChildren.map((sub) => renderChildRow(sub, 'planned'))}

                  {calc.nestedRecurringSummaries.map((summary) => (
                    <div
                      key={`nested-rt-${summary.rt.id}`}
                      onMouseEnter={() =>
                        setPreview(
                          previewPayRecurringToday({ summary, project, baseCurrency }),
                        )
                      }
                      onMouseLeave={clearPreview}
                    >
                      <ProjectRecurringRow
                        summary={summary}
                        isExpanded={expandedRecurring.has(summary.rt.id)}
                        onToggleExpand={() => onToggleExpandRecurring(summary.rt.id)}
                        nested
                        projectCategoriesEnabled={projectCategoriesEnabled}
                        existingCategories={existingCategories}
                        onUpdateCategory={onUpdateRecurringCategory}
                        onPayToday={(rt) => {
                          const delta = previewPayRecurringToday({ summary, project, baseCurrency });
                          onPayRecurringToday(rt);
                          triggerPulse(delta);
                        }}
                        onToggleIgnored={(rt) => {
                          const delta = previewToggleRecurringForecast({
                            summary,
                            project,
                            transactions,
                            baseCurrency,
                            horizonDateStr,
                          });
                          onToggleRecurringForecast(rt);
                          triggerPulse(delta);
                        }}
                        onEdit={onEditRecurring}
                        onRemove={onRemoveRecurring}
                        onTogglePaidItemIgnored={(id) => {
                          const found = allProjectItems.find(i => i.id === id);
                          if (found) onToggleChildForecast(found);
                        }}
                        onEditPaidItem={onEditItem}
                        onDeletePaidItem={onDeleteItem}
                      />
                    </div>
                  ))}
                </div>

                {plannedItemsCount > 0 && (
                  <div className="mt-2 flex justify-end tabular-nums">
                    <span className="text-xs text-foreground/60">
                      {plannedItemsCount} {plannedItemsCount === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width Covering Overbudgets strip for Safety Buffer */}
          {hasAbsorbedStrip && (
            <div className="px-5 py-3.5 border-t border-rose-200/75 bg-rose-50/60 rounded-b-3xl space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-rose-950/85">
                  Covering overbudgets
                </span>
                <span className="text-[11px] text-rose-900/65">
                  Counted in each budget above
                </span>
              </div>
              <div className="space-y-1.5">
                {calc.absorbedOverdrafts.map((ov) => {
                  const sourceEst = allProjectItems.find((i) => i.id === ov.estimateId);
                  const isExhausted = ov.coverageStatus === 'exhausted';
                  const isPartial = ov.coverageStatus === 'partial';
                  return (
                    <div
                      key={`${budget.id}-over-${ov.estimateId}`}
                      onClick={() => onJumpToBudget(ov.estimateId)}
                      className={cn(
                        'group/sub flex items-center gap-2.5 rounded-xl px-2.5 py-2 cursor-pointer transition-colors',
                        isExhausted
                          ? 'bg-black/[0.04] hover:bg-black/[0.07]'
                          : 'bg-white/70 hover:bg-white',
                      )}
                    >
                      <ArrowUpRight
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          isExhausted ? 'text-muted-foreground' : 'text-rose-800',
                        )}
                      />
                      <div className="min-w-0 flex-1 flex flex-col justify-center">
                        <span className="text-[13.5px] font-medium text-foreground truncate block">
                          {ov.description}
                        </span>
                        <span
                          className={cn(
                            'text-[11px] block',
                            isExhausted ? 'text-muted-foreground' : 'text-rose-900/75',
                          )}
                        >
                          {isExhausted
                            ? `Emergency buffer empty · ${formatCurrency(ov.overdraftInEmergencyCur, budget.currency)} not covered`
                            : isPartial
                              ? `Covers ${formatCurrency(ov.coveredInEmergencyCur, budget.currency)} of ${formatCurrency(ov.overdraftInEmergencyCur, budget.currency)} overbudget`
                              : 'Covers full overbudget'}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'text-[13.5px] font-medium tabular-nums shrink-0',
                          isExhausted ? 'text-muted-foreground' : 'text-rose-900',
                        )}
                      >
                        {formatCurrency(ov.coveredInEmergencyCur, budget.currency)}
                      </span>
                      {sourceEst && (
                        <div
                          className="shrink-0 sm:opacity-0 sm:group-hover/sub:opacity-100 sm:focus-within:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onMouseEnter={() => handleBufferToggleHover(sourceEst)}
                            onMouseLeave={clearPreview}
                            onFocus={() => handleBufferToggleHover(sourceEst)}
                            onBlur={clearPreview}
                            onClick={() => handleBufferToggleClick(sourceEst)}
                            title={`Stop covering ${ov.description} from emergency buffer`}
                            aria-label={`Stop covering ${ov.description} from emergency buffer`}
                          >
                            <ShieldOff className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
