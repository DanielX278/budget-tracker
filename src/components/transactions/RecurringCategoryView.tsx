import { useMemo, useState } from 'react';
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, EyeOff, Pencil, Repeat, CalendarCheck2, Trash2 } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { getCategoryMeta } from '@/lib/categories';
import { getNextRecurringOccurrence } from '@/lib/recurring-matcher';
import type { RecurrenceFrequency, RecurringTransaction } from '@/lib/types';
import { cn, formatDisplayDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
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
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/50">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            ariaLabel="Preview cadence"
            value={cadence}
            onValueChange={onCadenceChange}
            options={CADENCE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
          />
          <span className="text-xs text-muted-foreground tabular-nums">
            {groups.length} {groups.length === 1 ? 'category' : 'categories'} · {totalItemsCount} {totalItemsCount === 1 ? 'expense' : 'expenses'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {totalItemsCount > 0 && (
            <div className="flex items-baseline gap-1 text-sm tabular-nums">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="font-semibold text-rose-700">
                −{formatCurrency(grandTotal, baseCurrency)}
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
              className="h-8 text-xs text-muted-foreground hover:text-foreground"
            >
              {allExpanded ? (
                <>
                  <ChevronsDownUp className="h-3.5 w-3.5" />
                  Collapse all
                </>
              ) : (
                <>
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  Expand all
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Borderless Grouped Category Rows */}
      {groups.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground py-8">
          No active recurring expenses yet. Add a recurring expense or switch to List view to see hidden items and revenues.
        </p>
      ) : (
        <div className="divide-y divide-border/50">
          {groups.map((group) => {
            const isExpanded = expandedCategories.has(group.key);
            return (
              <div key={group.key} className="py-1.5">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleCategory(group.key)}
                  className="w-full rounded-2xl px-3 py-3 -mx-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-left hover:bg-white/85 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 text-muted-foreground transition-transform duration-150 shrink-0',
                        isExpanded && 'rotate-180 text-foreground',
                      )}
                    />
                    <span
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: `${group.color}1a`,
                        color: group.color,
                      }}
                    >
                      <CategoryIcon icon={group.icon} className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            'text-[15px] font-semibold truncate text-foreground',
                            group.isUncategorised && 'text-muted-foreground italic',
                          )}
                          title={group.label}
                        >
                          {group.label}
                        </span>
                        <span className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums shrink-0">
                          {group.items.length}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground capitalize truncate">
                        {group.scheduleSummary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 ml-auto">
                    <div className="hidden md:flex items-center gap-2 w-32">
                      <div className="h-1.5 flex-1 rounded-full bg-foreground/[0.07] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-200"
                          style={{
                            width: `${Math.max(4, Math.min(100, group.sharePercent))}%`,
                            backgroundColor: group.color,
                          }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums w-8 text-right shrink-0">
                        {group.sharePercent.toFixed(0)}%
                      </span>
                    </div>

                    <div className="text-right tabular-nums whitespace-nowrap">
                      <span className="text-[15px] font-semibold text-rose-700">
                        −{formatCurrency(group.totalBaseAmount, baseCurrency)}
                      </span>
                      <span className="text-xs text-muted-foreground ml-1">{cadenceMeta.shortUnit}</span>
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="pl-7 sm:pl-10 pr-1 pt-1 pb-2 space-y-1">
                    {group.items.map(({ rt, normalizedBaseAmount, nextPaymentDate }) => {
                      const needsOriginalNote = rt.frequency !== cadence || rt.currency !== baseCurrency;
                      const nextPaymentStr = nextPaymentDate ? formatDisplayDate(formatYMD(nextPaymentDate)) : null;

                      return (
                        <div
                          key={rt.id}
                          className="group rounded-2xl bg-white/75 hover:bg-white px-3.5 py-2.5 transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <Repeat className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="text-[14.5px] font-medium text-foreground truncate" title={rt.description}>
                                {rt.description}
                              </span>
                              {rt.variableAmount && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground shrink-0">
                                  Variable
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground pl-5.5 tabular-nums">
                              <span className="capitalize">{rt.frequency}</span>
                              {needsOriginalNote && (
                                <span>
                                  ({formatCurrency(rt.amount, rt.currency)}/{FREQUENCY_SHORT_LABELS[rt.frequency]})
                                </span>
                              )}
                              <span>· {nextPaymentStr ? `Next ${nextPaymentStr}` : 'Ended'}</span>
                            </div>
                            {rt.matchAliases && rt.matchAliases.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pl-5.5 pt-0.5">
                                <span className="text-[11px] text-muted-foreground">Matches:</span>
                                {rt.matchAliases.map((alias) => (
                                  <span key={alias} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground/80">
                                    {alias}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                            <div onClick={(e) => e.stopPropagation()}>
                              <CategoryCell
                                category={rt.category}
                                projectId={rt.projectId}
                                estimateBudgetId={rt.estimateBudgetId}
                                description={rt.description}
                                onSelect={(cat) => onUpdateCategory(rt, cat)}
                                onLinkToProject={(projId, catName, estId) => onLinkToProject(rt, projId, catName, estId)}
                                existingCategories={existingCategories}
                              />
                            </div>

                            <span className="text-[14.5px] font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                              −{formatCurrency(normalizedBaseAmount, baseCurrency)}
                              <span className="text-xs font-normal text-muted-foreground ml-1">
                                {cadenceMeta.shortUnit}
                              </span>
                            </span>

                            <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                disabled={!nextPaymentDate}
                                onClick={() => onPayToday(rt)}
                                title={nextPaymentDate ? 'Pay today' : 'Recurring expense has ended'}
                                className="h-8 w-8 text-muted-foreground hover:text-emerald-700 hover:bg-emerald-50"
                              >
                                <CalendarCheck2 className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => onToggleIgnored(rt.id)}
                                title="Hide from calculations"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              >
                                <EyeOff className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => onEdit(rt)}
                                title="Edit recurring expense"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => onDelete(rt)}
                                title="Delete recurring expense"
                                className="h-8 w-8 text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
