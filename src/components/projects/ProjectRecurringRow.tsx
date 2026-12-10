import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Repeat,
  Trash2,
} from 'lucide-react';
import type { ProjectItem, RecurringTransaction } from '@/lib/types';
import {
  FREQUENCY_LABELS,
  FREQUENCY_SHORT_UNITS,
  type ProjectRecurringSummary,
} from '@/lib/project-recurring';
import { formatCurrency } from '@/lib/currency-service';
import { getExpenseAmountClasses } from '@/lib/expense-status';
import { cn, formatDisplayDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { CategoryCell } from '@/components/transactions/CategoryCell';

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface ProjectRecurringRowProps {
  summary: ProjectRecurringSummary;
  isExpanded: boolean;
  onToggleExpand: () => void;
  nested?: boolean;
  projectCategoriesEnabled: boolean;
  existingCategories: string[];
  onUpdateCategory: (rt: RecurringTransaction, category: string | undefined) => void;
  onPayToday: (rt: RecurringTransaction) => void;
  onToggleIgnored: (rt: RecurringTransaction) => void;
  onEdit: (rt: RecurringTransaction) => void;
  onRemove: (rt: RecurringTransaction) => void;
  onTogglePaidItemIgnored: (itemId: string) => void;
  onEditPaidItem: (item: ProjectItem) => void;
  onDeletePaidItem: (item: ProjectItem) => void;
}

export function ProjectRecurringRow({
  summary,
  isExpanded,
  onToggleExpand,
  nested = false,
  projectCategoriesEnabled,
  existingCategories,
  onUpdateCategory,
  onPayToday,
  onToggleIgnored,
  onEdit,
  onRemove,
  onTogglePaidItemIgnored,
  onEditPaidItem,
  onDeletePaidItem,
}: ProjectRecurringRowProps) {
  const {
    rt,
    paidItems,
    paidCount,
    isBounded,
    effectiveEndDate,
    endDateSource,
    remainingCount,
    remainingAmountInRuleCur,
    plannedTotalCount,
    plannedTotalInRuleCur,
    paidAmountInRuleCur,
    nextPaymentDate,
  } = summary;

  const isCompleted = isBounded && remainingCount === 0 && paidCount > 0;
  const isEnded = !nextPaymentDate;
  const nextPaymentStr = nextPaymentDate ? formatDisplayDate(formatYMD(nextPaymentDate)) : null;

  const containerBg = rt.ignored
    ? 'opacity-45 grayscale-[0.7] bg-black/[0.02]'
    : isCompleted
      ? isExpanded
        ? 'bg-emerald-50/75'
        : 'bg-emerald-50/45 hover:bg-emerald-50/75'
      : isExpanded
        ? 'bg-violet-50/70'
        : 'bg-violet-50/40 hover:bg-violet-50/70';

  const chevronClass = rt.ignored
    ? 'text-muted-foreground'
    : isCompleted
      ? isExpanded
        ? 'text-emerald-700'
        : 'text-muted-foreground hover:text-foreground'
      : isExpanded
        ? 'text-violet-700'
        : 'text-muted-foreground hover:text-foreground';

  const counterLabel =
    isBounded && plannedTotalCount != null
      ? `${paidCount}/${plannedTotalCount} paid`
      : `${paidCount} paid`;

  const amountColorClass = rt.ignored
    ? 'line-through text-muted-foreground'
    : rt.type === 'revenue'
      ? 'text-emerald-700'
      : rt.type === 'investment'
        ? 'text-amber-700'
        : 'text-rose-700';

  return (
    <div className={cn('rounded-2xl transition-colors duration-200 overflow-hidden', containerBg, nested && 'mx-2 my-1')}>
      {/* Parent recurring row */}
      <div
        className={cn(
          'group/row flex flex-wrap sm:flex-nowrap items-center gap-3 px-3.5 py-3 cursor-pointer',
          nested && 'pl-5',
        )}
        onClick={onToggleExpand}
      >
        <div
          className="shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
        >
          <Button
            variant="ghost"
            size="icon-xs"
            className={cn('rounded-full transition-colors', chevronClass)}
            title={isExpanded ? 'Collapse payments' : 'Expand payments'}
          >
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform duration-200',
                isExpanded && 'rotate-180',
              )}
            />
          </Button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {rt.ignored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                isCompleted
                  ? 'bg-emerald-100/90 text-emerald-800'
                  : 'bg-violet-100/90 text-violet-800',
              )}
            >
              <Repeat className="h-2.5 w-2.5 shrink-0" />
              {FREQUENCY_LABELS[rt.frequency]}
            </span>
            <span className="font-semibold text-sm text-foreground truncate">{rt.description}</span>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
                isCompleted
                  ? 'bg-emerald-100/90 text-emerald-800'
                  : 'bg-white/75 text-foreground/75',
              )}
            >
              {counterLabel}
            </span>
            {rt.variableAmount && (
              <span className="inline-flex items-center rounded-full bg-white/75 px-2 py-0.5 text-[11px] font-medium text-foreground/70">
                Variable
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-foreground/65 mt-0.5 flex-wrap tabular-nums">
            <span>
              {formatCurrency(rt.amount, rt.currency)}
              {FREQUENCY_SHORT_UNITS[rt.frequency]}
            </span>
            <span>·</span>
            <span>{nextPaymentStr ? `Next ${nextPaymentStr}` : 'Ended'}</span>
            {effectiveEndDate && (
              <>
                <span>·</span>
                <span>
                  Until {formatDisplayDate(effectiveEndDate)}
                  {endDateSource === 'project' ? ' (project end)' : ''}
                </span>
              </>
            )}
          </div>
        </div>

        {projectCategoriesEnabled && (
          <div
            className={cn(
              'shrink-0',
              !rt.category && 'sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity',
            )}
            onClick={(e) => e.stopPropagation()}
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

        <div className="shrink-0 text-right tabular-nums ml-auto">
          <div className="flex items-baseline justify-end gap-1.5">
            {isBounded ? (
              <>
                <span className="font-semibold text-foreground text-sm">
                  {formatCurrency(paidAmountInRuleCur, rt.currency)}
                </span>
                <span className="text-xs text-foreground/60">
                  / {formatCurrency(plannedTotalInRuleCur, rt.currency)}
                </span>
              </>
            ) : (
              <span className={cn('font-semibold text-sm', amountColorClass)}>
                {rt.type === 'revenue' ? '+' : '-'}
                {formatCurrency(paidAmountInRuleCur, rt.currency)}
              </span>
            )}
          </div>

          <div className="text-[11px] flex items-center justify-end gap-1.5 mt-0.5">
            {isBounded ? (
              remainingCount > 0 ? (
                <span className="text-foreground/65">
                  {formatCurrency(remainingAmountInRuleCur, rt.currency)} left ({remainingCount})
                </span>
              ) : (
                <span className="text-emerald-800 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Completed
                </span>
              )
            ) : (
              <span className="text-foreground/65">
                {formatCurrency(rt.amount, rt.currency)}
                {FREQUENCY_SHORT_UNITS[rt.frequency]} · ongoing
              </span>
            )}
          </div>
        </div>

        <div
          className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={isEnded || rt.ignored}
            onClick={() => onPayToday(rt)}
            title={
              isEnded
                ? 'Recurring expense has ended'
                : 'Pay today (record payment & advance next date)'
            }
            className="text-muted-foreground hover:text-emerald-700"
          >
            <CalendarCheck2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onToggleIgnored(rt)}
            title={rt.ignored ? 'Unhide from calculations' : 'Hide from calculations'}
          >
            {rt.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onEdit(rt)}
            title="Edit recurring expense"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => onRemove(rt)}
            title="Unlink or delete recurring expense"
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      </div>

      {/* Expanded paid instances */}
      {isExpanded && (
        <div className="border-t border-black/[0.05] bg-white/55 px-3 py-1.5 space-y-0.5">
          {paidItems.map((paidItem) => {
            const dateStr = paidItem.paidDate || paidItem.date;
            return (
              <div
                key={paidItem.id}
                className={cn(
                  'group/sub flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/80 transition-colors',
                  nested ? 'pl-8' : 'pl-6',
                  paidItem.ignored && 'opacity-45 grayscale-[0.7]',
                )}
              >
                <CheckCircle2
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    paidItem.ignored ? 'text-muted-foreground' : 'text-emerald-700',
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {paidItem.ignored && (
                      <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />
                    )}
                    <ExpenseDescription
                      description={paidItem.description}
                      originalDescription={paidItem.originalDescription}
                      paid={paidItem.paid}
                      ignored={paidItem.ignored}
                      className="font-medium text-sm"
                    />
                  </div>
                  {dateStr && (
                    <span className="text-[11px] text-muted-foreground mt-0.5 block tabular-nums">
                      Paid {formatDisplayDate(dateStr)}
                    </span>
                  )}
                </div>

                <span
                  className={cn(
                    'shrink-0 tabular-nums text-sm',
                    getExpenseAmountClasses({
                      paid: paidItem.paid,
                      ignored: paidItem.ignored,
                      colorClass: paidItem.ignored
                        ? 'line-through text-muted-foreground'
                        : paidItem.type === 'revenue'
                          ? 'text-emerald-700'
                          : paidItem.type === 'investment'
                            ? 'text-amber-700'
                            : 'text-rose-700',
                    }),
                  )}
                >
                  {paidItem.type === 'revenue' ? '+' : '-'}
                  {formatCurrency(paidItem.amount, paidItem.currency)}
                </span>

                <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover/sub:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onTogglePaidItemIgnored(paidItem.id)}
                    title={paidItem.ignored ? 'Unhide' : 'Hide from calculations'}
                  >
                    {paidItem.ignored ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onEditPaidItem(paidItem)}
                    title="Edit payment"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onDeletePaidItem(paidItem)}
                    title="Delete payment"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            );
          })}

          {/* Footer row */}
          <div className={cn('flex items-center justify-between gap-3 py-1.5', nested ? 'pl-8' : 'pl-6')}>
            {!isEnded && !rt.ignored ? (
              <Button
                variant="ghost"
                size="xs"
                className="text-xs text-muted-foreground hover:text-foreground gap-1.5 -ml-2"
                onClick={() => onPayToday(rt)}
              >
                <CalendarCheck2 className="h-3.5 w-3.5" />
                Pay today ({formatCurrency(rt.amount, rt.currency)})
              </Button>
            ) : (
              <div />
            )}
            {paidItems.length === 0 && (
              <span className="text-xs text-muted-foreground">
                No payments recorded yet — pay today or link from Transactions
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
