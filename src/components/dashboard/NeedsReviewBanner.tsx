import {
  Info, Mail, Smartphone, Check, CheckCheck, Pencil, Trash2, Repeat, GitMerge, CalendarClock,
} from 'lucide-react';
import { formatCurrency } from '@/lib/currency-service';
import { cn, formatDisplayDate } from '@/lib/utils';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import type { Account, Project, ProjectItem, RecurringTransaction, Transaction } from '@/lib/types';
import type { FutureMatchCandidate, RecurringOccurrenceMatchCandidate } from '@/lib/future-matcher';
import type { ProjectItemMatch, ProjectSuggestion } from '@/lib/project-matcher';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { ProjectCell } from '@/components/transactions/ProjectCell';
import { FutureMatchBanner, RecurringMatchBanner } from '@/components/transactions/FutureMatchBanner';
import { ProjectItemMatchBanner } from '@/components/transactions/ProjectItemMatchBanner';
import { ProjectSuggestionBanner } from '@/components/transactions/ProjectSuggestionBanner';

interface NeedsReviewBannerProps {
  transactions: Transaction[];
  accountById: Map<string, Account>;
  recurringById: Map<string, RecurringTransaction>;
  projects: Project[];
  projectItems: ProjectItem[];
  existingCategories: string[];
  hasMergeCandidates: boolean;
  futureMatchByTxId: Map<string, FutureMatchCandidate>;
  recurringMatchByTxId: Map<string, RecurringOccurrenceMatchCandidate>;
  projectItemMatchByTxId: Map<string, ProjectItemMatch>;
  projectSuggestionByTxId: Map<string, ProjectSuggestion>;
  onConfirm: (id: string) => void;
  onConfirmAll: () => void;
  onCategorySelect: (tx: Transaction, category: string | undefined) => void;
  onLinkToProject: (tx: Transaction, projectId: string, projectName: string, estimateBudgetId?: string) => void;
  onProjectSelect: (tx: Transaction, projectId: string | undefined, estimateBudgetId?: string | undefined) => void;
  onCreateProject: (name: string) => string | void;
  onOpenMergeFuture: (tx: Transaction, initialFutureId?: string) => void;
  onDismissFutureMatch: (txId: string) => void;
  onOpenLinkRecurring: (tx: Transaction, initialRuleId?: string) => void;
  onDismissRecurringMatch: (txId: string) => void;
  onMergeProjectItem: (tx: Transaction, match: ProjectItemMatch) => void;
  onDismissProjectItemMatch: (txId: string) => void;
  onApplyProjectSuggestion: (tx: Transaction, projectId: string, estimateBudgetId?: string) => void;
  onDismissProjectSuggestion: (txId: string) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

export function NeedsReviewBanner({
  transactions,
  accountById,
  recurringById,
  projects,
  projectItems,
  existingCategories,
  hasMergeCandidates,
  futureMatchByTxId,
  recurringMatchByTxId,
  projectItemMatchByTxId,
  projectSuggestionByTxId,
  onConfirm,
  onConfirmAll,
  onCategorySelect,
  onLinkToProject,
  onProjectSelect,
  onCreateProject,
  onOpenMergeFuture,
  onDismissFutureMatch,
  onOpenLinkRecurring,
  onDismissRecurringMatch,
  onMergeProjectItem,
  onDismissProjectItemMatch,
  onApplyProjectSuggestion,
  onDismissProjectSuggestion,
  onEdit,
  onDelete,
}: NeedsReviewBannerProps) {
  if (transactions.length === 0) return null;

  return (
    <section
      aria-label="Transactions needing review"
      className="rounded-3xl bg-amber-50/90 p-6 sm:p-7 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            Needs Review
          </h2>
          <span className="inline-flex items-center justify-center rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums">
            {transactions.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {transactions.length > 1 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={onConfirmAll}
              className="h-8 gap-1.5 bg-white/90 hover:bg-white text-foreground text-xs"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
              Confirm All
            </Button>
          )}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-foreground/70 hover:text-foreground hover:bg-white/70"
                title="What appears here?"
                aria-label="About unverified transactions"
              >
                <Info className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-4 text-xs space-y-2.5">
              <p className="font-semibold text-foreground text-[13px]">What needs verification?</p>
              <ul className="space-y-1.5 text-muted-foreground list-disc pl-4 leading-relaxed">
                <li>
                  <span className="text-foreground font-medium">Email receipts</span> scraped automatically and waiting for confirmation.
                </li>
                <li>
                  <span className="text-foreground font-medium">Mobile / Todoist imports</span> waiting for review.
                </li>
                <li>
                  <span className="text-foreground font-medium">Recurring matches</span> auto-linked during sync.
                </li>
                <li>
                  <span className="text-foreground font-medium">Future &amp; duplicate matches</span> near a planned or recent paid transaction.
                </li>
                <li>
                  <span className="text-foreground font-medium">Overdue planned items</span> unpaid for 7+ days.
                </li>
              </ul>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="space-y-2">
        {transactions.map(tx => {
          const futureMatch = futureMatchByTxId.get(tx.id);
          const recurringMatch = recurringMatchByTxId.get(tx.id);
          const projectItemMatch = projectItemMatchByTxId.get(tx.id);
          const projectSuggestion = projectSuggestionByTxId.get(tx.id);
          const eff = getEffectiveCashflowType(tx, accountById);
          const amountColor =
            eff === 'revenue'
              ? 'text-emerald-700'
              : eff === 'investment'
                ? 'text-amber-800'
                : eff === null
                  ? 'text-muted-foreground'
                  : 'text-foreground';
          const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';

          return (
            <div
              key={tx.id}
              className="group rounded-2xl bg-white/88 hover:bg-white px-4 py-3 transition-colors flex flex-col gap-2"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span className="mt-1 shrink-0">
                    {!tx.paid ? (
                      <span title="Planned transaction overdue (7+ days unpaid)">
                        <CalendarClock className="h-4 w-4 text-amber-700" />
                      </span>
                    ) : tx.source === 'email' ? (
                      <span title="Scraped from email receipt — needs confirmation">
                        <Mail className="h-4 w-4 text-amber-700" />
                      </span>
                    ) : (
                      <span title="Imported from Todoist/mobile — needs verification">
                        <Smartphone className="h-4 w-4 text-amber-700" />
                      </span>
                    )}
                  </span>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {tx.recurringId && (
                        <span title={`Matched recurring: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'}`}>
                          <Repeat className="h-3.5 w-3.5 text-foreground/70 shrink-0" />
                        </span>
                      )}
                      <span className="text-[15px] font-medium text-foreground truncate">{tx.description}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-foreground/65 tabular-nums">
                      <span>{formatDisplayDate(tx.date)}</span>
                      {!tx.paid && (
                        <span className="font-medium text-amber-800">· Overdue unpaid</span>
                      )}
                      {tx.recurringId && (
                        <span className="truncate">
                          · Recurring{tx.originalDescription ? ` (from "${tx.originalDescription}")` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline pills + amount + actions */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0 ml-auto">
                  <CategoryCell
                    category={tx.category}
                    projectId={tx.projectId}
                    estimateBudgetId={tx.estimateBudgetId}
                    description={tx.description}
                    onSelect={(cat) => onCategorySelect(tx, cat)}
                    onLinkToProject={(projId, catName, estId) => onLinkToProject(tx, projId, catName, estId)}
                    existingCategories={existingCategories}
                    suppressToast
                  />

                  {tx.projectId && (
                    <ProjectCell
                      projectId={tx.projectId}
                      estimateBudgetId={tx.estimateBudgetId}
                      projects={projects}
                      projectItems={projectItems}
                      onSelect={(projId, estId) => onProjectSelect(tx, projId, estId)}
                      onCreateProject={onCreateProject}
                    />
                  )}

                  <span className={cn('text-[15px] font-semibold tabular-nums whitespace-nowrap min-w-[84px] text-right', amountColor)}>
                    {prefix}{formatCurrency(tx.amount, tx.currency)}
                  </span>

                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="secondary"
                      size="icon-sm"
                      className="h-8 w-8 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800"
                      onClick={() => onConfirm(tx.id)}
                      title={!tx.paid ? 'Mark as paid & confirm' : 'Confirm transaction'}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className={cn('h-8 w-8', tx.recurringId ? 'text-foreground' : 'text-muted-foreground')}
                        onClick={() => onOpenLinkRecurring(tx)}
                        title={tx.recurringId ? `Linked to: ${recurringById.get(tx.recurringId)?.description ?? 'Recurring'}` : 'Make recurring or link'}
                      >
                        <Repeat className="h-3.5 w-3.5" />
                      </Button>
                      {hasMergeCandidates && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className={cn('h-8 w-8', futureMatch ? 'text-sky-700' : 'text-muted-foreground')}
                          onClick={() => onOpenMergeFuture(tx, futureMatch?.transaction.id)}
                          title={futureMatch ? `Merge with "${futureMatch.transaction.description}"` : 'Merge with planned transaction'}
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => onEdit(tx)}
                        title="Edit transaction"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 text-rose-700 hover:text-rose-800 hover:bg-rose-50"
                        onClick={() => onDelete(tx)}
                        title="Delete transaction"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {(futureMatch || recurringMatch || projectItemMatch || projectSuggestion) && (
                <div className="pl-6 flex flex-wrap gap-1.5">
                  {futureMatch && (
                    <FutureMatchBanner
                      match={futureMatch}
                      onMerge={() => onOpenMergeFuture(tx, futureMatch.transaction.id)}
                      onDismiss={() => onDismissFutureMatch(tx.id)}
                    />
                  )}
                  {recurringMatch && (
                    <RecurringMatchBanner
                      match={recurringMatch}
                      onLink={() => onOpenLinkRecurring(tx, recurringMatch.recurring.id)}
                      onDismiss={() => onDismissRecurringMatch(tx.id)}
                    />
                  )}
                  {projectItemMatch && (
                    <ProjectItemMatchBanner
                      match={projectItemMatch}
                      onMerge={() => onMergeProjectItem(tx, projectItemMatch)}
                      onDismiss={() => onDismissProjectItemMatch(tx.id)}
                    />
                  )}
                  {projectSuggestion && (
                    <ProjectSuggestionBanner
                      suggestion={projectSuggestion}
                      onApply={(projectId, estimateBudgetId) =>
                        onApplyProjectSuggestion(tx, projectId, estimateBudgetId)
                      }
                      onDismiss={() => onDismissProjectSuggestion(tx.id)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
