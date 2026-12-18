import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  Pencil,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { cn, formatDisplayDate } from '@/lib/utils';
import {
  FREQUENCY_LABELS,
  FREQUENCY_SHORT_UNITS,
  type ProjectRecurringSummary,
} from '@/lib/project-recurring';
import {
  previewPayRecurringToday,
  previewToggleRecurringForecast,
} from '@/lib/project-cash-preview';
import { useCashPreviewActions } from '@/contexts/CashPreviewContext';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
} from '@/lib/types';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface SplitRecurringBlockProps {
  summary: ProjectRecurringSummary;
  project: Project;
  baseCurrency: Currency;
  forecastMode: 'switch' | 'stages';
  isExpanded: boolean;
  onToggleExpand: () => void;
  projectCategoriesEnabled: boolean;
  existingCategories: string[];
  onUpdateCategory: (rt: RecurringTransaction, category: string | undefined) => void;
  onPayToday: (rt: RecurringTransaction) => void;
  onToggleForecast: (rt: RecurringTransaction) => void;
  onEdit: (rt: RecurringTransaction) => void;
  onRemove: (rt: RecurringTransaction) => void;
  onEditPaidItem: (item: ProjectItem) => void;
  onDeletePaidItem: (item: ProjectItem) => void;
}

export function SplitRecurringBlock({
  summary,
  project,
  baseCurrency,
  forecastMode,
  isExpanded,
  onToggleExpand,
  projectCategoriesEnabled,
  existingCategories,
  onUpdateCategory,
  onPayToday,
  onToggleForecast,
  onEdit,
  onRemove,
  onEditPaidItem,
  onDeletePaidItem,
}: SplitRecurringBlockProps) {
  const { setPreview, clearPreview, triggerPulse } = useCashPreviewActions();
  const {
    rt,
    paidItems,
    paidCount,
    isBounded,
    effectiveEndDate,
    remainingCount,
    remainingAmountInRuleCur,
    plannedTotalCount,
    paidAmountInRuleCur,
    nextPaymentDate,
  } = summary;

  const inForecast = !rt.ignored;
  const projectInForecast = !project.ignored;
  const isCompleted = isBounded && remainingCount === 0 && paidCount > 0;
  const isEnded = !nextPaymentDate;
  const nextPaymentStr = nextPaymentDate ? formatDisplayDate(formatYMD(nextPaymentDate)) : null;

  const handlePayTodayHover = () => {
    setPreview(previewPayRecurringToday({ summary, project, baseCurrency }));
  };

  const handlePayTodayClick = () => {
    const delta = previewPayRecurringToday({ summary, project, baseCurrency });
    onPayToday(rt);
    triggerPulse(delta);
  };

  const handleForecastHover = () => {
    setPreview(
      previewToggleRecurringForecast({
        summary,
        project,
        transactions: [],
        baseCurrency,
        horizonDateStr: project.endDate || '9999-12-31',
      }),
    );
  };

  const handleForecastClick = () => {
    const delta = previewToggleRecurringForecast({
      summary,
      project,
      transactions: [],
      baseCurrency,
      horizonDateStr: project.endDate || '9999-12-31',
    });
    onToggleForecast(rt);
    triggerPulse(delta);
  };

  return (
    <section
      className={cn(
        'rounded-3xl overflow-hidden transition-[background-color,opacity] duration-150',
        !inForecast
          ? 'bg-violet-50/35 opacity-55 hover:opacity-85'
          : isCompleted
            ? 'bg-emerald-50/65'
            : 'bg-violet-50/65',
      )}
    >
      {/* Top unified header */}
      <div
        onClick={onToggleExpand}
        className="group/hdr flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3.5 bg-white/55 hover:bg-white/80 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1 flex-wrap">
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
              isExpanded && 'rotate-180 text-foreground',
            )}
          />
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
              isCompleted
                ? 'bg-emerald-100/90 text-emerald-800'
                : 'bg-violet-100/90 text-violet-800',
            )}
          >
            <Repeat className="h-3 w-3 shrink-0" />
            {FREQUENCY_LABELS[rt.frequency]}
          </span>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-foreground truncate">
            {rt.description}
          </h3>
          <span className="text-xs font-medium text-foreground/65 tabular-nums">
            {formatCurrency(rt.amount, rt.currency)}
            {FREQUENCY_SHORT_UNITS[rt.frequency]}
          </span>
          {effectiveEndDate && (
            <span className="text-[11px] text-foreground/55 tabular-nums hidden md:inline">
              Until {formatDisplayDate(effectiveEndDate)}
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {projectCategoriesEnabled && (
            <div
              className={cn(
                !rt.category &&
                  'sm:opacity-0 sm:group-hover/hdr:opacity-100 sm:focus-within:opacity-100 transition-opacity',
              )}
            >
              <CategoryCell
                category={rt.category}
                onSelect={(cat) => onUpdateCategory(rt, cat)}
                existingCategories={existingCategories}
                allowProjectLink={false}
                disabled={rt.ignored}
              />
            </div>
          )}

          {(!inForecast || !isCompleted) && (
            forecastMode === 'switch' ? (
              <div
                className="flex items-center px-1"
                onMouseEnter={handleForecastHover}
                onMouseLeave={clearPreview}
                onFocus={handleForecastHover}
                onBlur={clearPreview}
              >
                <Switch
                  size="sm"
                  checked={inForecast}
                  disabled={!projectInForecast}
                  onCheckedChange={handleForecastClick}
                  aria-label={inForecast ? `Remove ${rt.description} from forecast` : `Include ${rt.description} in forecast`}
                />
              </div>
            ) : (
              <button
                type="button"
                onMouseEnter={handleForecastHover}
                onMouseLeave={clearPreview}
                onClick={handleForecastClick}
                className="sm:opacity-0 sm:group-hover/hdr:opacity-100 sm:focus-within:opacity-100 inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-foreground/75 hover:bg-white hover:text-foreground transition-all cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>To Ideas</span>
              </button>
            )
          )}

          <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover/hdr:opacity-100 sm:focus-within:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onEdit(rt)}
              title="Edit recurring"
              aria-label={`Edit ${rt.description}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemove(rt)}
              title="Unlink or delete"
              aria-label={`Remove ${rt.description}`}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </div>

      {/* Split Left (Paid) | Right (Planned) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-black/[0.06]">
        {/* LEFT — Paid occurrences */}
        <div className={cn('px-5 py-3.5 space-y-2', inForecast && 'bg-sky-50/40')}>
          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold text-foreground">
                {formatCurrency(paidAmountInRuleCur, rt.currency)}
              </span>
              <span className="text-xs text-foreground/65">paid</span>
            </div>
            <span className="text-xs text-foreground/60">
              {isBounded && plannedTotalCount != null
                ? `${paidCount} of ${plannedTotalCount}`
                : `${paidCount} ${paidCount === 1 ? 'payment' : 'payments'}`}
            </span>
          </div>

          {isExpanded && (
            <div className="space-y-1 pt-0.5">
              {paidItems.length === 0 ? (
                <p className="text-xs text-foreground/60 py-1">No payments logged yet.</p>
              ) : (
                paidItems.map((paidItem) => {
                  const dateStr = paidItem.paidDate || paidItem.date;
                  return (
                    <div
                      key={paidItem.id}
                      className="group/sub flex items-center gap-2.5 rounded-xl bg-white/75 hover:bg-white px-2.5 py-2 transition-colors"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <ExpenseDescription
                          description={paidItem.description}
                          originalDescription={paidItem.originalDescription}
                          paid={paidItem.paid}
                          ignored={paidItem.ignored}
                          className="text-[13.5px] font-medium"
                        />
                        {dateStr && (
                          <span className="text-[11px] text-muted-foreground block tabular-nums">
                            {formatDisplayDate(dateStr)}
                          </span>
                        )}
                      </div>
                      <span className="text-[13.5px] font-semibold text-foreground tabular-nums shrink-0">
                        {formatCurrency(paidItem.amount, paidItem.currency)}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/sub:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onEditPaidItem(paidItem)}
                          title="Edit"
                          aria-label={`Edit ${paidItem.description}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onDeletePaidItem(paidItem)}
                          title="Delete"
                          aria-label={`Delete ${paidItem.description}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* RIGHT — Upcoming / Left */}
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
          <div className="space-y-0.5">
            {isBounded ? (
              remainingCount > 0 ? (
                <div className="flex items-baseline gap-2">
                  <span className="text-[15px] font-semibold text-foreground">
                    {formatCurrency(remainingAmountInRuleCur, rt.currency)}
                  </span>
                  <span className="text-xs text-foreground/65">
                    left ({remainingCount})
                  </span>
                </div>
              ) : (
                <span className="text-[15px] font-semibold text-emerald-800 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  Completed
                </span>
              )
            ) : (
              <span className="text-[15px] font-semibold text-foreground">
                Ongoing
              </span>
            )}
            <p className="text-xs text-foreground/65">
              {nextPaymentStr ? `Next ${nextPaymentStr}` : 'Ended'}
            </p>
          </div>

          {!isEnded && inForecast && (
            <button
              type="button"
              onMouseEnter={handlePayTodayHover}
              onMouseLeave={clearPreview}
              onFocus={handlePayTodayHover}
              onBlur={clearPreview}
              onClick={handlePayTodayClick}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-white transition-colors duration-150 cursor-pointer"
            >
              <CalendarCheck2 className="h-3.5 w-3.5 text-sky-700" />
              <span>Pay today</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
