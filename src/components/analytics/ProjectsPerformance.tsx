import { useMemo, useState } from 'react';
import { FolderKanban, EyeOff, ChevronRight } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { CHART } from '@/lib/analytics/chartColors';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { getEstimateBudgetCalculations } from '@/lib/estimate-utils';
import { getCategoryMeta } from '@/lib/categories';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { cn } from '@/lib/utils';

type PerformanceViewMode = 'status' | 'project-categories' | 'all-categories';

const UNCATEGORISED = 'Uncategorized';

interface CategorySlice {
  category: string;
  paid: number;
  unpaid: number;
  total: number;
  color: string;
}

interface ProjectsPerformanceProps {
  onProjectClick?: (projectId: string, projectName: string) => void;
  onProjectCategoryClick?: (category: string) => void;
}

export function ProjectsPerformance({ onProjectClick, onProjectCategoryClick }: ProjectsPerformanceProps) {
  const { projects, projectItems, categories, projectCategoriesEnabled, baseCurrency, ratesVersion } = useData();
  const [viewMode, setViewMode] = useState<PerformanceViewMode>('status');

  const effectiveMode: PerformanceViewMode = projectCategoriesEnabled ? viewMode : 'status';

  const { rows, allCategoryTotals, maxAllCat } = useMemo(() => {
    void ratesVersion;
    const resolveColor = (catName: string): string => {
      if (catName === UNCATEGORISED) return '#64748b';
      return getCategoryMeta(catName, categories, projects).color;
    };

    const crossProjectCats = new Map<string, { paid: number; unpaid: number; projects: Set<string> }>();

    const computedRows = projects
      .map(p => {
        const items = projectItems.filter(i => i.projectId === p.id && !i.ignored);
        const ignoredEstimateIds = new Set(
          projectItems.filter(i => i.isEstimate && i.ignored && i.projectId === p.id).map(i => i.id),
        );
        const estimateById = new Map(
          projectItems.filter(i => i.isEstimate && i.projectId === p.id).map(i => [i.id, i]),
        );

        let paidExp = 0, unpaidExp = 0, paidRev = 0, unpaidRev = 0, paidInv = 0, unpaidInv = 0;
        const catMap = new Map<string, { paid: number; unpaid: number }>();

        const addCatOutflow = (cat: string, amount: number, isPaid: boolean) => {
          if (amount <= 0) return;
          const entry = catMap.get(cat) ?? { paid: 0, unpaid: 0 };
          if (isPaid) entry.paid += amount;
          else entry.unpaid += amount;
          catMap.set(cat, entry);

          if (!p.ignored) {
            const globalEntry = crossProjectCats.get(cat) ?? { paid: 0, unpaid: 0, projects: new Set<string>() };
            if (isPaid) globalEntry.paid += amount;
            else globalEntry.unpaid += amount;
            globalEntry.projects.add(p.name);
            crossProjectCats.set(cat, globalEntry);
          }
        };

        for (const i of items) {
          if (i.parentEstimateId && ignoredEstimateIds.has(i.parentEstimateId)) continue;
          if (i.isEstimate) {
            const calc = getEstimateBudgetCalculations(i, projectItems, baseCurrency);
            const cat = i.category?.trim() || UNCATEGORISED;
            if (i.type === 'expense') {
              unpaidExp += calc.remainingAmountCHF;
              addCatOutflow(cat, calc.remainingAmountCHF, false);
            } else if (i.type === 'revenue') {
              unpaidRev += calc.remainingAmountCHF;
            } else {
              unpaidInv += calc.remainingAmountCHF;
              addCatOutflow(cat, calc.remainingAmountCHF, false);
            }
          } else {
            const inBase = convertCurrency(i.amount, i.currency, baseCurrency);
            const parentEst = i.parentEstimateId ? estimateById.get(i.parentEstimateId) : undefined;
            const cat = i.category?.trim() || parentEst?.category?.trim() || UNCATEGORISED;

            if (i.type === 'expense') {
              if (i.paid) paidExp += inBase;
              else unpaidExp += inBase;
              addCatOutflow(cat, inBase, i.paid);
            } else if (i.type === 'revenue') {
              if (i.paid) paidRev += inBase;
              else unpaidRev += inBase;
            } else {
              if (i.paid) paidInv += inBase;
              else unpaidInv += inBase;
              addCatOutflow(cat, inBase, i.paid);
            }
          }
        }

        const totalOut = paidExp + unpaidExp + paidInv + unpaidInv;
        const totalIn = paidRev + unpaidRev;
        const net = totalIn - totalOut;
        const paidFrac = totalOut > 0 ? (paidExp + paidInv) / totalOut : 0;

        const categorySlices: CategorySlice[] = Array.from(catMap.entries())
          .map(([category, vals]) => ({
            category,
            paid: vals.paid,
            unpaid: vals.unpaid,
            total: vals.paid + vals.unpaid,
            color: resolveColor(category),
          }))
          .sort((a, b) => b.total - a.total);

        const baselineInBase = p.budgetBaseline != null
          ? convertCurrency(p.budgetBaseline, p.budgetBaselineCurrency || baseCurrency, baseCurrency)
          : undefined;
        const netCost = totalOut - totalIn;
        const baselineDelta = baselineInBase != null ? netCost - baselineInBase : undefined;

        return {
          id: p.id,
          name: p.name,
          archived: Boolean(p.archived),
          ignored: Boolean(p.ignored),
          items: items.length,
          paidExp,
          unpaidExp,
          paidRev,
          unpaidRev,
          paidInv,
          unpaidInv,
          totalOut,
          totalIn,
          net,
          paidFrac,
          categorySlices,
          baselineInBase,
          baselineDelta,
        };
      })
      .filter(r => r.items > 0)
      .sort((a, b) => b.totalOut - a.totalOut);

    const allCats = Array.from(crossProjectCats.entries())
      .map(([category, vals]) => ({
        category,
        paid: vals.paid,
        unpaid: vals.unpaid,
        total: vals.paid + vals.unpaid,
        projectCount: vals.projects.size,
        color: resolveColor(category),
      }))
      .sort((a, b) => b.total - a.total);

    const grandAllCat = allCats.reduce((s, c) => s + c.total, 0);
    const allWithShare = allCats.map(c => ({
      ...c,
      share: grandAllCat > 0 ? c.total / grandAllCat : 0,
    }));

    return {
      rows: computedRows,
      allCategoryTotals: allWithShare,
      maxAllCat: Math.max(1, ...allWithShare.map(c => c.total)),
    };
  }, [projects, projectItems, categories, baseCurrency, ratesVersion]);

  if (rows.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4" /> Projects performance
          </CardTitle>
          <CardDescription>No projects with items yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // Scale outflows, revenue offsets, and budget baselines on a shared honest axis (never summing out + in!)
  const maxScale = Math.max(
    1,
    ...rows.map(r => Math.max(r.totalOut, r.totalIn, r.baselineInBase ?? 0)),
  );
  const maxOutflow = Math.max(1, ...rows.map(r => r.totalOut));

  return (
    <Card>
      <CardHeader className="space-y-2">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4" /> Projects performance
            </CardTitle>
            <CardDescription className="mt-1">
              {effectiveMode === 'status'
                ? 'Outflows (paid vs unpaid) compared against revenue offsets and plan baseline. Click a project to inspect items.'
                : effectiveMode === 'project-categories'
                  ? 'Spending & planned estimates per project broken down by category. Click a project to inspect items.'
                  : 'Total project spending & estimates grouped by category across all active projects. Click a category to inspect items.'}
            </CardDescription>
          </div>

          {projectCategoriesEnabled && (
            <SegmentedControl
              ariaLabel="Projects performance view"
              value={effectiveMode}
              onValueChange={setViewMode}
              options={[
                { value: 'status', label: 'Paid / Unpaid' },
                { value: 'project-categories', label: 'By Category' },
                { value: 'all-categories', label: 'Category Totals' },
              ]}
            />
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {effectiveMode === 'status' && (
          <>
            {rows.map(r => {
              const pct = (w: number) => Math.min(100, (w / maxScale) * 100);
              const baselinePct = r.baselineInBase != null ? pct(r.baselineInBase) : null;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onProjectClick?.(r.id, r.name)}
                  className={cn(
                    'w-full text-left group space-y-1.5 rounded-lg -mx-2 px-2 py-1.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                    r.ignored && 'opacity-50 grayscale-[0.6]',
                  )}
                >
                  <div className="flex items-center justify-between text-sm gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium truncate group-hover:underline">{r.name}</span>
                      {r.ignored && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-normal text-muted-foreground border-dashed inline-flex items-center gap-1 shrink-0">
                          <EyeOff className="h-2.5 w-2.5" />
                          Hidden
                        </Badge>
                      )}
                      {r.archived && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-normal text-muted-foreground shrink-0">
                          Archived
                        </Badge>
                      )}
                      <span className="text-[10px] text-muted-foreground">{r.items} item{r.items !== 1 ? 's' : ''}</span>
                      {r.totalOut > 0 && (
                        <span className="text-[10px] text-muted-foreground">{(r.paidFrac * 100).toFixed(0)}% paid</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs text-muted-foreground">Net</span>
                      <span
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          r.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
                        )}
                      >
                        {r.net >= 0 ? '+' : ''}{formatCurrency(r.net, baseCurrency)}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
                    </div>
                  </div>

                  {/* Primary bar: Outflows (Cost + Investment, Paid vs Unpaid) + optional Plan baseline marker */}
                  <div className="relative h-2.5 rounded-full overflow-hidden bg-muted flex">
                    {r.paidExp > 0 && (
                      <div style={{ width: `${pct(r.paidExp)}%`, backgroundColor: CHART.expense }} />
                    )}
                    {r.unpaidExp > 0 && (
                      <div style={{ width: `${pct(r.unpaidExp)}%`, backgroundColor: CHART.expense, opacity: 0.35 }} />
                    )}
                    {r.paidInv > 0 && (
                      <div style={{ width: `${pct(r.paidInv)}%`, backgroundColor: CHART.investment }} />
                    )}
                    {r.unpaidInv > 0 && (
                      <div style={{ width: `${pct(r.unpaidInv)}%`, backgroundColor: CHART.investment, opacity: 0.35 }} />
                    )}
                    {baselinePct != null && baselinePct > 0 && (
                      <div
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 w-[2px] bg-foreground/75"
                        style={{ left: `${Math.min(99.5, baselinePct)}%` }}
                      />
                    )}
                  </div>

                  {/* Paired Revenue / Reimbursement offset track (never stacked end-to-end with outflows) */}
                  {r.totalIn > 0 && (
                    <div className="flex h-1.5 rounded-full overflow-hidden bg-muted/60">
                      {r.paidRev > 0 && (
                        <div style={{ width: `${pct(r.paidRev)}%`, backgroundColor: CHART.revenue }} />
                      )}
                      {r.unpaidRev > 0 && (
                        <div style={{ width: `${pct(r.unpaidRev)}%`, backgroundColor: CHART.revenue, opacity: 0.38 }} />
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                    {r.paidExp + r.unpaidExp > 0 && (
                      <span>
                        Cost: <strong className="font-medium text-foreground/85">{formatCurrency(r.paidExp + r.unpaidExp, baseCurrency)}</strong>
                        {r.unpaidExp > 0 && <span className="opacity-75"> ({formatCurrency(r.unpaidExp, baseCurrency)} unpaid)</span>}
                      </span>
                    )}
                    {r.paidInv + r.unpaidInv > 0 && (
                      <span>
                        Inv: <strong className="font-medium text-foreground/85">{formatCurrency(r.paidInv + r.unpaidInv, baseCurrency)}</strong>
                      </span>
                    )}
                    {r.totalIn > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Offset: +{formatCurrency(r.totalIn, baseCurrency)}
                        {r.unpaidRev > 0 && <span className="opacity-75"> ({formatCurrency(r.unpaidRev, baseCurrency)} expected)</span>}
                      </span>
                    )}
                    {r.baselineInBase != null && (
                      <span>
                        Plan: {formatCurrency(r.baselineInBase, baseCurrency)}
                        {r.baselineDelta != null && Math.abs(r.baselineDelta) >= 0.01 && (
                          <span
                            className={cn(
                              'ml-1 font-medium',
                              r.baselineDelta > 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400',
                            )}
                          >
                            ({r.baselineDelta > 0 ? '+' : '-'}
                            {formatCurrency(Math.abs(r.baselineDelta), baseCurrency)})
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-3 border-t text-[10px] text-muted-foreground">
              <Legend color={CHART.expense} label="Expense paid" />
              <Legend color={CHART.expense} label="Expense unpaid" opacity={0.35} />
              <Legend color={CHART.investment} label="Investment paid" />
              <Legend color={CHART.investment} label="Investment unpaid" opacity={0.35} />
              <Legend color={CHART.revenue} label="Revenue offset (lower bar)" />
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-[2px] bg-foreground/75" />
                Plan baseline
              </div>
            </div>
          </>
        )}

        {effectiveMode === 'project-categories' && (
          <>
            {rows.filter(r => r.totalOut > 0).map(r => {
              const slicePct = (w: number) => (w / maxOutflow) * 100;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onProjectClick?.(r.id, r.name)}
                  className={cn(
                    'w-full text-left group space-y-1.5 rounded-lg -mx-2 px-2 py-1.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                    r.ignored && 'opacity-50 grayscale-[0.6]',
                  )}
                >
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium truncate group-hover:underline">{r.name}</span>
                      {r.ignored && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-normal text-muted-foreground border-dashed inline-flex items-center gap-1 shrink-0">
                          <EyeOff className="h-2.5 w-2.5" />
                          Hidden
                        </Badge>
                      )}
                      {r.archived && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-normal text-muted-foreground shrink-0">
                          Archived
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs text-muted-foreground">Total cost</span>
                      <span className="text-sm font-semibold tabular-nums">
                        {formatCurrency(r.totalOut, baseCurrency)}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
                    </div>
                  </div>

                  {/* Category-stacked horizontal bar */}
                  <div className="flex h-2.5 rounded-full overflow-hidden bg-muted">
                    {r.categorySlices.map(slice => (
                      <div
                        key={slice.category}
                        style={{ width: `${slicePct(slice.total)}%`, backgroundColor: slice.color }}
                      />
                    ))}
                  </div>

                  {/* Per-category chips */}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {r.categorySlices.map(slice => {
                      const share = r.totalOut > 0 ? (slice.total / r.totalOut) * 100 : 0;
                      return (
                        <span key={slice.category} className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
                          <span className="font-medium text-foreground/85">{slice.category}</span>
                          <span className="tabular-nums">{formatCurrency(slice.total, baseCurrency)}</span>
                          <span className="text-[10px] opacity-75">({share.toFixed(0)}%)</span>
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </>
        )}

        {effectiveMode === 'all-categories' && (
          <>
            {allCategoryTotals.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No project expenses or estimates yet.
              </p>
            ) : (
              <div className="space-y-2">
                {allCategoryTotals.map(cat => {
                  const paidPct = (cat.paid / maxAllCat) * 100;
                  const unpaidPct = (cat.unpaid / maxAllCat) * 100;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => onProjectCategoryClick?.(cat.category)}
                      className="w-full text-left group space-y-1.5 rounded-lg -mx-2 px-2 py-1.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <CategoryIcon name={cat.category} className="h-3.5 w-3.5 shrink-0" style={{ color: cat.color }} />
                          <span className="font-medium truncate group-hover:underline">{cat.category}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {cat.projectCount} project{cat.projectCount !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-sm font-semibold tabular-nums">
                            {formatCurrency(cat.total, baseCurrency)}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums w-10 text-right">
                            {(cat.share * 100).toFixed(0)}%
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity" />
                        </div>
                      </div>

                      <div className="flex h-2.5 rounded-full overflow-hidden bg-muted">
                        {cat.paid > 0 && (
                          <div style={{ width: `${paidPct}%`, backgroundColor: cat.color }} />
                        )}
                        {cat.unpaid > 0 && (
                          <div style={{ width: `${unpaidPct}%`, backgroundColor: cat.color, opacity: 0.35 }} />
                        )}
                      </div>

                      <div className="flex gap-3 text-[10px] text-muted-foreground tabular-nums">
                        <span>Paid: {formatCurrency(cat.paid, baseCurrency)}</span>
                        <span>Planned: {formatCurrency(cat.unpaid, baseCurrency)}</span>
                      </div>
                    </button>
                  );
                })}
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-3 border-t text-[10px] text-muted-foreground">
                  <Legend color="#64748b" label="Solid = Paid" />
                  <Legend color="#64748b" label="Faded = Planned / Remaining estimate" opacity={0.35} />
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Legend({ color, label, opacity = 1 }: { color: string; label: string; opacity?: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color, opacity }} />
      {label}
    </div>
  );
}
