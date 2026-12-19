import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { formatCurrencyLabel } from '@/lib/currency-service';
import { getTodayIsoDate } from '@/lib/expense-status';
import { cn } from '@/lib/utils';
import {
  analyzeTransactionReview,
  REVIEW_GROUP_META,
  sortByReviewUrgency,
  type ReviewDecisionGroup,
  type ReviewLayout,
  type ReviewRulesConfig,
} from '@/lib/review-reasons';
import type {
  Account,
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';
import type {
  FutureMatchCandidate,
  RecurringOccurrenceMatchCandidate,
} from '@/lib/future-matcher';
import type { ProjectItemMatch, ProjectSuggestion } from '@/lib/project-matcher';
import { Button } from '@/components/ui/button';
import { NeedsReviewHeaderActions } from '@/components/transactions/NeedsReviewControls';
import { NeedsReviewRow, type AnalyzedReviewEntry } from '@/components/transactions/NeedsReviewRow';

export interface NeedsReviewQueueProps {
  transactions: Transaction[];
  accounts: Account[];
  accountById: Map<string, Account>;
  projects: Project[];
  projectItems: ProjectItem[];
  recurringById: Map<string, RecurringTransaction>;
  existingCategories: string[];
  hasMergeCandidates: boolean;
  reviewLayout: ReviewLayout;
  reviewRules: ReviewRulesConfig;
  /** Visual surface context: 'amber' for Dashboard focal card, 'stone' for Transactions sheet */
  surface?: 'amber' | 'stone';
  /** Render the built-in Needs Review title/count header (true on Dashboard, false inside Transactions header) */
  showHeader?: boolean;
  /** Optional cap on visible rows before vertical scrolling kicks in */
  maxVisibleItems?: number;
  futureMatchByTxId: Map<string, FutureMatchCandidate>;
  recurringMatchByTxId: Map<string, RecurringOccurrenceMatchCandidate>;
  projectItemMatchByTxId: Map<string, ProjectItemMatch>;
  projectSuggestionByTxId: Map<string, ProjectSuggestion>;
  onConfirm: (id: string, positive?: boolean) => void;
  onConfirmReady: (ids: string[]) => void;
  onConfirmWithAmount: (tx: Transaction, amount: number, description?: string, currency?: Currency, positive?: boolean) => void;
  onAccountSelect: (tx: Transaction, accountId: string | undefined, autoConfirm?: boolean) => void;
  onCategorySelect: (tx: Transaction, category: string | undefined) => void;
  onLinkToProject: (tx: Transaction, projectId: string, projectName: string, estimateBudgetId?: string) => void;
  onAssignProject: (tx: Transaction, projectId: string, estimateBudgetId?: string, autoConfirm?: boolean) => void;
  onCreateProject?: (name: string) => string | void;
  onOpenMergeFuture: (tx: Transaction, initialFutureId?: string) => void;
  onDismissFutureMatch: (txId: string, autoConfirm?: boolean) => void;
  onOpenLinkRecurring: (tx: Transaction, initialRuleId?: string) => void;
  onDismissRecurringMatch: (txId: string, autoConfirm?: boolean) => void;
  onMergeProjectItem: (tx: Transaction, match: ProjectItemMatch) => void;
  onDismissProjectItemMatch: (txId: string, autoConfirm?: boolean) => void;
  onDismissProjectSuggestion: (txId: string, autoConfirm?: boolean) => void;
  onDidNotPay: (tx: Transaction) => void;
  onDefer: (tx: Transaction, nextDate: string) => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

const BASE_MIN_AMOUNT_COL_REM = 3.8;
let sessionMaxAmountColRem = BASE_MIN_AMOUNT_COL_REM;

function computeRequiredAmountColRem(entries: AnalyzedReviewEntry[]): number {
  let maxRem = BASE_MIN_AMOUNT_COL_REM;
  for (const { tx, analysis } of entries) {
    const digits = Math.max(5, Math.abs(tx.amount).toFixed(2).replace('.', '').length);
    const labelLen = formatCurrencyLabel(tx.currency).length;
    const isAmountCheck =
      analysis.primaryReason === 'siri_amount' || analysis.primaryReason === 'missing_amount';
    // Tight fit: sign + space + dot (~0.95rem) + currency label (~0.52rem/char) + digits (~0.49rem/digit)
    const editableBonus = isAmountCheck ? 0.75 : 0;
    const needed = 0.95 + labelLen * 0.52 + digits * 0.49 + editableBonus;
    if (needed > maxRem) maxRem = needed;
  }
  if (maxRem > sessionMaxAmountColRem) {
    sessionMaxAmountColRem = maxRem;
  }
  return sessionMaxAmountColRem;
}

export function NeedsReviewQueue({
  transactions,
  accounts,
  accountById,
  projects,
  projectItems,
  recurringById,
  existingCategories,
  hasMergeCandidates,
  reviewLayout,
  reviewRules,
  surface = 'amber',
  showHeader = true,
  maxVisibleItems,
  futureMatchByTxId,
  recurringMatchByTxId,
  projectItemMatchByTxId,
  projectSuggestionByTxId,
  onConfirm,
  onConfirmReady,
  onConfirmWithAmount,
  onAccountSelect,
  onCategorySelect,
  onLinkToProject,
  onAssignProject,
  onCreateProject,
  onOpenMergeFuture,
  onDismissFutureMatch,
  onOpenLinkRecurring,
  onDismissRecurringMatch,
  onMergeProjectItem,
  onDismissProjectItemMatch,
  onDismissProjectSuggestion,
  onDidNotPay,
  onDefer,
  onEdit,
  onDelete,
}: NeedsReviewQueueProps) {
  const {
    reviewSecondaryActionPlacement,
    reviewPrimaryButtonStyle,
    reviewPrimaryButtonIcon,
  } = useData();
  const today = getTodayIsoDate();
  const hasAccounts = accounts.length > 0;

  const analyzedRows = useMemo<AnalyzedReviewEntry[]>(() => {
    const items = transactions.map((tx) => {
      const futureMatch = futureMatchByTxId.get(tx.id);
      const recurringMatch = recurringMatchByTxId.get(tx.id);
      const projectItemMatch = projectItemMatchByTxId.get(tx.id);
      const projectSuggestion = projectSuggestionByTxId.get(tx.id);
      const analysis = analyzeTransactionReview({
        tx,
        today,
        hasAccounts,
        rules: reviewRules,
        accountById,
        recurringById,
        futureMatch,
        recurringMatch,
        projectItemMatch,
        projectSuggestion,
      });
      return {
        tx,
        analysis,
        futureMatch,
        recurringMatch,
        projectItemMatch,
        projectSuggestion,
      };
    });
    return sortByReviewUrgency(items);
  }, [
    transactions,
    today,
    hasAccounts,
    reviewRules,
    accountById,
    recurringById,
    futureMatchByTxId,
    recurringMatchByTxId,
    projectItemMatchByTxId,
    projectSuggestionByTxId,
  ]);

  const groupedSections = useMemo(() => {
    const map = new Map<ReviewDecisionGroup, AnalyzedReviewEntry[]>();
    for (const entry of analyzedRows) {
      const list = map.get(entry.analysis.group) ?? [];
      list.push(entry);
      map.set(entry.analysis.group, list);
    }
    return Array.from(map.entries())
      .map(([group, items]) => ({
        group,
        meta: REVIEW_GROUP_META[group],
        items,
      }))
      .sort((a, b) => a.meta.order - b.meta.order);
  }, [analyzedRows]);

  const amountColWidthRem = useMemo(
    () => computeRequiredAmountColRem(analyzedRows),
    [analyzedRows],
  );

  const shouldCapHeight = typeof maxVisibleItems === 'number' && maxVisibleItems > 0 && analyzedRows.length > maxVisibleItems;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollContentRef = useRef<HTMLDivElement>(null);
  const [scrollMaxHeight, setScrollMaxHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!shouldCapHeight || !maxVisibleItems) {
      setScrollMaxHeight(null);
      return;
    }

    const measure = () => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const rows = container.querySelectorAll('ul > li');
      if (rows.length <= maxVisibleItems) {
        setScrollMaxHeight(null);
        return;
      }
      const cutoff = rows[maxVisibleItems - 1];
      const containerRect = container.getBoundingClientRect();
      const cutoffRect = cutoff.getBoundingClientRect();
      const nextHeight = Math.ceil(cutoffRect.bottom - containerRect.top + container.scrollTop);
      if (nextHeight > 0) {
        setScrollMaxHeight((prev) => (prev === nextHeight ? prev : nextHeight));
      }
    };

    measure();

    const content = scrollContentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [shouldCapHeight, maxVisibleItems, analyzedRows, reviewLayout]);

  if (analyzedRows.length === 0) return null;

  const readyIds = analyzedRows.filter((r) => !r.analysis.blocksBulkConfirm).map((r) => r.tx.id);
  const showBulkConfirm = analyzedRows.length > 1 && readyIds.length > 0;
  const isGrouped = reviewLayout === 'grouped';

  const dividerClass = surface === 'amber' ? 'divide-amber-900/[0.08]' : 'divide-border/45';

  const renderRow = (entry: AnalyzedReviewEntry) => (
    <NeedsReviewRow
      key={entry.tx.id}
      entry={entry}
      surface={surface}
      secondaryActionPlacement={reviewSecondaryActionPlacement}
      primaryButtonStyle={reviewPrimaryButtonStyle}
      primaryButtonIcon={reviewPrimaryButtonIcon}
      amountColWidthRem={amountColWidthRem}
      accounts={accounts}
      accountById={accountById}
      projects={projects}
      projectItems={projectItems}
      recurringById={recurringById}
      existingCategories={existingCategories}
      hasMergeCandidates={hasMergeCandidates}
      onConfirm={onConfirm}
      onConfirmWithAmount={onConfirmWithAmount}
      onAccountSelect={onAccountSelect}
      onCategorySelect={onCategorySelect}
      onLinkToProject={onLinkToProject}
      onAssignProject={onAssignProject}
      onCreateProject={onCreateProject}
      onOpenMergeFuture={onOpenMergeFuture}
      onDismissFutureMatch={onDismissFutureMatch}
      onOpenLinkRecurring={onOpenLinkRecurring}
      onDismissRecurringMatch={onDismissRecurringMatch}
      onMergeProjectItem={onMergeProjectItem}
      onDismissProjectItemMatch={onDismissProjectItemMatch}
      onDismissProjectSuggestion={onDismissProjectSuggestion}
      onDidNotPay={onDidNotPay}
      onDefer={onDefer}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );

  const rawListContent = isGrouped ? (
    <div className="space-y-4">
      {groupedSections.map(({ group, meta, items }) => (
        <div key={group} className="space-y-1">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full shrink-0', meta.accentDot)} />
            <h3 className="text-xs font-semibold text-foreground/80">
              {meta.title}
            </h3>
            <span className="text-xs font-medium text-foreground/65 tabular-nums">
              {items.length}
            </span>
          </div>
          <ul className={cn('divide-y', dividerClass)}>
            {items.map(renderRow)}
          </ul>
        </div>
      ))}
    </div>
  ) : (
    <ul className={cn('divide-y', dividerClass)}>
      {analyzedRows.map(renderRow)}
    </ul>
  );

  const listContent = shouldCapHeight ? (
    <div
      ref={scrollContainerRef}
      className="overflow-y-auto overscroll-contain -mx-2 px-2"
      style={scrollMaxHeight ? { maxHeight: `${scrollMaxHeight}px` } : undefined}
    >
      <div ref={scrollContentRef}>
        {rawListContent}
      </div>
    </div>
  ) : (
    rawListContent
  );

  if (!showHeader) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-end gap-2">
          {showBulkConfirm && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onConfirmReady(readyIds)}
              className="h-7 gap-1.5 bg-white hover:bg-accent text-foreground text-xs tabular-nums"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
              {readyIds.length === analyzedRows.length
                ? `Confirm all (${readyIds.length})`
                : `Confirm ${readyIds.length} ready`}
            </Button>
          )}
          <NeedsReviewHeaderActions surface={surface} />
        </div>
        {listContent}
      </div>
    );
  }

  return (
    <section
      aria-label="Transactions needing review"
      className={cn(
        'rounded-3xl p-5 sm:p-6 space-y-4',
        surface === 'amber' ? 'bg-[#FEF6D8]' : 'bg-card',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            Needs Review
          </h2>
          <span className="inline-flex items-center justify-center rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-semibold text-white tabular-nums">
            {analyzedRows.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {showBulkConfirm && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onConfirmReady(readyIds)}
              className="h-7 gap-1.5 bg-white/90 hover:bg-white text-foreground text-xs tabular-nums"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
              {readyIds.length === analyzedRows.length
                ? `Confirm all (${readyIds.length})`
                : `Confirm ${readyIds.length} ready`}
            </Button>
          )}
          <NeedsReviewHeaderActions surface={surface} />
        </div>
      </div>

      {listContent}
    </section>
  );
}
