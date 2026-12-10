import { Fragment } from 'react';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { TypeBadge } from '@/components/ui/TypeBadge';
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
  parentRailClass?: string;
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
  parentRailClass,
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

  const railClass = nested && parentRailClass
    ? parentRailClass
    : rt.ignored
      ? 'shadow-[inset_3px_0_0_var(--color-muted-foreground)]'
      : isCompleted
        ? 'shadow-[inset_3px_0_0_rgb(16_185_129)]'
        : 'shadow-[inset_3px_0_0_rgb(99_102_241)]';

  const parentRowClass = rt.ignored
    ? 'opacity-40 grayscale-[0.8] bg-muted/20'
    : isCompleted
      ? isExpanded
        ? 'bg-emerald-50/45 hover:bg-emerald-50/70 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/35'
        : 'bg-emerald-50/20 hover:bg-emerald-50/45 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/25'
      : isExpanded
        ? 'bg-indigo-50/40 hover:bg-indigo-50/65 dark:bg-indigo-950/25 dark:hover:bg-indigo-950/40'
        : 'bg-indigo-50/15 hover:bg-indigo-50/40 dark:bg-indigo-950/10 dark:hover:bg-indigo-950/25';

  const childRowClass = rt.ignored
    ? 'bg-muted/15 hover:bg-muted/25'
    : isCompleted
      ? 'bg-emerald-50/25 hover:bg-emerald-50/45 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/25'
      : 'bg-indigo-50/25 hover:bg-indigo-50/45 dark:bg-indigo-950/15 dark:hover:bg-indigo-950/30';

  const chevronClass = rt.ignored
    ? 'text-muted-foreground'
    : isCompleted
      ? isExpanded
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-muted-foreground hover:text-foreground'
      : isExpanded
        ? 'text-indigo-600 dark:text-indigo-400'
        : 'text-muted-foreground hover:text-foreground';

  const counterLabel =
    isBounded && plannedTotalCount != null
      ? `${paidCount}/${plannedTotalCount} paid`
      : `${paidCount} paid`;

  const amountColorClass = rt.ignored
    ? 'line-through text-muted-foreground'
    : rt.type === 'revenue'
      ? 'text-emerald-600 dark:text-emerald-400'
      : rt.type === 'investment'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  return (
    <Fragment>
      <TableRow
        className={cn(
          'cursor-pointer transition-colors duration-200',
          parentRowClass,
          isExpanded && 'border-b border-border/40',
        )}
        onClick={onToggleExpand}
      >
        <TableCell
          className={cn('w-11 pl-4 pr-1 text-center', railClass)}
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
        >
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-6 w-6 p-0 transition-colors', chevronClass)}
            title={isExpanded ? 'Collapse payments' : 'Expand payments'}
          >
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform duration-200',
                isExpanded && 'rotate-180',
              )}
            />
          </Button>
        </TableCell>

        <TableCell className={cn(nested && 'pl-5')}>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              {rt.ignored && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px] font-semibold tracking-wide px-1.5 py-0 h-4 inline-flex items-center gap-1',
                  isCompleted
                    ? 'bg-emerald-100/80 text-emerald-800 border-emerald-300/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/60'
                    : 'bg-indigo-100/80 text-indigo-700 border-indigo-300/80 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-700/60',
                )}
              >
                <Repeat className="h-2.5 w-2.5 shrink-0" />
                {FREQUENCY_LABELS[rt.frequency]}
              </Badge>
              <span className="font-semibold text-foreground">{rt.description}</span>
              <Badge
                variant="secondary"
                className={cn(
                  'text-[10px] font-medium px-1.5 py-0 h-4 tabular-nums',
                  isCompleted &&
                    'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300',
                )}
              >
                {counterLabel}
              </Badge>
              {rt.variableAmount && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-normal">
                  Variable
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 flex-wrap tabular-nums">
              <span>
                {formatCurrency(rt.amount, rt.currency)}
                {FREQUENCY_SHORT_UNITS[rt.frequency]}
              </span>
              <span>•</span>
              <span>{nextPaymentStr ? `Next ${nextPaymentStr}` : 'Ended'}</span>
              {effectiveEndDate && (
                <>
                  <span>•</span>
                  <span>
                    Until {formatDisplayDate(effectiveEndDate)}
                    {endDateSource === 'project' ? ' (project end)' : ''}
                  </span>
                </>
              )}
            </div>
          </div>
        </TableCell>

        {projectCategoriesEnabled && (
          <TableCell onClick={(e) => e.stopPropagation()}>
            <CategoryCell
              category={rt.category}
              onSelect={(cat) => onUpdateCategory(rt, cat)}
              existingCategories={existingCategories}
              allowProjectLink={false}
              disabled={rt.ignored}
            />
          </TableCell>
        )}

        <TableCell className="text-right tabular-nums">
          <div className="flex flex-col items-end gap-0.5">
            <div className="flex items-center justify-end gap-2">
              {isBounded ? (
                <div className="flex items-baseline gap-1.5">
                  <span className="font-semibold text-foreground text-sm">
                    {formatCurrency(paidAmountInRuleCur, rt.currency)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / {formatCurrency(plannedTotalInRuleCur, rt.currency)}
                  </span>
                </div>
              ) : (
                <span className={cn('font-semibold text-sm', amountColorClass)}>
                  {rt.type === 'revenue' ? '+' : '-'}
                  {formatCurrency(paidAmountInRuleCur, rt.currency)}
                </span>
              )}
              <TypeBadge type={rt.type} showIcon={false} className="text-[10px] px-1 h-4" />
            </div>

            <div className="text-[10px] flex items-center justify-end gap-1.5">
              {isBounded ? (
                remainingCount > 0 ? (
                  <span className="text-muted-foreground">
                    {formatCurrency(remainingAmountInRuleCur, rt.currency)} remaining ({remainingCount} left)
                  </span>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Completed
                  </span>
                )
              ) : (
                <span className="text-muted-foreground">
                  {formatCurrency(rt.amount, rt.currency)}
                  {FREQUENCY_SHORT_UNITS[rt.frequency]} · ongoing
                </span>
              )}
            </div>
          </div>
        </TableCell>

        <TableCell className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            disabled={isEnded || rt.ignored}
            onClick={() => onPayToday(rt)}
            title={
              isEnded
                ? 'Recurring expense has ended'
                : 'Pay today (record payment & advance next date)'
            }
            className="hover:text-emerald-600 dark:hover:text-emerald-400"
          >
            <CalendarCheck2 className="h-4 w-4 text-muted-foreground" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onToggleIgnored(rt)}
            title={rt.ignored ? 'Unhide from calculations' : 'Hide from calculations'}
          >
            {rt.ignored ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onEdit(rt)}
            title="Edit recurring expense"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onRemove(rt)}
            title="Unlink or delete recurring expense"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </TableCell>
      </TableRow>

      {isExpanded && (
        <>
          {paidItems.map((paidItem, idx) => {
            const isLast = idx === paidItems.length - 1;
            const dateStr = paidItem.paidDate || paidItem.date;
            return (
              <TableRow
                key={paidItem.id}
                className={cn(
                  'transition-colors duration-200',
                  childRowClass,
                  !isLast && 'border-b border-border/40',
                  paidItem.ignored && 'opacity-40 grayscale-[0.8]',
                )}
              >
                <TableCell className={cn('w-11 pl-4 pr-1 text-center', railClass)}>
                  <CheckCircle2
                    className={cn(
                      'h-3.5 w-3.5 mx-auto',
                      paidItem.ignored
                        ? 'text-muted-foreground'
                        : 'text-emerald-600 dark:text-emerald-400',
                    )}
                  />
                </TableCell>
                <TableCell className={cn(nested ? 'pl-9' : 'pl-5')}>
                  <div className="flex flex-col min-w-0">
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
                      <span className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                        Paid: {formatDisplayDate(dateStr)}
                      </span>
                    )}
                  </div>
                </TableCell>
                {projectCategoriesEnabled && (
                  <TableCell>
                    <span className="text-xs text-muted-foreground/60">—</span>
                  </TableCell>
                )}
                <TableCell className="text-right tabular-nums">
                  <div className="flex items-center justify-end gap-2">
                    <span
                      className={getExpenseAmountClasses({
                        paid: paidItem.paid,
                        ignored: paidItem.ignored,
                        colorClass: paidItem.ignored
                          ? 'line-through text-muted-foreground'
                          : paidItem.type === 'revenue'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : paidItem.type === 'investment'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400',
                      })}
                    >
                      {paidItem.type === 'revenue' ? '+' : '-'}
                      {formatCurrency(paidItem.amount, paidItem.currency)}
                    </span>
                    <TypeBadge
                      type={paidItem.type}
                      showIcon={false}
                      className="text-[10px] px-1 h-4"
                    />
                  </div>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onTogglePaidItemIgnored(paidItem.id)}
                    title={paidItem.ignored ? 'Unhide' : 'Hide from calculations'}
                  >
                    {paidItem.ignored ? (
                      <Eye className="h-4 w-4" />
                    ) : (
                      <EyeOff className="h-4 w-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onEditPaidItem(paidItem)}
                    title="Edit payment"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeletePaidItem(paidItem)}
                    title="Delete payment"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}

          {/* Footer row */}
          <TableRow className={cn('transition-colors border-b border-border', childRowClass)}>
            <TableCell className={cn('w-11 py-1.5 pl-4 pr-1', railClass)} />
            <TableCell
              colSpan={projectCategoriesEnabled ? 4 : 3}
              className={cn('py-1.5', nested ? 'pl-9' : 'pl-5')}
            >
              <div className="flex items-center justify-between gap-3">
                {!isEnded && !rt.ignored ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 -ml-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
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
                    No payments recorded yet — click &ldquo;Pay today&rdquo; or payments will group here automatically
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
