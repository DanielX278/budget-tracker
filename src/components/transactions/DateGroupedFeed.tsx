import { useMemo } from 'react';
import {
  Check, Eye, EyeOff, GitMerge, Mail, Pencil, Repeat, Tag, Trash2, CalendarClock, ArrowLeftRight,
} from 'lucide-react';
import { convertCurrency, formatCurrency } from '@/lib/currency-service';
import { cn, formatDisplayDate } from '@/lib/utils';
import { formatTransferAccounts, getEffectiveCashflowType, isNeutralTransfer } from '@/lib/transfer-utils';
import { getExpenseAmountClasses, getExpenseRowStatusClasses } from '@/lib/expense-status';
import type { Account, Currency, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import type { FutureMatchCandidate, RecurringOccurrenceMatchCandidate } from '@/lib/future-matcher';
import type { ProjectItemMatch, ProjectSuggestion } from '@/lib/project-matcher';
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

export interface FeedRowItem {
  id: string;
  virtualId?: string;
  date: string;
  description: string;
  amount: number;
  currency: Currency;
  type: Transaction['type'];
  ignored?: boolean;
  category?: string;
  projectId?: string;
  parentEstimateId?: string;
  accountId?: string;
  toAccountId?: string;
  isRecurring: boolean;
  isProjectItem: boolean;
  rawTx?: Transaction;
  rawProjectItem?: ProjectItem;
}

function formatGroupDateHeading(isoDate: string, todayIso: string): string {
  if (!isoDate) return 'Undated';
  if (isoDate === todayIso) {
    return `Today · ${formatDisplayDate(isoDate)}`;
  }
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const yesterdayDate = new Date(ty, tm - 1, td - 1);
  const tomorrowDate = new Date(ty, tm - 1, td + 1);
  const toYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (isoDate === toYmd(yesterdayDate)) {
    return `Yesterday · ${formatDisplayDate(isoDate)}`;
  }
  if (isoDate === toYmd(tomorrowDate)) {
    return `Tomorrow · ${formatDisplayDate(isoDate)}`;
  }
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (!Number.isNaN(parsed.getTime())) {
    const weekday = parsed.toLocaleDateString(undefined, { weekday: 'short' });
    return `${weekday} · ${formatDisplayDate(isoDate)}`;
  }
  return formatDisplayDate(isoDate);
}

export interface DateGroupedFeedProps {
  rows: FeedRowItem[];
  selectableList: { id: string }[];
  selectedTxIds: Set<string>;
  settledIds: Set<string>;
  todayIso: string;
  baseCurrency: Currency;
  accounts: Account[];
  accountById: Map<string, Account>;
  projects: Project[];
  projectItems: ProjectItem[];
  recurringById: Map<string, RecurringTransaction>;
  existingCategories: string[];
  hasMergeCandidates: boolean;
  futureMatchByTxId: Map<string, FutureMatchCandidate>;
  recurringMatchByTxId: Map<string, RecurringOccurrenceMatchCandidate>;
  projectItemMatchByTxId: Map<string, ProjectItemMatch>;
  projectSuggestionByTxId: Map<string, ProjectSuggestion>;
  isBalanceReconciliation: (tx: { description?: string; category?: string }) => boolean;
  onRowSelect: (e: React.MouseEvent, id: string, index: number, isCheckbox: boolean) => void;
  onToggleTxPaid: (tx: Transaction) => void;
  onToggleProjectItemPaid: (item: ProjectItem) => void;
  onConfirmTx: (id: string) => void;
  onToggleIgnored: (id: string, isProjectItem: boolean) => void;
  onCategorySelect: (tx: Transaction, category: string | undefined) => void;
  onLinkToProject: (tx: Transaction, projectId: string, projectName: string, estimateBudgetId?: string) => void;
  onProjectSelect: (tx: Transaction, projectId: string | undefined, estimateBudgetId?: string | undefined) => void;
  onAccountSelect: (tx: Transaction, accountId: string | undefined) => void;
  onCreateProject: (name: string) => string | void;
  onOpenLinkRecurring: (tx: Transaction, initialRuleId?: string) => void;
  onOpenMergeFuture: (tx: Transaction, initialFutureId?: string) => void;
  onDismissFutureMatch: (txId: string) => void;
  onDismissRecurringMatch: (txId: string) => void;
  onMergeProjectItem: (tx: Transaction, match: ProjectItemMatch) => void;
  onDismissProjectItemMatch: (txId: string) => void;
  onApplyProjectSuggestion: (tx: Transaction, projectId: string, estimateBudgetId?: string) => void;
  onDismissProjectSuggestion: (txId: string) => void;
  onEditTx: (tx: Transaction) => void;
  onDeleteTx: (tx: Transaction) => void;
  onEditProjectItem: (item: ProjectItem) => void;
  onProjectItemCategorySelect: (item: ProjectItem, category: string | undefined) => void;
  onProjectItemProjectSelect: (item: ProjectItem, projectId: string | undefined, estimateBudgetId?: string | undefined) => void;
  onProjectItemAccountSelect: (item: ProjectItem, accountId: string | undefined) => void;
  onDeleteProjectItem: (item: ProjectItem) => void;
}

export function DateGroupedFeed({
  rows,
  selectableList,
  selectedTxIds,
  settledIds,
  todayIso,
  baseCurrency,
  accounts,
  accountById,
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
}: DateGroupedFeedProps) {
  const hasActiveSelection = selectedTxIds.size > 0;

  const selectableIndexById = useMemo(() => {
    const map = new Map<string, number>();
    selectableList.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [selectableList]);

  const groups = useMemo(() => {
    const ordered: Array<{ date: string; items: FeedRowItem[]; netBase: number; hasCashflowItems: boolean }> = [];
    const byDate = new Map<string, { date: string; items: FeedRowItem[]; netBase: number; hasCashflowItems: boolean }>();

    for (const row of rows) {
      const dateKey = row.date?.slice(0, 10) || '';
      let group = byDate.get(dateKey);
      if (!group) {
        group = { date: dateKey, items: [], netBase: 0, hasCashflowItems: false };
        byDate.set(dateKey, group);
        ordered.push(group);
      }
      group.items.push(row);

      if (!row.ignored && !(row.rawTx && isBalanceReconciliation(row.rawTx))) {
        const eff = getEffectiveCashflowType(
          { type: row.type, accountId: row.accountId, toAccountId: row.toAccountId },
          accountById,
        );
        if (eff !== null) {
          const inBase = convertCurrency(row.amount, row.currency, baseCurrency);
          group.netBase += eff === 'revenue' ? inBase : -inBase;
          group.hasCashflowItems = true;
        }
      }
    }
    return ordered;
  }, [rows, accountById, baseCurrency, isBalanceReconciliation]);

  return (
    <div className="space-y-5">
      {groups.map(group => (
        <div key={group.date || 'undated'} className="space-y-2">
          {/* Quiet Date Subheader */}
          <div className="flex items-center justify-between gap-3 px-2.5 pt-1.5">
            <span className="text-[13px] font-semibold text-muted-foreground tabular-nums">
              {formatGroupDateHeading(group.date, todayIso)}
            </span>
            {group.hasCashflowItems && Math.abs(group.netBase) > 0.005 && (
              <span
                className={cn(
                  'text-xs font-semibold tabular-nums',
                  group.netBase > 0 ? 'text-emerald-700' : 'text-muted-foreground',
                )}
              >
                {group.netBase > 0 ? '+' : '−'}
                {formatCurrency(Math.abs(group.netBase), baseCurrency)}
              </span>
            )}
          </div>

          {/* Group Rows */}
          <div className="space-y-1.5">
            {group.items.map(row => {
              const regTx = row.rawTx ?? null;
              const piItem = row.rawProjectItem ?? null;
              const key = row.virtualId ?? row.id;
              const isIgnored = Boolean(row.ignored);

              // 1. Balance Reconciliation Banner Row
              if (regTx && isBalanceReconciliation(regTx)) {
                const isRevenue = regTx.type === 'revenue';
                return (
                  <div
                    key={key}
                    className={cn(
                      'rounded-2xl px-4 py-2.5 flex items-center justify-center gap-2 text-xs',
                      isRevenue ? 'bg-[#E7F8F0] text-[#064E3B]' : 'bg-[#FFEBEF] text-[#881337]',
                    )}
                  >
                    <span className="font-bold">Balance Reconciliation</span>
                    <span className={cn('font-semibold tabular-nums', isRevenue ? 'text-emerald-800' : 'text-rose-800')}>
                      {isRevenue ? '+' : '−'}{formatCurrency(regTx.amount, regTx.currency)}
                    </span>
                  </div>
                );
              }

              // 2. Neutral Transfer Row
              if (regTx && isNeutralTransfer(regTx, accountById)) {
                const routeLabel = formatTransferAccounts(regTx, accountById);
                const hasCustomDesc = regTx.description && regTx.description !== routeLabel;
                return (
                  <div
                    key={key}
                    className={cn(
                      'group rounded-2xl bg-white/75 hover:bg-white px-4 py-2.5 transition-colors duration-150 flex items-center justify-between gap-3',
                      isIgnored && 'opacity-50',
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 text-xs text-muted-foreground">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-medium text-foreground text-sm truncate">{routeLabel}</span>
                      {hasCustomDesc && <span className="truncate">· {regTx.description}</span>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[15px] font-semibold tabular-nums text-foreground/85">
                        {formatCurrency(regTx.amount, regTx.currency)}
                      </span>
                      <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onEditTx(regTx)}
                          title="Edit transfer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="text-rose-700 hover:bg-[#FFEBEF] hover:text-rose-800"
                          onClick={() => onDeleteTx(regTx)}
                          title="Delete transfer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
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
                <div
                  key={key}
                  onClick={(e) => {
                    if (!regTx || selectableIndex === -1) return;
                    const target = e.target as HTMLElement;
                    if (target.closest('button, input, [role="button"], [data-radix-collection-item]')) return;
                    onRowSelect(e, regTx.id, selectableIndex, false);
                  }}
                  className={cn(
                    'group rounded-2xl px-4 py-3 transition-colors duration-150 flex flex-col gap-1.5',
                    regTx ? 'select-none cursor-pointer' : '',
                    getExpenseRowStatusClasses({
                      paid: rowPaid,
                      date: row.date,
                      ignored: isIgnored,
                      justSettled: settledIds.has(regTx?.id ?? piItem?.id ?? key),
                    }),
                    isIgnored && 'opacity-45 grayscale-[0.6]',
                    isSelected
                      ? 'bg-[#E8F4FD] ring-1 ring-sky-700/25'
                      : regTx?.needsReview
                        ? 'bg-[#FEF5E4] hover:bg-[#FDEBC8]/75'
                        : 'bg-white/85 hover:bg-white',
                  )}
                >
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    {/* Left: Multi-select checkbox (progressive) + PaidToggle + Title */}
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {regTx && selectableIndex !== -1 ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={cn(
                            'flex items-center justify-center w-5 transition-opacity duration-150 shrink-0',
                            hasActiveSelection || isSelected
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                          )}
                        >
                          <Checkbox
                            checked={isSelected}
                            onClick={(e) => onRowSelect(e, regTx.id, selectableIndex, true)}
                            aria-label={`Select ${regTx.description}`}
                          />
                        </div>
                      ) : selectableIndexById.size > 0 ? (
                        <div className="w-5 shrink-0" aria-hidden="true" />
                      ) : null}

                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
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
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <ExpenseDescription
                            description={row.description}
                            originalDescription={regTx?.originalDescription ?? piItem?.originalDescription}
                            paid={rowPaid}
                            ignored={isIgnored}
                            className="text-[15px] font-medium"
                          />
                          {isIgnored && <EyeOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                          {regTx?.needsReview && (
                            !regTx.paid ? (
                              <span title="Planned transaction overdue (7+ days unpaid)" className="inline-flex shrink-0">
                                <CalendarClock className="h-3.5 w-3.5 text-amber-700" />
                              </span>
                            ) : regTx.source === 'email' ? (
                              <span title="Scraped from email receipt — needs confirmation" className="inline-flex shrink-0">
                                <Mail className="h-3.5 w-3.5 text-amber-700" />
                              </span>
                            ) : (
                              <span title="Needs verification" className="inline-flex shrink-0">
                                <Tag className="h-3.5 w-3.5 text-amber-700" />
                              </span>
                            )
                          )}
                          {row.isRecurring && (
                            <span title="Recurring occurrence" className="inline-flex shrink-0">
                              <Repeat className="h-3.5 w-3.5 text-muted-foreground" />
                            </span>
                          )}
                          {regTx?.recurringId && (
                            <span
                              title={`Linked to recurring: ${recurringById.get(regTx.recurringId)?.description ?? 'Recurring'}${regTx.originalDescription ? ` (from "${regTx.originalDescription}")` : ''}`}
                              className="inline-flex shrink-0"
                            >
                              <Repeat className="h-3.5 w-3.5 text-foreground/65" />
                            </span>
                          )}
                          {(regTx || piItem || hasProject) && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'inline-flex items-center gap-1 min-w-0 shrink',
                                !hasProject &&
                                  (regTx || piItem) &&
                                  !isIgnored &&
                                  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150',
                                !hasProject && isIgnored && 'hidden',
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className="text-[13px] text-muted-foreground/45 select-none shrink-0"
                              >
                                /
                              </span>
                              {regTx ? (
                                <ProjectCell
                                  triggerVariant="soft"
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
                              ) : piItem ? (
                                <ProjectCell
                                  triggerVariant="soft"
                                  projectId={piItem.projectId}
                                  estimateBudgetId={piItem.parentEstimateId}
                                  projects={projects}
                                  projectItems={projectItems}
                                  onSelect={(projId, estId) => onProjectItemProjectSelect(piItem, projId, estId)}
                                  onCreateProject={onCreateProject}
                                  disabled={piItem.ignored}
                                />
                              ) : (
                                <ProjectCell
                                  triggerVariant="soft"
                                  projectId={row.projectId}
                                  estimateBudgetId={row.parentEstimateId}
                                  projects={projects}
                                  projectItems={projectItems}
                                  onSelect={() => {}}
                                  disabled
                                />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Center-right: Metadata Pills (assigned at rest, empty triggers on hover) + Account + Amount + Actions */}
                    <div
                      className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0 ml-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Category Pill — right-aligned */}
                      <div
                        className={cn(
                          'flex items-center justify-end shrink-0',
                          (regTx || piItem) &&
                            !hasCategory &&
                            'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150',
                        )}
                      >
                        {regTx ? (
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
                        ) : piItem ? (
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
                        ) : hasCategory ? (
                          <CategoryCell category={row.category} onSelect={() => {}} disabled />
                        ) : null}
                      </div>

                      {/* Quiet Account / Route Cell — fixed centered column so categories stay right-aligned */}
                      <div
                        className={cn(
                          'flex items-center justify-center sm:w-[110px] shrink-0',
                          (regTx || piItem) && !(regTx?.accountId ?? piItem?.accountId) && row.type !== 'transfer' && row.type !== 'investment'
                            ? 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100 transition-opacity duration-150'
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
                          className="max-w-full"
                        />
                      </div>

                      {/* Tabular Amount */}
                      <span className="text-[15px] tabular-nums whitespace-nowrap min-w-[88px] sm:min-w-[92px] text-right">
                        <span className={getExpenseAmountClasses({ paid: rowPaid, ignored: isIgnored, colorClass: amountColor })}>
                          {prefix}{formatCurrency(row.amount, row.currency)}
                        </span>
                      </span>

                      {/* Actions (Confirm visible at rest when needsReview; secondary actions on hover) */}
                      <div className="flex items-center gap-0.5 shrink-0">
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
                            <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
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
                          <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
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
                    </div>
                  </div>

                  {/* Smart Match Pastel Sub-Strips */}
                  {hasBanners && regTx && (
                    <div className="pl-7 flex flex-wrap gap-1.5">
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
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
