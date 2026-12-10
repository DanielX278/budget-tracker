import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, EyeOff, Pencil, Repeat, CalendarCheck2, Trash2 } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { getCategoryMeta } from '@/lib/categories';
import { getNextRecurringOccurrence } from '@/lib/recurring-matcher';
import type { RecurrenceFrequency, RecurringTransaction } from '@/lib/types';
import { cn, formatDisplayDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CategoryCell } from '@/components/transactions/CategoryCell';

export type RecurringPreviewCadence = 'monthly' | 'fortnightly' | 'weekly';

const CADENCE_OPTIONS: { id: RecurringPreviewCadence; label: string; shortUnit: string }[] = [
  { id: 'monthly', label: 'Monthly', shortUnit: '/mo' },
  { id: 'fortnightly', label: 'Fortnightly', shortUnit: '/2w' },
  { id: 'weekly', label: 'Weekly', shortUnit: '/wk' },
];

const FREQUENCY_SHORT_LABELS: Record<RecurrenceFrequency, string> = {
  daily: 'day',
  weekly: 'wk',
  fortnightly: '2w',
  monthly: 'mo',
  yearly: 'yr',
};

/**
 * Normalizes a recurring amount from its native frequency to the selected preview cadence.
 * Exact ratios are preserved for common pairs (identity, weekly <-> fortnightly,
 * daily -> weekly/fortnightly, yearly -> monthly); cross-month conversions use
 * standard annualization (12 mo / 26 fortnights / 52 weeks / 365 days).
 */
function convertRecurringAmountToCadence(
  amount: number,
  frequency: RecurrenceFrequency,
  cadence: RecurringPreviewCadence,
): number {
  if (frequency === cadence) return amount;

  if (frequency === 'daily') {
    if (cadence === 'weekly') return amount * 7;
    if (cadence === 'fortnightly') return amount * 14;
    return (amount * 365) / 12;
  }

  if (frequency === 'weekly') {
    if (cadence === 'fortnightly') return amount * 2;
    return (amount * 52) / 12;
  }

  if (frequency === 'fortnightly') {
    if (cadence === 'weekly') return amount / 2;
    return (amount * 26) / 12;
  }

  if (frequency === 'monthly') {
    if (cadence === 'fortnightly') return (amount * 12) / 26;
    return (amount * 12) / 52;
  }

  // yearly
  if (cadence === 'monthly') return amount / 12;
  if (cadence === 'fortnightly') return amount / 26;
  return amount / 52;
}

interface NormalizedExpenseItem {
  rt: RecurringTransaction;
  normalizedBaseAmount: number;
  nextPaymentDate: Date | null;
}

function formatYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface CategoryExpenseGroup {
  key: string;
  label: string;
  isUncategorised: boolean;
  color: string;
  icon: string;
  items: NormalizedExpenseItem[];
  totalBaseAmount: number;
  sharePercent: number;
  scheduleSummary: string;
}

interface RecurringCategoryViewProps {
  recurringTransactions: RecurringTransaction[];
  existingCategories: string[];
  cadence: RecurringPreviewCadence;
  onCadenceChange: (cadence: RecurringPreviewCadence) => void;
  onUpdateCategory: (rt: RecurringTransaction, category: string | undefined) => void;
  onLinkToProject: (rt: RecurringTransaction, projectId: string, categoryName: string, estimateBudgetId?: string) => void;
  onPayToday: (rt: RecurringTransaction) => void;
  onToggleIgnored: (id: string) => void;
  onEdit: (rt: RecurringTransaction) => void;
  onDelete: (rt: RecurringTransaction) => void;
}

export function RecurringCategoryView({
  recurringTransactions,
  existingCategories,
  cadence,
  onCadenceChange,
  onUpdateCategory,
  onLinkToProject,
  onPayToday,
  onToggleIgnored,
  onEdit,
  onDelete,
}: RecurringCategoryViewProps) {
  const { categories, projects, transactions, baseCurrency, ratesVersion } = useData();
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(() => new Set());

  const cadenceMeta = CADENCE_OPTIONS.find((c) => c.id === cadence) ?? CADENCE_OPTIONS[0];

  const { groups, grandTotal, totalItemsCount } = useMemo(() => {
    void ratesVersion;

    const expenses = recurringTransactions.filter(
      (rt) => !rt.isEstimate && rt.type === 'expense' && !rt.ignored,
    );

    const byCategory = new Map<string, { label: string; isUncategorised: boolean; items: NormalizedExpenseItem[]; total: number }>();

    let grandTotalAcc = 0;

    for (const rt of expenses) {
      const trimmed = rt.category?.trim();
      const isUncategorised = !trimmed;
      const label = trimmed || 'Uncategorized';
      const key = label.toLowerCase();

      const amountInBase = convertCurrency(rt.amount, rt.currency, baseCurrency);
      const normalizedBaseAmount = convertRecurringAmountToCadence(amountInBase, rt.frequency, cadence);
      const nextPaymentDate = getNextRecurringOccurrence(rt, transactions);

      grandTotalAcc += normalizedBaseAmount;

      const existing = byCategory.get(key);
      if (existing) {
        existing.items.push({ rt, normalizedBaseAmount, nextPaymentDate });
        existing.total += normalizedBaseAmount;
      } else {
        byCategory.set(key, {
          label,
          isUncategorised,
          items: [{ rt, normalizedBaseAmount, nextPaymentDate }],
          total: normalizedBaseAmount,
        });
      }
    }

    const builtGroups: CategoryExpenseGroup[] = Array.from(byCategory.entries())
      .map(([key, bucket]) => {
        bucket.items.sort((a, b) => b.normalizedBaseAmount - a.normalizedBaseAmount);
        const meta = getCategoryMeta(bucket.label, categories, projects);

        const freqCounts = new Map<RecurrenceFrequency, number>();
        for (const item of bucket.items) {
          freqCounts.set(item.rt.frequency, (freqCounts.get(item.rt.frequency) ?? 0) + 1);
        }
        const scheduleSummary = Array.from(freqCounts.entries())
          .map(([freq, count]) => `${count} ${freq}`)
          .join(' · ');

        return {
          key,
          label: bucket.label,
          isUncategorised: bucket.isUncategorised,
          color: meta.color,
          icon: meta.icon,
          items: bucket.items,
          totalBaseAmount: bucket.total,
          sharePercent: grandTotalAcc > 0 ? (bucket.total / grandTotalAcc) * 100 : 0,
          scheduleSummary,
        };
      })
      .sort((a, b) => b.totalBaseAmount - a.totalBaseAmount);

    return {
      groups: builtGroups,
      grandTotal: grandTotalAcc,
      totalItemsCount: expenses.length,
    };
  }, [recurringTransactions, transactions, baseCurrency, cadence, categories, projects, ratesVersion]);

  const toggleCategory = (key: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allExpanded = groups.length > 0 && groups.every((g) => expandedCategories.has(g.key));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedCategories(new Set());
    } else {
      setExpandedCategories(new Set(groups.map((g) => g.key)));
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Cadence selector + Summary + Expand/Collapse */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            ariaLabel="Preview cadence"
            value={cadence}
            onValueChange={onCadenceChange}
            options={CADENCE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
          />

          <div className="text-xs text-muted-foreground">
            {groups.length} {groups.length === 1 ? 'category' : 'categories'} · {totalItemsCount} recurring {totalItemsCount === 1 ? 'expense' : 'expenses'}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {totalItemsCount > 0 && (
            <div className="flex items-baseline gap-1.5 text-sm tabular-nums">
              <span className="text-xs text-muted-foreground">Total:</span>
              <span className="font-semibold text-red-600 dark:text-red-400">
                -{formatCurrency(grandTotal, baseCurrency)}
              </span>
              <span className="text-xs text-muted-foreground">{cadenceMeta.shortUnit}</span>
            </div>
          )}

          {groups.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleExpandAll}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="h-3.5 w-3.5 mr-1" />
                  Collapse all
                </>
              ) : (
                <>
                  <ChevronsUpDown className="h-3.5 w-3.5 mr-1" />
                  Expand all
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Grouped Table */}
      <Table className="table-fixed min-w-[820px]">
        <colgroup>
          <col className="w-10" />
          <col />
          <col className="w-[190px]" />
          <col className="w-[180px]" />
          <col className="w-[145px]" />
          <col className="w-[168px]" />
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10" />
            <TableHead>Category / Expense</TableHead>
            <TableHead>Share / Category</TableHead>
            <TableHead>Schedule</TableHead>
            <TableHead className="text-right">
              {cadenceMeta.label} ({baseCurrency})
            </TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => {
            const isExpanded = expandedCategories.has(group.key);
            return (
              <Fragment key={group.key}>
                <TableRow
                  className={cn(
                    'cursor-pointer transition-colors hover:bg-muted/40',
                    isExpanded && 'bg-muted/30 border-b-0',
                  )}
                  onClick={() => toggleCategory(group.key)}
                >
                  <TableCell
                    className="w-8 pr-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCategory(group.key);
                    }}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                      title={isExpanded ? 'Collapse category' : 'Expand category'}
                    >
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 transition-transform duration-200',
                          isExpanded && 'rotate-180',
                        )}
                      />
                    </Button>
                  </TableCell>

                  <TableCell>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                        style={{
                          backgroundColor: `${group.color}1a`,
                          borderColor: `${group.color}40`,
                          color: group.color,
                        }}
                      >
                        <CategoryIcon icon={group.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span
                        className={cn('font-semibold truncate', group.isUncategorised && 'text-muted-foreground italic')}
                        title={group.label}
                      >
                        {group.label}
                      </span>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal shrink-0">
                        {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                      </Badge>
                    </div>
                  </TableCell>

                  <TableCell>
                    <div className="flex items-center gap-2 w-full">
                      <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(4, Math.min(100, group.sharePercent))}%`,
                            backgroundColor: group.color,
                          }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums w-9 text-right shrink-0">
                        {group.sharePercent.toFixed(0)}%
                      </span>
                    </div>
                  </TableCell>

                  <TableCell className="text-xs text-muted-foreground capitalize truncate" title={group.scheduleSummary}>
                    {group.scheduleSummary}
                  </TableCell>

                  <TableCell className="text-right font-semibold text-red-600 tabular-nums whitespace-nowrap">
                    -{formatCurrency(group.totalBaseAmount, baseCurrency)}
                    <span className="text-xs font-normal text-muted-foreground ml-1">
                      {cadenceMeta.shortUnit}
                    </span>
                  </TableCell>

                  <TableCell className="text-right text-xs text-muted-foreground">
                    {isExpanded ? 'Hide' : 'Inspect'}
                  </TableCell>
                </TableRow>

                {isExpanded &&
                  group.items.map(({ rt, normalizedBaseAmount, nextPaymentDate }, idx) => {
                    const isLast = idx === group.items.length - 1;
                    const needsOriginalNote = rt.frequency !== cadence || rt.currency !== baseCurrency;
                    const nextPaymentStr = nextPaymentDate ? formatDisplayDate(formatYMD(nextPaymentDate)) : null;
                    return (
                      <TableRow
                        key={rt.id}
                        className={cn(
                          'bg-muted/15 hover:bg-muted/30 transition-colors',
                          !isLast && 'border-b border-border/50',
                        )}
                      >
                        <TableCell className="w-8 pr-0 relative">
                          <span
                            className="absolute left-3.5 top-0 bottom-0 w-0.5 rounded-full opacity-50"
                            style={{ backgroundColor: group.color }}
                          />
                        </TableCell>

                        <TableCell className="font-medium pl-2">
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Repeat className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate" title={rt.description}>{rt.description}</span>
                              {rt.variableAmount && (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal shrink-0">
                                  Variable
                                </Badge>
                              )}
                            </div>
                            {rt.matchAliases && rt.matchAliases.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pl-5">
                                <span className="text-[11px] text-muted-foreground">Matches:</span>
                                {rt.matchAliases.map((alias) => (
                                  <Badge key={alias} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                                    {alias}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </TableCell>

                        <TableCell onClick={(e) => e.stopPropagation()} className="overflow-hidden">
                          <CategoryCell
                            category={rt.category}
                            projectId={rt.projectId}
                            estimateBudgetId={rt.estimateBudgetId}
                            description={rt.description}
                            onSelect={(cat) => onUpdateCategory(rt, cat)}
                            onLinkToProject={(projId, catName, estId) => onLinkToProject(rt, projId, catName, estId)}
                            existingCategories={existingCategories}
                          />
                        </TableCell>

                        <TableCell
                          className="text-xs text-muted-foreground truncate"
                          title={
                            `${rt.frequency}${needsOriginalNote ? ` (${formatCurrency(rt.amount, rt.currency)}/${FREQUENCY_SHORT_LABELS[rt.frequency]})` : ''}${nextPaymentStr ? ` · Next payment: ${nextPaymentStr}` : ' · Ended'}`
                          }
                        >
                          <div className="flex flex-col">
                            <div className="truncate">
                              <span className="capitalize">{rt.frequency}</span>
                              {needsOriginalNote && (
                                <span className="ml-1.5 opacity-80 tabular-nums">
                                  ({formatCurrency(rt.amount, rt.currency)}/{FREQUENCY_SHORT_LABELS[rt.frequency]})
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] opacity-80 tabular-nums">
                              {nextPaymentStr ? `Next ${nextPaymentStr}` : 'Ended'}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-right font-medium text-red-600 dark:text-red-400 tabular-nums whitespace-nowrap">
                          -{formatCurrency(normalizedBaseAmount, baseCurrency)}
                          <span className="text-xs font-normal text-muted-foreground ml-1">
                            {cadenceMeta.shortUnit}
                          </span>
                        </TableCell>

                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={!nextPaymentDate}
                            onClick={() => onPayToday(rt)}
                            title={nextPaymentDate ? 'Pay today (record as paid now & reset next date)' : 'Recurring expense has ended'}
                            className="hover:text-emerald-600 dark:hover:text-emerald-400"
                          >
                            <CalendarCheck2 className="h-4 w-4 text-muted-foreground" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onToggleIgnored(rt.id)}
                            title="Hide from calculations"
                          >
                            <EyeOff className="h-4 w-4" />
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
                            onClick={() => onDelete(rt)}
                            title="Delete recurring expense"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </Fragment>
            );
          })}

          {groups.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                No active recurring expenses yet. Add a recurring expense or switch to List view to see hidden items and revenues.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
