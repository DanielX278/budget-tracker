import { ChevronDown, Info } from 'lucide-react';
import { formatCurrency, convertCurrency } from '@/lib/currency-service';
import { getEstimateDailyRate } from '@/lib/recurring-matcher';
import { cn } from '@/lib/utils';
import type { Currency, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';

interface BreakdownProjectionData {
  currentCash: number;
  projectedCash: number;
  unpaidRevenues: number;
  unpaidProjectRevenues: number;
  recurringRevenues: number;
  recurringRevenueEstimates: number;
  unpaidExpenses: number;
  unpaidProjectExpenses: number;
  recurringExpenses: number;
  recurringEstimates: number;
  unpaidInvestments: number;
  recurringInvestments: number;
  projectionDays: number;
  nonProjectProjectionDays: number;
  projectionProjectDays: number;
}

interface CashflowBreakdownSheetProps {
  baseCurrency: Currency;
  projection: BreakdownProjectionData;
  selectedDate: string | null;
  selectedMonths: number;
  openBlocks: Set<string>;
  toggleBlock: (key: string) => void;
  projects: Project[];
  unpaidRevenuesList: Transaction[];
  unpaidProjectRevenuesList: ProjectItem[];
  recurringRevenuesList: RecurringTransaction[];
  estimateRevenuesList: RecurringTransaction[];
  unpaidExpensesList: Transaction[];
  unpaidProjectExpensesList: ProjectItem[];
  projectEmergencyExpensesList: Array<{ project: Project; amount: number }>;
  recurringExpensesList: RecurringTransaction[];
  estimateExpensesList: RecurringTransaction[];
  unpaidInvestmentsList: Transaction[];
  recurringInvestmentsList: RecurringTransaction[];
  computeOccurrences: (rt: RecurringTransaction) => number;
  getOccurrenceDates: (rt: RecurringTransaction) => string[];
}

export function CashflowBreakdownSheet({
  baseCurrency,
  projection,
  selectedDate,
  selectedMonths,
  openBlocks,
  toggleBlock,
  projects,
  unpaidRevenuesList,
  unpaidProjectRevenuesList,
  recurringRevenuesList,
  estimateRevenuesList,
  unpaidExpensesList,
  unpaidProjectExpensesList,
  projectEmergencyExpensesList,
  recurringExpensesList,
  estimateExpensesList,
  unpaidInvestmentsList,
  recurringInvestmentsList,
  computeOccurrences,
  getOccurrenceDates,
}: CashflowBreakdownSheetProps) {
  const windowLabel = selectedDate ? 'target' : `${selectedMonths}mo`;
  const maxMagnitude = Math.max(
    Math.abs(projection.currentCash),
    projection.unpaidRevenues,
    projection.unpaidProjectRevenues,
    projection.recurringRevenues,
    projection.recurringRevenueEstimates,
    projection.unpaidExpenses,
    projection.unpaidProjectExpenses,
    projection.recurringExpenses,
    projection.recurringEstimates,
    projection.unpaidInvestments + projection.recurringInvestments,
    1,
  );

  const barPct = (amount: number) => `${Math.min(100, Math.max(0, (Math.abs(amount) / maxMagnitude) * 100)).toFixed(1)}%`;

  const renderExpandableRow = (opts: {
    keyId: string;
    label: string;
    amount: number;
    prefix: '+' | '−';
    dotClass: string;
    barClass: string;
    amountClass: string;
    children: React.ReactNode;
  }) => {
    const isOpen = openBlocks.has(opts.keyId);
    return (
      <div key={opts.keyId} className="py-1">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => toggleBlock(opts.keyId)}
          className="w-full rounded-xl px-2.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/85 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className={cn('h-2 w-2 rounded-full shrink-0', opts.dotClass)} aria-hidden="true" />
            <span className="text-[14px] font-medium text-foreground truncate">{opts.label}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block w-16 h-1.5 rounded-full bg-foreground/[0.06] overflow-hidden" aria-hidden="true">
              <div className={cn('h-full rounded-full', opts.barClass)} style={{ width: barPct(opts.amount) }} />
            </div>
            <span className={cn('text-[14px] font-semibold tabular-nums min-w-[96px] text-right', opts.amountClass)}>
              {opts.prefix}
              {formatCurrency(opts.amount, baseCurrency)}
            </span>
            <ChevronDown
              className={cn(
                'h-4 w-4 text-muted-foreground transition-transform duration-150 shrink-0',
                isOpen && 'rotate-180 text-foreground',
              )}
            />
          </div>
        </button>

        {isOpen && (
          <div className="pl-7 pr-3 pt-1 pb-3 space-y-1.5">
            {opts.children}
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="Cash flow breakdown" className="rounded-3xl bg-card p-6 sm:p-7 flex flex-col justify-between gap-6">
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Cash Flow Equation</h2>
          <p className="text-sm text-muted-foreground">Expand any line to inspect scheduled items and rates</p>
        </div>

        {/* Starting Point & Incoming */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground pb-1.5">Starting &amp; Incoming</h3>
          <div className="divide-y divide-border/50">
            <div className="px-2.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-2 w-2 rounded-full bg-sky-600 shrink-0" aria-hidden="true" />
                <span className="text-[14px] font-medium text-foreground">Current Cash</span>
              </div>
              <span className="text-[14px] font-semibold tabular-nums text-foreground pr-7">
                {formatCurrency(projection.currentCash, baseCurrency)}
              </span>
            </div>

            {renderExpandableRow({
              keyId: 'unpaid-revenues',
              label: 'Unpaid Revenues',
              amount: projection.unpaidRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidRevenuesList.length} {unpaidRevenuesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidRevenuesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidRevenuesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">{t.description}</span>
                        <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                          +{formatCurrency(t.amount, t.currency)}
                        </span>
                      </div>
                    ))
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'unpaid-project-revenues',
              label: 'Unpaid Project Revenues',
              amount: projection.unpaidProjectRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidProjectRevenuesList.length} {unpaidProjectRevenuesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidProjectRevenuesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidProjectRevenuesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>
                            {i.description}
                          </span>
                          <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                            +{formatCurrency(i.amount, i.currency)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'recurring-revenues',
              label: `Recurring Revenues (${windowLabel})`,
              amount: projection.recurringRevenues,
              prefix: '+',
              dotClass: 'bg-emerald-600',
              barClass: 'bg-emerald-600/75',
              amountClass: 'text-emerald-700',
              children: (() => {
                const active = recurringRevenuesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {active.length} recurring {active.length === 1 ? 'item' : 'items'}
                    </p>
                    {active.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No items in this window</p>
                    ) : (
                      active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                            <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                              >
                                <Info className="h-3 w-3" />
                              </span>
                            </span>
                            <span className="font-medium tabular-nums text-emerald-700 shrink-0">
                              +{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })(),
            })}

            {estimateRevenuesList.length > 0 && renderExpandableRow({
              keyId: 'revenue-estimates',
              label: `Revenue Estimates (${projection.projectionDays}d)`,
              amount: projection.recurringRevenueEstimates,
              prefix: '+',
              dotClass: 'bg-teal-600',
              barClass: 'bg-teal-600/75',
              amountClass: 'text-teal-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {estimateRevenuesList.length} {estimateRevenuesList.length === 1 ? 'estimate' : 'estimates'} · daily rate × {projection.projectionDays} days
                  </p>
                  {estimateRevenuesList.map(est => {
                    const daily = getEstimateDailyRate(est.amount, est.frequency);
                    const effectiveDays = est.ignoreDuringProjectDays
                      ? projection.nonProjectProjectionDays
                      : projection.projectionDays;
                    const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                    return (
                      <div key={est.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          {est.description}{' '}
                          <span className="text-muted-foreground tabular-nums">
                            ({formatCurrency(daily, est.currency)}/d
                            {est.ignoreDuringProjectDays && projection.projectionProjectDays > 0
                              ? ` · ${effectiveDays}d, excl. ${projection.projectionProjectDays}d projects`
                              : ''})
                          </span>
                        </span>
                        <span className="font-medium tabular-nums text-teal-700 shrink-0">
                          +{formatCurrency(totalInBase, baseCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </>
              ),
            })}
          </div>
        </div>

        {/* Outgoing & Commitments */}
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-muted-foreground pb-1.5">Outflows &amp; Commitments</h3>
          <div className="divide-y divide-border/50">
            {renderExpandableRow({
              keyId: 'unpaid-expenses',
              label: 'Unpaid Expenses',
              amount: projection.unpaidExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {unpaidExpensesList.length} {unpaidExpensesList.length === 1 ? 'item' : 'items'}
                  </p>
                  {unpaidExpensesList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items</p>
                  ) : (
                    unpaidExpensesList.map(t => (
                      <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">{t.description}</span>
                        <span className="font-medium tabular-nums text-rose-700 shrink-0">
                          −{formatCurrency(t.amount, t.currency)}
                        </span>
                      </div>
                    ))
                  )}
                </>
              ),
            })}

            {renderExpandableRow({
              keyId: 'unpaid-project-expenses',
              label: 'Unpaid Project Expenses',
              amount: projection.unpaidProjectExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (() => {
                const totalCount = unpaidProjectExpensesList.length + projectEmergencyExpensesList.length;
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {totalCount} {totalCount === 1 ? 'item' : 'items'}
                    </p>
                    {totalCount === 0 && <p className="text-xs text-muted-foreground">No items</p>}
                    {unpaidProjectExpensesList.map(i => {
                      const proj = projects.find(p => p.id === i.projectId);
                      return (
                        <div key={i.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">
                            <span className="text-muted-foreground">{proj?.name ?? '?'} · </span>
                            {i.description}
                          </span>
                          <span className="font-medium tabular-nums text-rose-700 shrink-0">
                            −{formatCurrency(i.amount, i.currency)}
                          </span>
                        </div>
                      );
                    })}
                    {projectEmergencyExpensesList.map(({ project: proj, amount }) => (
                      <div key={`emergency-${proj.id}`} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          <span className="text-muted-foreground">{proj.name} · </span>
                          Emergency (+{proj.emergencyPercent}%)
                        </span>
                        <span className="font-medium tabular-nums text-rose-700 shrink-0">
                          −{formatCurrency(amount, baseCurrency)}
                        </span>
                      </div>
                    ))}
                  </>
                );
              })(),
            })}

            {renderExpandableRow({
              keyId: 'recurring-expenses',
              label: `Recurring Expenses (${windowLabel})`,
              amount: projection.recurringExpenses,
              prefix: '−',
              dotClass: 'bg-rose-600',
              barClass: 'bg-rose-600/75',
              amountClass: 'text-rose-700',
              children: (() => {
                const active = recurringExpensesList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                return (
                  <>
                    <p className="text-xs font-medium text-muted-foreground">
                      {active.length} recurring {active.length === 1 ? 'item' : 'items'}
                    </p>
                    {active.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No items in this window</p>
                    ) : (
                      active.map(({ t, occ }) => {
                        const occurrenceDates = getOccurrenceDates(t);
                        return (
                          <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                            <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{t.description} ×{occ}</span>
                              <span
                                title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                              >
                                <Info className="h-3 w-3" />
                              </span>
                            </span>
                            <span className="font-medium tabular-nums text-rose-700 shrink-0">
                              −{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </>
                );
              })(),
            })}

            {estimateExpensesList.length > 0 && renderExpandableRow({
              keyId: 'spending-estimates',
              label: `Spending Estimates (${projection.projectionDays}d)`,
              amount: projection.recurringEstimates,
              prefix: '−',
              dotClass: 'bg-sky-600',
              barClass: 'bg-sky-600/75',
              amountClass: 'text-sky-800',
              children: (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {estimateExpensesList.length} {estimateExpensesList.length === 1 ? 'estimate' : 'estimates'} · daily rate × {projection.projectionDays} days
                  </p>
                  {estimateExpensesList.map(est => {
                    const daily = getEstimateDailyRate(est.amount, est.frequency);
                    const effectiveDays = est.ignoreDuringProjectDays
                      ? projection.nonProjectProjectionDays
                      : projection.projectionDays;
                    const totalInBase = convertCurrency(daily * effectiveDays, est.currency, baseCurrency);
                    return (
                      <div key={est.id} className="flex justify-between items-center gap-3 text-xs">
                        <span className="text-foreground/80 truncate">
                          {est.description}{' '}
                          <span className="text-muted-foreground tabular-nums">
                            ({formatCurrency(daily, est.currency)}/d
                            {est.ignoreDuringProjectDays && projection.projectionProjectDays > 0
                              ? ` · ${effectiveDays}d, excl. ${projection.projectionProjectDays}d projects`
                              : ''})
                          </span>
                        </span>
                        <span className="font-medium tabular-nums text-sky-800 shrink-0">
                          −{formatCurrency(totalInBase, baseCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </>
              ),
            })}

            {(projection.unpaidInvestments + projection.recurringInvestments) > 0 && renderExpandableRow({
              keyId: 'future-investments',
              label: 'Future Investments',
              amount: projection.unpaidInvestments + projection.recurringInvestments,
              prefix: '−',
              dotClass: 'bg-amber-600',
              barClass: 'bg-amber-600/75',
              amountClass: 'text-amber-800',
              children: (
                <>
                  {unpaidInvestmentsList.length > 0 && (
                    <>
                      <p className="text-xs font-medium text-muted-foreground">One-time ({unpaidInvestmentsList.length})</p>
                      {unpaidInvestmentsList.map(t => (
                        <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                          <span className="text-foreground/80 truncate">{t.description}</span>
                          <span className="font-medium tabular-nums text-amber-800 shrink-0">
                            −{formatCurrency(t.amount, t.currency)}
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                  {(() => {
                    const activeRec = recurringInvestmentsList.map(t => ({ t, occ: computeOccurrences(t) })).filter(({ occ }) => occ > 0);
                    return activeRec.length > 0 ? (
                      <>
                        <p className="text-xs font-medium text-muted-foreground pt-1">Recurring ({activeRec.length})</p>
                        {activeRec.map(({ t, occ }) => {
                          const occurrenceDates = getOccurrenceDates(t);
                          return (
                            <div key={t.id} className="flex justify-between items-center gap-3 text-xs">
                              <span className="text-foreground/80 flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{t.description} ×{occ}</span>
                                <span
                                  title={`Expected dates:\n${occurrenceDates.map(d => `• ${d}`).join('\n')}`}
                                  className="cursor-help shrink-0 text-muted-foreground hover:text-foreground"
                                >
                                  <Info className="h-3 w-3" />
                                </span>
                              </span>
                              <span className="font-medium tabular-nums text-amber-800 shrink-0">
                                −{formatCurrency(convertCurrency(t.amount * occ, t.currency, baseCurrency), baseCurrency)}
                              </span>
                            </div>
                          );
                        })}
                      </>
                    ) : null;
                  })()}
                </>
              ),
            })}
          </div>
        </div>
      </div>

      {/* Projected Cash Total Line */}
      <div className="pt-4 border-t border-border/60 flex items-center justify-between gap-3">
        <span className="text-[15px] font-semibold text-foreground">Projected Cash</span>
        <span
          className={cn(
            'text-xl font-semibold tabular-nums',
            projection.projectedCash >= 0 ? 'text-emerald-700' : 'text-rose-700',
          )}
        >
          {formatCurrency(projection.projectedCash, baseCurrency)}
        </span>
      </div>
    </section>
  );
}
