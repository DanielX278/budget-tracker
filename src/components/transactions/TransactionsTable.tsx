import { useMemo } from 'react';
import {
  Check, Eye, EyeOff, GitMerge, Mail, Pencil, Repeat, Tag, Trash2, CalendarClock, ArrowLeftRight,
} from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { cn, formatDisplayDate } from '@/lib/utils';
import { formatTransferAccounts, getEffectiveCashflowType, isNeutralTransfer } from '@/lib/transfer-utils';
import { getExpenseAmountClasses, getExpenseRowStatusClasses } from '@/lib/expense-status';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { PaidStatusToggle } from '@/components/ui/PaidStatusToggle';
import { ExpenseDescription } from '@/components/ui/ExpenseDescription';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { TypeAccountCell } from '@/components/transactions/TypeAccountCell';
import { FutureMatchBanner, RecurringMatchBanner } from '@/components/transactions/FutureMatchBanner';
import { ProjectItemMatchBanner } from '@/components/transactions/ProjectItemMatchBanner';
import { ProjectSuggestionBanner } from '@/components/transactions/ProjectSuggestionBanner';
import type { DateGroupedFeedProps } from '@/components/transactions/DateGroupedFeed';

export interface TransactionsTableProps extends DateGroupedFeedProps {
  allSelected?: boolean;
  someSelected?: boolean;
  onToggleSelectAll?: () => void;
}

export function TransactionsTable({
  rows,
  selectableList,
  selectedTxIds,
  settledIds,
  accountById,
  accounts,
  projects,
  projectItems,
  recurringById,
  existingCategories,
  hasMergeCandidates,
  futureMatchByTxId,
  recurringMatchByTxId,
  projectItemMatchByTxId,
  projectSuggestionByTxId,
  isBalanceReconciliation,
  onRowSelect,
  onToggleTxPaid,
  onToggleProjectItemPaid,
  onConfirmTx,
  onToggleIgnored,
  onCategorySelect,
  onLinkToProject,
  onProjectSelect,
  onAccountSelect,
  onCreateProject,
  onOpenLinkRecurring,
  onOpenMergeFuture,
  onDismissFutureMatch,
  onDismissRecurringMatch,
  onMergeProjectItem,
  onDismissProjectItemMatch,
  onApplyProjectSuggestion,
  onDismissProjectSuggestion,
  onEditTx,
  onDeleteTx,
  onEditProjectItem,
  onProjectItemCategorySelect,
  onProjectItemProjectSelect,
  onProjectItemAccountSelect,
  onDeleteProjectItem,
  allSelected = false,
  someSelected = false,
  onToggleSelectAll,
}: TransactionsTableProps) {
  const selectableIndexById = useMemo(() => {
    const map = new Map<string, number>();
    selectableList.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [selectableList]);

  const hasSelectable = selectableList.length > 0;

  return (
    <div className="rounded-2xl bg-white/90 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-[#F4F3EF]/60 border-b border-[#E4E2DC]/75 text-xs font-semibold text-muted-foreground">
              <th className="w-10 py-3 pl-3.5 pr-1 text-center">
                {hasSelectable && onToggleSelectAll && (
                  <Checkbox
                    checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                    onCheckedChange={onToggleSelectAll}
                    aria-label="Select all transactions"
                  />
                )}
              </th>
              <th className="w-10 py-3 px-1 text-center" aria-label="Status">
                <span className="sr-only">Status</span>
              </th>
              <th className="py-3 px-2.5 whitespace-nowrap">Date</th>
              <th className="py-3 px-2.5 min-w-[180px]">Description</th>
              <th className="py-3 px-2.5 whitespace-nowrap">Category</th>
              <th className="py-3 px-2.5 whitespace-nowrap">Project</th>
              <th className="py-3 px-2.5 whitespace-nowrap">Account</th>
              <th className="py-3 px-2.5 text-right whitespace-nowrap">Amount</th>
              <th className="py-3 pl-2 pr-3.5 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E2DC]/55 text-sm">
            {rows.map(row => {
              const regTx = row.rawTx ?? null;
              const piItem = row.rawProjectItem ?? null;
              const key = row.virtualId ?? row.id;
              const isIgnored = Boolean(row.ignored);

              // 1. Balance Reconciliation full-width row
              if (regTx && isBalanceReconciliation(regTx)) {
                const isRevenue = regTx.type === 'revenue';
                return (
                  <tr
                    key={key}
                    className={cn(
                      isRevenue ? 'bg-[#E7F8F0] text-[#064E3B]' : 'bg-[#FFEBEF] text-[#881337]',
                    )}
                  >
                    <td colSpan={9} className="px-4 py-2.5 text-center text-xs">
                      <span className="font-bold">Balance Reconciliation</span>
                      <span className="mx-2 opacity-40">·</span>
                      <span className="tabular-nums text-foreground/75">{formatDisplayDate(regTx.date)}</span>
                      <span className="mx-2 opacity-40">·</span>
                      <span className={cn('font-semibold tabular-nums', isRevenue ? 'text-emerald-800' : 'text-rose-800')}>
                        {isRevenue ? '+' : '−'}{formatCurrency(regTx.amount, regTx.currency)}
                      </span>
                    </td>
                  </tr>
                );
              }

              // 2. Neutral Transfer row
              if (regTx && isNeutralTransfer(regTx, accountById)) {
                const routeLabel = formatTransferAccounts(regTx, accountById);
                const hasCustomDesc = regTx.description && regTx.description !== routeLabel;
                return (
                  <tr
                    key={key}
                    className={cn(
                      'group hover:bg-[#F4F3EF]/60 transition-colors',
                      isIgnored && 'opacity-50',
                    )}
                  >
                    <td className="py-2.5 pl-3.5 pr-1 text-center" />
                    <td className="py-2.5 px-1 text-center">
                      <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground mx-auto" />
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                      {formatDisplayDate(regTx.date)}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs">
                        <span className="font-medium text-foreground truncate">{routeLabel}</span>
                        {hasCustomDesc && <span className="text-muted-foreground truncate">· {regTx.description}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-xs text-muted-foreground/60">—</td>
                    <td className="py-2.5 px-2.5 text-xs text-muted-foreground/60">—</td>
                    <td className="py-2.5 px-2.5">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Transfer
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-semibold tabular-nums text-foreground/80 whitespace-nowrap">
                      {formatCurrency(regTx.amount, regTx.currency)}
                    </td>
                    <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                        <Button variant="ghost" size="icon-xs" onClick={() => onEditTx(regTx)} title="Edit transfer">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="text-rose-700 hover:bg-rose-50"
                          onClick={() => onDeleteTx(regTx)}
                          title="Delete transfer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              }

              const selectableIndex = regTx ? (selectableIndexById.get(regTx.id) ?? -1) : -1;
              const isSelected = regTx ? selectedTxIds.has(regTx.id) : false;

              const eff = getEffectiveCashflowType(
                { type: row.type, accountId: row.accountId, toAccountId: row.toAccountId },
                accountById,
              );
              const amountColor =
                eff === 'revenue'
                  ? 'text-emerald-700'
                  : eff === 'investment'
                    ? 'text-amber-800'
                    : eff === null
                      ? 'text-muted-foreground'
                      : 'text-foreground';
              const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';
              const rowPaid = regTx ? regTx.paid : piItem ? piItem.paid : true;

              const futureMatch = regTx ? futureMatchByTxId.get(regTx.id) : undefined;
              const recurringMatch = regTx ? recurringMatchByTxId.get(regTx.id) : undefined;
              const projectItemMatch = regTx ? projectItemMatchByTxId.get(regTx.id) : undefined;
              const projectSuggestion = regTx ? projectSuggestionByTxId.get(regTx.id) : undefined;
              const hasBanners = Boolean(futureMatch || recurringMatch || projectItemMatch || projectSuggestion);

              const hasCategory = Boolean(regTx ? regTx.category : row.category);
              const hasProject = Boolean(regTx ? regTx.projectId : row.projectId);

              return (
                <tr
                  key={key}
                  onClick={(e) => {
                    if (!regTx || selectableIndex === -1) return;
                    const target = e.target as HTMLElement;
                    if (target.closest('button, input, [role="button"], [data-radix-collection-item]')) return;
                    onRowSelect(e, regTx.id, selectableIndex, false);
                  }}
                  className={cn(
                    'group transition-colors',
                    regTx ? 'select-none cursor-pointer' : '',
                    getExpenseRowStatusClasses({
                      paid: rowPaid,
                      date: row.date,
                      ignored: isIgnored,
                      justSettled: settledIds.has(regTx?.id ?? piItem?.id ?? key),
                    }),
                    isIgnored && 'opacity-45 grayscale-[0.6]',
                    isSelected
                      ? 'bg-[#E8F4FD]'
                      : regTx?.needsReview
                        ? 'bg-[#FEF5E4]/85 hover:bg-[#FEF5E4]'
                        : 'hover:bg-[#F4F3EF]/60',
                  )}
                >
                  {/* 1. Checkbox */}
                  <td className="py-2.5 pl-3.5 pr-1 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                    {regTx && selectableIndex !== -1 && (
                      <Checkbox
                        checked={isSelected}
                        onClick={(e) => onRowSelect(e, regTx.id, selectableIndex, true)}
                        aria-label={`Select ${regTx.description}`}
                      />
                    )}
                  </td>

                  {/* 2. Status */}
                  <td className="py-2.5 px-1 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                    {regTx ? (
                      <PaidStatusToggle
                        paid={regTx.paid}
                        date={regTx.date}
                        ignored={regTx.ignored}
                        disabled={regTx.ignored}
                        onToggle={() => onToggleTxPaid(regTx)}
                      />
                    ) : piItem ? (
                      <PaidStatusToggle
                        paid={piItem.paid}
                        date={piItem.date}
                        ignored={piItem.ignored}
                        disabled={piItem.ignored}
                        onToggle={() => onToggleProjectItemPaid(piItem)}
                      />
                    ) : (
                      <PaidStatusToggle paid={true} disabled />
                    )}
                  </td>

                  {/* 3. Date */}
                  <td className="py-2.5 px-2.5 text-xs text-muted-foreground tabular-nums whitespace-nowrap align-middle">
                    {row.date ? formatDisplayDate(row.date) : '—'}
                  </td>

                  {/* 4. Description + Smart Match Banners */}
                  <td className="py-2.5 px-2.5 align-middle">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isIgnored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                        {regTx?.needsReview && (
                          !regTx.paid ? (
                            <span title="Planned transaction overdue (7+ days unpaid)">
                              <CalendarClock className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            </span>
                          ) : regTx.source === 'email' ? (
                            <span title="Scraped from email receipt — needs confirmation">
                              <Mail className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            </span>
                          ) : (
                            <span title="Needs verification">
                              <Tag className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                            </span>
                          )
                        )}
                        {row.isRecurring && <Repeat className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                        {regTx?.recurringId && (
                          <span
                            title={`Linked to recurring: ${recurringById.get(regTx.recurringId)?.description ?? 'Recurring'}${regTx.originalDescription ? ` (from "${regTx.originalDescription}")` : ''}`}
                          >
                            <Repeat className="h-3.5 w-3.5 text-foreground/65 shrink-0" />
                          </span>
                        )}
                        <ExpenseDescription
                          description={row.description}
                          originalDescription={regTx?.originalDescription ?? piItem?.originalDescription}
                          paid={rowPaid}
                          ignored={isIgnored}
                          className="text-sm font-medium"
                        />
                      </div>

                      {hasBanners && regTx && (
                        <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {futureMatch && (
                            <FutureMatchBanner
                              match={futureMatch}
                              onMerge={() => onOpenMergeFuture(regTx, futureMatch.transaction.id)}
                              onDismiss={() => onDismissFutureMatch(regTx.id)}
                            />
                          )}
                          {recurringMatch && (
                            <RecurringMatchBanner
                              match={recurringMatch}
                              onLink={() => onOpenLinkRecurring(regTx, recurringMatch.recurring.id)}
                              onDismiss={() => onDismissRecurringMatch(regTx.id)}
                            />
                          )}
                          {projectItemMatch && (
                            <ProjectItemMatchBanner
                              match={projectItemMatch}
                              onMerge={() => onMergeProjectItem(regTx, projectItemMatch)}
                              onDismiss={() => onDismissProjectItemMatch(regTx.id)}
                            />
                          )}
                          {projectSuggestion && (
                            <ProjectSuggestionBanner
                              suggestion={projectSuggestion}
                              onApply={(projectId, estimateBudgetId) =>
                                onApplyProjectSuggestion(regTx, projectId, estimateBudgetId)
                              }
                              onDismiss={() => onDismissProjectSuggestion(regTx.id)}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* 5. Category */}
                  <td className="py-2.5 px-2.5 align-middle whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {regTx ? (
                      <div className={cn(!hasCategory && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <CategoryCell
                          category={regTx.category}
                          projectId={regTx.projectId}
                          estimateBudgetId={regTx.estimateBudgetId}
                          description={regTx.description}
                          onSelect={(cat) => onCategorySelect(regTx, cat)}
                          onLinkToProject={(projId, catName, estId) => onLinkToProject(regTx, projId, catName, estId)}
                          existingCategories={existingCategories}
                          disabled={regTx.ignored}
                          isMultiSelected={isSelected && selectedTxIds.size > 1}
                          selectedCount={selectedTxIds.size}
                        />
                      </div>
                    ) : piItem ? (
                      <div className={cn(!hasCategory && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <CategoryCell
                          category={piItem.category}
                          projectId={piItem.projectId}
                          estimateBudgetId={piItem.parentEstimateId}
                          description={piItem.description}
                          onSelect={(cat) => onProjectItemCategorySelect(piItem, cat)}
                          existingCategories={existingCategories}
                          disabled={piItem.ignored}
                          allowProjectLink={false}
                        />
                      </div>
                    ) : hasCategory ? (
                      <CategoryCell category={row.category} onSelect={() => {}} disabled />
                    ) : (
                      <span className="text-xs text-muted-foreground/50">—</span>
                    )}
                  </td>

                  {/* 6. Project */}
                  <td className="py-2.5 px-2.5 align-middle whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {regTx ? (
                      <div className={cn(!hasProject && 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity')}>
                        <ProjectCell
                          projectId={regTx.projectId}
                          estimateBudgetId={regTx.estimateBudgetId}
                          projects={projects}
                          projectItems={projectItems}
                          onSelect={(projId, estId) => onProjectSelect(regTx, projId, estId)}
                          onCreateProject={onCreateProject}
                          disabled={regTx.ignored}
                          isMultiSelected={isSelected && selectedTxIds.size > 1}
                          selectedCount={selectedTxIds.size}
                        />
                      </div>
                    ) : piItem ? (
                      <ProjectCell
                        projectId={piItem.projectId}
                        estimateBudgetId={piItem.parentEstimateId}
                        projects={projects}
                        projectItems={projectItems}
                        onSelect={(projId, estId) => onProjectItemProjectSelect(piItem, projId, estId)}
                        onCreateProject={onCreateProject}
                        disabled={piItem.ignored}
                      />
                    ) : hasProject ? (
                      <ProjectCell
                        projectId={row.projectId}
                        estimateBudgetId={row.parentEstimateId}
                        projects={projects}
                        projectItems={projectItems}
                        onSelect={() => {}}
                        disabled
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground/50">—</span>
                    )}
                  </td>

                  {/* 7. Account */}
                  <td className="py-2.5 px-2.5 align-middle whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <div
                      className={cn(
                        (regTx || piItem) && !(regTx?.accountId ?? piItem?.accountId) && row.type !== 'transfer' && row.type !== 'investment'
                          ? 'opacity-55 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity'
                          : '',
                      )}
                    >
                      <TypeAccountCell
                        type={row.type}
                        accountId={regTx?.accountId ?? piItem?.accountId ?? row.accountId}
                        toAccountId={regTx?.toAccountId ?? row.toAccountId}
                        description={row.description}
                        accounts={accounts}
                        onSelectAccount={
                          regTx
                            ? (accId) => onAccountSelect(regTx, accId)
                            : piItem
                              ? (accId) => onProjectItemAccountSelect(piItem, accId)
                              : undefined
                        }
                        disabled={(!regTx && !piItem) || isIgnored}
                        isMultiSelected={isSelected && selectedTxIds.size > 1}
                        selectedCount={selectedTxIds.size}
                      />
                    </div>
                  </td>

                  {/* 8. Amount */}
                  <td className="py-2.5 px-2.5 text-right tabular-nums whitespace-nowrap align-middle">
                    <span className={getExpenseAmountClasses({ paid: rowPaid, ignored: isIgnored, colorClass: amountColor })}>
                      {prefix}{formatCurrency(row.amount, row.currency)}
                    </span>
                  </td>

                  {/* 9. Actions */}
                  <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap align-middle" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center justify-end gap-0.5">
                      {regTx ? (
                        <>
                          {regTx.needsReview && (
                            <Button
                              variant="secondary"
                              size="icon-xs"
                              onClick={() => onConfirmTx(regTx.id)}
                              title="Confirm transaction"
                              className="h-7 w-7 bg-[#E7F8F0] text-emerald-800 hover:bg-emerald-200/75 hover:text-emerald-900"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <div className="inline-flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                            {!regTx.needsReview && (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => onToggleIgnored(regTx.id, false)}
                                title={regTx.ignored ? 'Unhide' : 'Hide from calculations'}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                {regTx.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => onOpenLinkRecurring(regTx)}
                              title={regTx.recurringId ? `Linked to: ${recurringById.get(regTx.recurringId)?.description ?? 'Recurring'}` : 'Make recurring or link'}
                              className={regTx.recurringId ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}
                            >
                              <Repeat className="h-3.5 w-3.5" />
                            </Button>
                            {regTx.needsReview && hasMergeCandidates && (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => onOpenMergeFuture(regTx, futureMatch?.transaction.id)}
                                title={futureMatch ? `Merge with "${futureMatch.transaction.description}"` : 'Merge with planned transaction'}
                                className={futureMatch ? 'text-sky-700' : 'text-muted-foreground hover:text-foreground'}
                              >
                                <GitMerge className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => onEditTx(regTx)}
                              title="Edit transaction"
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => onDeleteTx(regTx)}
                              title="Delete transaction"
                              className="text-rose-700 hover:bg-[#FFEBEF] hover:text-rose-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </>
                      ) : piItem ? (
                        <div className="inline-flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onToggleIgnored(piItem.id, true)}
                            title={piItem.ignored ? 'Unhide' : 'Hide from calculations'}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            {piItem.ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            disabled
                            title="Recurring rules apply to regular transactions"
                            className="text-muted-foreground/40"
                          >
                            <Repeat className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onEditProjectItem(piItem)}
                            title="Edit Date"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onDeleteProjectItem(piItem)}
                            title="Delete project item"
                            className="text-rose-700 hover:bg-[#FFEBEF] hover:text-rose-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Recurring
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
