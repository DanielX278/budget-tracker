import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Link2,
  Mic,
  Pencil,
  Repeat,
} from 'lucide-react';
import { formatCurrency, formatCurrencyLabel } from '@/lib/currency-service';
import { getEffectiveCashflowType } from '@/lib/transfer-utils';
import { cn, formatDisplayDate } from '@/lib/utils';
import type {
  ReviewAnalysis,
  ReviewPrimaryButtonIcon,
  ReviewPrimaryButtonStyle,
  ReviewSecondaryActionPlacement,
} from '@/lib/review-reasons';
import {
  COMMON_CURRENCIES,
  CURRENCY_NAMES,
  SUPPORTED_CURRENCIES,
  type Account,
  type Currency,
  type Project,
  type ProjectItem,
  type RecurringTransaction,
  type Transaction,
} from '@/lib/types';
import type {
  FutureMatchCandidate,
  RecurringOccurrenceMatchCandidate,
} from '@/lib/future-matcher';
import type { ProjectItemMatch, ProjectSuggestion } from '@/lib/project-matcher';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CategoryCell } from '@/components/transactions/CategoryCell';
import { TypeAccountCell } from '@/components/transactions/TypeAccountCell';
import { ProjectPickerList } from '@/components/transactions/ProjectPickerList';

function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

function addMonthsISO(baseISO: string, months: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().split('T')[0];
}

function matchCurrencyQuery(query: string, profileCurrencies: Currency[]): Currency | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  if (q === '€') return 'EUR';
  if (q === '$') return 'USD';
  if (q === '£') return 'GBP';
  if (q === '¥') return 'JPY';

  const ordered = [
    ...profileCurrencies,
    ...SUPPORTED_CURRENCIES.filter((c) => !profileCurrencies.includes(c)),
  ];

  const exact = ordered.find((c) => c.toLowerCase() === q);
  if (exact) return exact;

  const codePrefix = ordered.find((c) => c.toLowerCase().startsWith(q));
  if (codePrefix) return codePrefix;

  const namePrefix = ordered.find((c) => CURRENCY_NAMES[c].toLowerCase().startsWith(q));
  if (namePrefix) return namePrefix;

  const nameContains = ordered.find((c) => CURRENCY_NAMES[c].toLowerCase().includes(q));
  if (nameContains) return nameContains;

  return null;
}

export interface AnalyzedReviewEntry {
  tx: Transaction;
  analysis: ReviewAnalysis;
  futureMatch?: FutureMatchCandidate;
  recurringMatch?: RecurringOccurrenceMatchCandidate;
  projectItemMatch?: ProjectItemMatch;
  projectSuggestion?: ProjectSuggestion;
}

function truncate(text: string, maxLen = 22): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function hasOtherCriticalReasons(analysis: ReviewAnalysis): boolean {
  const remaining = analysis.reasons.slice(1);
  return remaining.some(
    (r) =>
      r === 'missing_amount' ||
      r === 'siri_amount' ||
      r === 'overdue_unpaid' ||
      r === 'future_match' ||
      r === 'project_item_match' ||
      r === 'recurring_match' ||
      r === 'project_suggestion',
  );
}

function ConfirmButtonIcon({ morph }: { morph: boolean }) {
  if (!morph) {
    return <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-3.5 w-[0.55em] shrink-0 items-center justify-center transition-[width,margin] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none group-hover/confirm:w-3.5 group-hover/confirm:ml-1 group-focus-visible/confirm:w-3.5 group-focus-visible/confirm:ml-1"
    >
      <span className="leading-none transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none opacity-100 scale-100 rotate-0 group-hover/confirm:opacity-0 group-hover/confirm:scale-50 group-hover/confirm:-rotate-45 group-focus-visible/confirm:opacity-0 group-focus-visible/confirm:scale-50 group-focus-visible/confirm:-rotate-45">
        ?
      </span>
      <Check className="absolute inset-0 h-3.5 w-3.5 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none opacity-0 scale-50 rotate-45 group-hover/confirm:opacity-100 group-hover/confirm:scale-100 group-hover/confirm:rotate-0 group-focus-visible/confirm:opacity-100 group-focus-visible/confirm:scale-100 group-focus-visible/confirm:rotate-0" />
    </span>
  );
}

export interface ReviewRowProps {
  entry: AnalyzedReviewEntry;
  surface: 'amber' | 'stone';
  /** Where grey secondary actions (Skip, Defer, Split, Other) appear */
  secondaryActionPlacement?: ReviewSecondaryActionPlacement;
  /** Visual style for the green confirm button */
  primaryButtonStyle?: ReviewPrimaryButtonStyle;
  /** Icon behavior for the green confirm button */
  primaryButtonIcon?: ReviewPrimaryButtonIcon;
  /** Fixed right-aligned amount column width (rem) used in the 'amount-left' layout */
  amountColWidthRem?: number;
  /** Render as a non-interactive documentation preview (omits overflow menu & hover highlight) */
  preview?: boolean;
  accounts: Account[];
  accountById: Map<string, Account>;
  projects: Project[];
  projectItems: ProjectItem[];
  recurringById: Map<string, RecurringTransaction>;
  existingCategories: string[];
  hasMergeCandidates: boolean;
  onConfirm: (id: string, positive?: boolean) => void;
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

export function NeedsReviewRow({
  entry,
  surface,
  secondaryActionPlacement = 'left-hover',
  primaryButtonStyle = 'tinted',
  primaryButtonIcon = 'check',
  amountColWidthRem = 5.0,
  preview = false,
  accounts,
  accountById,
  projects,
  projectItems,
  recurringById,
  existingCategories,
  onConfirm,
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
}: ReviewRowProps) {
  const { tx, analysis, futureMatch, recurringMatch, projectItemMatch, projectSuggestion } = entry;
  const primary = analysis.primaryReason;

  const isAmountCheckRow = primary === 'siri_amount' || primary === 'missing_amount';
  const isSiriRow = tx.source === 'siri' || primary === 'siri_amount';
  const todayISO = new Date().toISOString().split('T')[0];
  const [editingDueAmount, setEditingDueAmount] = useState(false);
  const [deferOpen, setDeferOpen] = useState(false);
  const [deferDateDraft, setDeferDateDraft] = useState(() => addDaysISO(todayISO, 7));
  const [amountDraft, setAmountDraft] = useState(() => (tx.amount > 0 ? tx.amount.toFixed(2) : ''));
  const [currencyDraft, setCurrencyDraft] = useState<Currency>(tx.currency);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [showAllCurrencies, setShowAllCurrencies] = useState(false);
  const [currencyTypeahead, setCurrencyTypeahead] = useState('');
  const [nameDraft, setNameDraft] = useState(tx.description);
  const [editingName, setEditingName] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const currencyCloseTimerRef = useRef<number | null>(null);
  const currencyTypeaheadTimerRef = useRef<number | null>(null);
  const currencyOpenSourceRef = useRef<'hover' | 'keyboard' | 'click'>('hover');

  useEffect(() => {
    setAmountDraft(tx.amount > 0 ? tx.amount.toFixed(2) : '');
  }, [tx.amount]);

  useEffect(() => {
    setCurrencyDraft(tx.currency);
  }, [tx.currency]);

  useEffect(() => {
    setNameDraft(tx.description);
  }, [tx.description]);

  useEffect(() => {
    return () => {
      if (currencyCloseTimerRef.current !== null) {
        window.clearTimeout(currencyCloseTimerRef.current);
      }
      if (currencyTypeaheadTimerRef.current !== null) {
        window.clearTimeout(currencyTypeaheadTimerRef.current);
      }
    };
  }, []);

  const profileCurrencies = useMemo<Currency[]>(() => {
    const seen = new Set<Currency>();
    const list: Currency[] = [];
    for (const acc of accounts) {
      if (!seen.has(acc.currency)) {
        seen.add(acc.currency);
        list.push(acc.currency);
      }
    }
    if (list.length === 0) {
      for (const cur of COMMON_CURRENCIES) {
        if (!seen.has(cur)) {
          seen.add(cur);
          list.push(cur);
        }
      }
    }
    if (!seen.has(currencyDraft)) {
      seen.add(currencyDraft);
      list.unshift(currencyDraft);
    }
    return list;
  }, [accounts, currencyDraft]);

  const otherCurrencies = useMemo<Currency[]>(
    () => SUPPORTED_CURRENCIES.filter((c) => !profileCurrencies.includes(c)),
    [profileCurrencies],
  );

  const openCurrencyMenu = (source: 'hover' | 'keyboard' | 'click' = 'hover') => {
    if (preview) return;
    if (currencyCloseTimerRef.current !== null) {
      window.clearTimeout(currencyCloseTimerRef.current);
      currencyCloseTimerRef.current = null;
    }
    currencyOpenSourceRef.current = source;
    setCurrencyOpen(true);
  };

  const clearCurrencyTypeahead = () => {
    if (currencyTypeaheadTimerRef.current !== null) {
      window.clearTimeout(currencyTypeaheadTimerRef.current);
      currencyTypeaheadTimerRef.current = null;
    }
    setCurrencyTypeahead('');
  };

  const handleCurrencyTypeahead = (key: string) => {
    const candidate = `${currencyTypeahead}${key}`;
    let matched = matchCurrencyQuery(candidate, profileCurrencies);
    let nextBuffer = candidate;

    if (!matched) {
      const singleMatch = matchCurrencyQuery(key, profileCurrencies);
      if (singleMatch) {
        matched = singleMatch;
        nextBuffer = key;
      }
    }

    setCurrencyTypeahead(nextBuffer);
    if (currencyTypeaheadTimerRef.current !== null) {
      window.clearTimeout(currencyTypeaheadTimerRef.current);
    }
    currencyTypeaheadTimerRef.current = window.setTimeout(() => {
      setCurrencyTypeahead('');
      currencyTypeaheadTimerRef.current = null;
    }, 900);

    if (matched) {
      setCurrencyDraft(matched);
      if (!profileCurrencies.includes(matched)) {
        setShowAllCurrencies(true);
      }
    }
  };

  const scheduleCloseCurrencyMenu = () => {
    if (currencyCloseTimerRef.current !== null) {
      window.clearTimeout(currencyCloseTimerRef.current);
    }
    currencyCloseTimerRef.current = window.setTimeout(() => {
      setCurrencyOpen(false);
      setShowAllCurrencies(false);
      clearCurrencyTypeahead();
      currencyCloseTimerRef.current = null;
    }, 150);
  };

  const eff = getEffectiveCashflowType(tx, accountById);
  const amountColor =
    eff === 'revenue'
      ? 'text-emerald-700'
      : eff === 'investment'
        ? 'text-amber-800'
        : eff === null
          ? 'text-foreground/60'
          : 'text-foreground';
  const prefix = eff === 'revenue' ? '+' : eff === null ? '' : '−';

  const parsedDraft = Number.parseFloat(amountDraft.replace(',', '.').trim());
  const isDraftValid = Number.isFinite(parsedDraft) && parsedDraft > 0;
  const roundedDraft = isDraftValid ? Math.round(parsedDraft * 100) / 100 : 0;
  const isDraftChanged = isDraftValid && Math.abs(roundedDraft - tx.amount) > 0.001;
  const isCurrencyChanged = currencyDraft !== tx.currency;
  const trimmedNameDraft = nameDraft.trim();
  const isNameChanged = isSiriRow && trimmedNameDraft.length > 0 && trimmedNameDraft !== tx.description;

  const canAutoConfirmOnResolve = !hasOtherCriticalReasons(analysis);

  // Calm tonal pills — uniform size across primary (emerald/sky) and hover-revealed grey secondary buttons
  const pillBase =
    'inline-flex items-center justify-center gap-1 h-7 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none';
  const morphConfirmIcon = primaryButtonIcon === 'question-morph';
  const emeraldPill = cn(
    pillBase,
    'group/confirm w-[4.35rem] shrink-0 font-semibold',
    morphConfirmIcon && 'flex-row-reverse gap-0',
    primaryButtonStyle === 'outline'
      ? 'bg-transparent border border-emerald-700/60 text-emerald-800 hover:bg-emerald-700/18 hover:border-transparent'
      : 'bg-emerald-700/12 text-emerald-800 hover:bg-emerald-700/20',
  );
  const skyPill = cn(pillBase, 'w-[4.35rem] shrink-0 bg-sky-700/12 text-sky-800 hover:bg-sky-700/20 font-semibold');
  const greyPill = cn(
    pillBase,
    'w-[4.35rem] shrink-0 bg-foreground/[0.08] text-foreground/75 hover:bg-foreground/[0.14] hover:text-foreground font-medium',
  );
  const quietAction = cn(
    pillBase,
    'px-2 text-foreground/65 hover:text-foreground hover:bg-black/[0.05]',
  );

  const isRightInline = secondaryActionPlacement === 'right-inline';
  const isAmountLeft = secondaryActionPlacement === 'amount-left';
  const dueFormId = `review-due-form-${tx.id}`;
  const amountFormId = `review-amount-form-${tx.id}`;

  const renderSecondaryActionButton = (mode: 'left-hover' | 'right-inline' | 'amount-left') => {
    const useGreyPill = mode === 'left-hover' || mode === 'amount-left';
    const btnClass = useGreyPill ? greyPill : quietAction;
    const popoverAlign = mode === 'left-hover' ? 'start' : 'end';
    let buttonNode: React.ReactNode = null;
    let keepVisible = false;

    if (primary === 'overdue_unpaid') {
      if (editingDueAmount) {
        keepVisible = true;
        buttonNode = (
          <button
            type="button"
            onClick={() => {
              setEditingDueAmount(false);
              setAmountDraft(tx.amount > 0 ? tx.amount.toFixed(2) : '');
            }}
            className={btnClass}
          >
            Cancel
          </button>
        );
      } else if (tx.recurringId) {
        buttonNode = (
          <button
            type="button"
            onClick={() => onDidNotPay(tx)}
            className={btnClass}
            aria-label="Skip this occurrence"
            title="Skip this occurrence"
          >
            Skip
          </button>
        );
      } else {
        keepVisible = deferOpen;
        const commitDefer = (nextDate: string) => {
          if (!nextDate) return;
          onDefer(tx, nextDate);
          setDeferOpen(false);
        };
        buttonNode = (
          <Popover
            open={deferOpen}
            onOpenChange={(next) => {
              if (next) setDeferDateDraft(addDaysISO(todayISO, 7));
              setDeferOpen(next);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className={btnClass}
                aria-label="Defer to a new date"
                title="Defer to a new date"
              >
                Defer
              </button>
            </PopoverTrigger>
            <PopoverContent
              align={popoverAlign}
              className="w-64 p-3 space-y-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-xs font-medium text-muted-foreground block">
                Defer to a new date
              </span>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitDefer(deferDateDraft);
                }}
                className="flex items-center gap-1.5"
              >
                <Input
                  type="date"
                  value={deferDateDraft}
                  onChange={(e) => setDeferDateDraft(e.target.value)}
                  className="h-8 text-xs tabular-nums flex-1"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={!deferDateDraft}
                  className="h-8 px-2.5 text-xs shrink-0"
                >
                  Defer
                </Button>
              </form>
              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => commitDefer(addDaysISO(todayISO, 1))}
                  className="rounded-full bg-muted hover:bg-accent px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => commitDefer(addDaysISO(todayISO, 7))}
                  className="rounded-full bg-muted hover:bg-accent px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  +1 week
                </button>
                <button
                  type="button"
                  onClick={() => commitDefer(addMonthsISO(todayISO, 1))}
                  className="rounded-full bg-muted hover:bg-accent px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  +1 month
                </button>
              </div>
            </PopoverContent>
          </Popover>
        );
      }
    } else if (primary === 'future_match' && futureMatch) {
      buttonNode = (
        <button
          type="button"
          onClick={() => onDismissFutureMatch(tx.id, canAutoConfirmOnResolve)}
          className={btnClass}
        >
          Split
        </button>
      );
    } else if (primary === 'project_item_match' && projectItemMatch) {
      buttonNode = (
        <button
          type="button"
          onClick={() => onDismissProjectItemMatch(tx.id, canAutoConfirmOnResolve)}
          className={btnClass}
        >
          Split
        </button>
      );
    } else if (primary === 'recurring_match' && recurringMatch) {
      buttonNode = (
        <button
          type="button"
          onClick={() => onDismissRecurringMatch(tx.id, canAutoConfirmOnResolve)}
          className={btnClass}
        >
          Split
        </button>
      );
    } else if (primary === 'project_suggestion' && projectSuggestion) {
      keepVisible = projectPickerOpen;
      buttonNode = (
        <Popover open={projectPickerOpen} onOpenChange={setProjectPickerOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(btnClass, 'px-1.5 gap-0.5')}
              title="Pick another project or none"
            >
              Other
              <ChevronDown className="h-3 w-3 opacity-65" />
            </button>
          </PopoverTrigger>
          <PopoverContent align={popoverAlign} className="w-64 p-2">
            <ProjectPickerList
              projects={projects}
              projectItems={projectItems}
              selectedProjectId={tx.projectId}
              selectedEstimateId={tx.estimateBudgetId}
              showRemove
              removeLabel="None"
              onRemove={() => {
                onDismissProjectSuggestion(tx.id, canAutoConfirmOnResolve);
                setProjectPickerOpen(false);
              }}
              onSelectProject={(proj) => {
                onAssignProject(tx, proj.id, undefined, canAutoConfirmOnResolve);
                setProjectPickerOpen(false);
              }}
              onSelectEstimate={(proj, est) => {
                onAssignProject(tx, proj.id, est.id, canAutoConfirmOnResolve);
                setProjectPickerOpen(false);
              }}
              onCreateProject={
                onCreateProject
                  ? (name) => {
                      const createdId = onCreateProject(name);
                      if (typeof createdId === 'string' && createdId) {
                        onAssignProject(tx, createdId, undefined, canAutoConfirmOnResolve);
                      }
                      setProjectPickerOpen(false);
                    }
                  : undefined
              }
            />
          </PopoverContent>
        </Popover>
      );
    } else if (primary === 'missing_account') {
      buttonNode = (
        <button
          type="button"
          onClick={() => {
            if (isNameChanged) {
              onConfirmWithAmount(tx, tx.amount, trimmedNameDraft, undefined, false);
            } else {
              onConfirm(tx.id, false);
            }
          }}
          className={btnClass}
          title="Confirm without account"
        >
          Skip
        </button>
      );
    }

    return { buttonNode, keepVisible };
  };

  // Hover-revealed grey secondary button on the far left of the row
  const renderLeftGreyAction = () => {
    if (isRightInline || isAmountLeft) return null;
    const { buttonNode, keepVisible } = renderSecondaryActionButton('left-hover');
    if (!buttonNode) return null;

    return (
      <div
        className={cn(
          'flex items-center shrink-0 overflow-hidden transition-[width,opacity,margin] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]',
          preview || keepVisible
            ? 'w-[4.35rem] opacity-100 mr-0'
            : 'w-[4.35rem] opacity-100 sm:w-0 sm:opacity-0 sm:-mr-3 sm:group-hover:w-[4.35rem] sm:group-hover:opacity-100 sm:group-hover:mr-0 sm:group-focus-within:w-[4.35rem] sm:group-focus-within:opacity-100 sm:group-focus-within:mr-0',
        )}
      >
        {buttonNode}
      </div>
    );
  };

  // Grey secondary button placed immediately before the green button in 'amount-left' layout
  const renderAmountLeftGreyAction = () => {
    if (!isAmountLeft) return null;
    const { buttonNode } = renderSecondaryActionButton('amount-left');
    return buttonNode;
  };

  // Older right-inline secondary slot centered between primary button and card edge
  const renderRightSecondarySlot = () => {
    if (!isRightInline) return null;
    const { buttonNode } = renderSecondaryActionButton('right-inline');
    return (
      <div
        className={cn(
          'flex items-center justify-center shrink-0',
          buttonNode
            ? preview
              ? 'sm:w-[52px] sm:-mr-[10px]'
              : 'sm:w-[60px] sm:-mr-[18px]'
            : 'hidden sm:flex sm:w-[42px]',
        )}
      >
        {buttonNode}
      </div>
    );
  };

  // Second-line contextual metadata (mirrors Recent Transactions' date line)
  const renderSecondLine = () => {
    const formattedDate = formatDisplayDate(tx.date);

    if (primary === 'overdue_unpaid') {
      const isRecurring = Boolean(tx.recurringId);
      return (
        <p className="mt-0.5 text-xs tabular-nums text-rose-700 font-medium truncate">
          {isRecurring ? `Expected occurrence on ${formattedDate}` : `Expected on ${formattedDate}`}
        </p>
      );
    }

    if (primary === 'siri_amount' || primary === 'missing_amount') {
      const hasRawQuote =
        tx.originalDescription &&
        tx.originalDescription.trim().toLowerCase() !== tx.description.trim().toLowerCase();
      return (
        <p
          className={cn(
            'mt-0.5 flex items-center gap-1 text-xs tabular-nums truncate',
            primary === 'missing_amount' ? 'text-rose-700 font-medium' : 'text-amber-800',
          )}
          title={hasRawQuote ? `Siri heard: "${tx.originalDescription}" (${formattedDate})` : formattedDate}
        >
          {tx.source === 'siri' && <Mic className="h-3 w-3 shrink-0" />}
          <span className="truncate">
            {primary === 'missing_amount'
              ? tx.source === 'siri'
                ? 'Siri · Missing amount'
                : 'Missing amount'
              : hasRawQuote
                ? `Siri heard “${tx.originalDescription}”`
                : 'From Siri'}
          </span>
          <span className="text-foreground/65 font-normal shrink-0">· {formattedDate}</span>
        </p>
      );
    }

    if (primary === 'future_match' && futureMatch) {
      return (
        <p
          className="mt-0.5 text-xs tabular-nums text-sky-800 truncate"
          title={`Matches planned "${futureMatch.transaction.description}" (${formatCurrency(futureMatch.transaction.amount, futureMatch.transaction.currency)} on ${formatDisplayDate(futureMatch.transaction.date)})`}
        >
          Matches planned “{futureMatch.transaction.description}” ·{' '}
          {formatCurrency(futureMatch.transaction.amount, futureMatch.transaction.currency)}
        </p>
      );
    }

    if (primary === 'project_item_match' && projectItemMatch) {
      return (
        <p
          className="mt-0.5 text-xs tabular-nums text-sky-800 truncate"
          title={`Matches "${projectItemMatch.item.description}" in ${projectItemMatch.project.name} (${formattedDate})`}
        >
          Matches “{projectItemMatch.item.description}” in {projectItemMatch.project.name}
        </p>
      );
    }

    if (primary === 'recurring_match' && recurringMatch) {
      return (
        <p
          className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-sky-800 truncate"
          title={`Matches recurring "${recurringMatch.recurring.description}" (${formatCurrency(recurringMatch.recurring.amount, recurringMatch.recurring.currency)} · ${formattedDate})`}
        >
          <Repeat className="h-3 w-3 shrink-0" />
          <span className="truncate">Matches recurring “{recurringMatch.recurring.description}”</span>
        </p>
      );
    }

    if (primary === 'project_suggestion' && projectSuggestion) {
      const est = projectSuggestion.recommendedEstimate;
      return (
        <p
          className="mt-0.5 text-xs text-teal-800 truncate"
          title={`Assign to ${projectSuggestion.project.name}${est ? ` › ${est.description}` : ''} (${formattedDate})`}
        >
          Assign to {projectSuggestion.project.name}
          {est ? ` › ${est.description}` : ''}?
        </p>
      );
    }

    if (primary === 'missing_account') {
      return (
        <p className="mt-0.5 text-xs tabular-nums text-amber-800 truncate">
          No account · <span className="text-foreground/60">{formattedDate}</span>
        </p>
      );
    }

    if (primary === 'recurring_linked' && tx.recurringId) {
      const ruleName = recurringById.get(tx.recurringId)?.description;
      return (
        <p className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-foreground/65 truncate">
          <Repeat className="h-3 w-3 shrink-0" />
          <span className="truncate">{ruleName ? `Linked to ${truncate(ruleName, 18)}` : 'Recurring'}</span>
          <span className="shrink-0">· {formattedDate}</span>
        </p>
      );
    }

    if (primary === 'missing_category') {
      return (
        <p className="mt-0.5 text-xs tabular-nums text-foreground/65 truncate">
          No category · {formattedDate}
        </p>
      );
    }

    return (
      <p className="mt-0.5 text-xs tabular-nums text-foreground/60 truncate">
        {formattedDate}
      </p>
    );
  };

  const handleDueAmountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDraftValid) return;
    onConfirmWithAmount(tx, roundedDraft, isNameChanged ? trimmedNameDraft : undefined);
    setEditingDueAmount(false);
  };

  const handleAmountCheckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDraftValid) return;
    const hasPendingChanges =
      isDraftChanged || isCurrencyChanged || isNameChanged || primary === 'missing_amount';
    if (hasPendingChanges) {
      onConfirmWithAmount(
        tx,
        roundedDraft,
        isNameChanged ? trimmedNameDraft : undefined,
        isCurrencyChanged ? currencyDraft : undefined,
      );
    } else {
      onConfirm(tx.id);
    }
  };

  const renderDueAmountEditorField = () => (
    <label className="inline-flex items-center gap-1 h-7 rounded-full bg-white px-2.5 cursor-text transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring/35">
      <span className="inline-grid items-center">
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible whitespace-pre text-right text-sm font-semibold tabular-nums"
        >
          000.00
        </span>
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible whitespace-pre text-right text-sm font-semibold tabular-nums"
        >
          {amountDraft || '0.00'}
        </span>
        <input
          type="text"
          inputMode="decimal"
          size={1}
          readOnly={preview}
          tabIndex={preview ? -1 : undefined}
          value={amountDraft}
          onChange={(e) => setAmountDraft(e.target.value)}
          placeholder="0.00"
          autoFocus={!preview}
          onFocus={(e) => e.currentTarget.select()}
          className="col-start-1 row-start-1 w-full min-w-0 bg-transparent text-right text-sm font-semibold tabular-nums text-foreground outline-none placeholder:text-foreground/35"
          aria-label={`Paid amount for ${tx.description}`}
        />
      </span>
      <span className="pointer-events-none font-mono text-xs text-foreground/65 select-none">
        {formatCurrencyLabel(tx.currency)}
      </span>
    </label>
  );

  const renderAmountCheckPill = () => (
    <div
      className={cn(
        'inline-flex items-center h-8 rounded-full bg-white transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ring/35',
        isAmountLeft ? 'px-1.5' : 'px-2.5',
        primary === 'missing_amount' && !isDraftValid && 'ring-1 ring-rose-500/70',
        amountColor,
      )}
    >
      {prefix && (
        <span className="text-sm font-semibold tabular-nums select-none">
          {prefix}
        </span>
      )}
      <Popover
        open={currencyOpen}
        onOpenChange={(next) => {
          setCurrencyOpen(next);
          if (!next) {
            setShowAllCurrencies(false);
            clearCurrencyTypeahead();
          }
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={preview}
            onMouseEnter={() => openCurrencyMenu('hover')}
            onMouseLeave={scheduleCloseCurrencyMenu}
            onClick={(e) => {
              e.stopPropagation();
              if (!preview) {
                currencyOpenSourceRef.current = 'click';
                setCurrencyOpen((o) => !o);
              }
            }}
            title="Hover or click to change currency"
            aria-label={`Currency ${currencyDraft}`}
            className={cn(
              'inline-flex items-center rounded-md px-0.5 -mx-0.5 py-0.5 text-sm font-semibold tabular-nums transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
              currencyOpen ? 'bg-black/[0.08]' : 'hover:bg-black/[0.06]',
              amountColor,
            )}
          >
            {formatCurrencyLabel(currencyDraft)}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align={isAmountLeft ? 'start' : 'end'}
          sideOffset={6}
          onMouseEnter={() => openCurrencyMenu('hover')}
          onMouseLeave={scheduleCloseCurrencyMenu}
          onOpenAutoFocus={(e) => {
            if (currencyOpenSourceRef.current === 'hover') {
              e.preventDefault();
            }
          }}
          onCloseAutoFocus={(e) => {
            if (currencyOpenSourceRef.current === 'keyboard') {
              e.preventDefault();
              amountInputRef.current?.focus();
            }
          }}
          onKeyDown={(e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (/^[a-zA-Z€$£¥]$/.test(e.key)) {
              e.preventDefault();
              handleCurrencyTypeahead(e.key);
            } else if (e.key === 'Backspace' && currencyTypeahead.length > 0) {
              e.preventDefault();
              const trimmed = currencyTypeahead.slice(0, -1);
              setCurrencyTypeahead(trimmed);
              if (trimmed) {
                const matched = matchCurrencyQuery(trimmed, profileCurrencies);
                if (matched) setCurrencyDraft(matched);
              }
            } else if (e.key === 'Enter') {
              e.preventDefault();
              setCurrencyOpen(false);
              setShowAllCurrencies(false);
              clearCurrencyTypeahead();
            }
          }}
          onClick={(e) => e.stopPropagation()}
          className="w-52 p-1.5"
        >
          {currencyTypeahead && (
            <div className="px-2 pb-1 mb-1 border-b border-border/60 flex items-center justify-between text-xs text-muted-foreground">
              <span>Matching</span>
              <span className="font-mono font-semibold uppercase text-foreground">
                {currencyTypeahead}
              </span>
            </div>
          )}
          <div className="space-y-0.5">
            {profileCurrencies.map((c) => {
              const selected = c === currencyDraft;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCurrencyDraft(c);
                    setCurrencyOpen(false);
                    setShowAllCurrencies(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors cursor-pointer text-left',
                    selected
                      ? 'bg-emerald-700/10 text-emerald-900 font-semibold'
                      : 'text-foreground hover:bg-muted font-medium',
                  )}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold tabular-nums">{c}</span>
                    <span className="text-foreground/60 font-normal truncate">{CURRENCY_NAMES[c]}</span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                </button>
              );
            })}
          </div>
          {otherCurrencies.length > 0 && !showAllCurrencies && (
            <div className="mt-1 pt-1 border-t border-border/60">
              <button
                type="button"
                onClick={() => setShowAllCurrencies(true)}
                className="w-full flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-foreground/65 hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <span>Show more</span>
                <ChevronDown className="h-3 w-3" />
              </button>
            </div>
          )}
          {otherCurrencies.length > 0 && showAllCurrencies && (
            <div className="mt-1 pt-1 border-t border-border/60 max-h-48 overflow-y-auto space-y-0.5">
              {otherCurrencies.map((c) => {
                const selected = c === currencyDraft;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCurrencyDraft(c);
                      setCurrencyOpen(false);
                      setShowAllCurrencies(false);
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors cursor-pointer text-left',
                      selected
                        ? 'bg-emerald-700/10 text-emerald-900 font-semibold'
                        : 'text-foreground hover:bg-muted font-medium',
                    )}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold tabular-nums">{c}</span>
                      <span className="text-foreground/60 font-normal truncate">{CURRENCY_NAMES[c]}</span>
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                  </button>
                );
              })}
            </div>
          )}
        </PopoverContent>
      </Popover>
      <span
        aria-hidden="true"
        className="text-sm font-semibold whitespace-pre select-none"
      >
        {' '}
      </span>
      <span
        className="inline-grid items-center cursor-text"
        onClick={() => amountInputRef.current?.focus()}
      >
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible whitespace-pre text-sm font-semibold tabular-nums"
        >
          {amountDraft || '0.00'}
        </span>
        <input
          ref={amountInputRef}
          type="text"
          inputMode="decimal"
          size={1}
          readOnly={preview}
          tabIndex={preview ? -1 : undefined}
          value={amountDraft}
          onChange={(e) => setAmountDraft(e.target.value)}
          onKeyDown={(e) => {
            if (preview || e.metaKey || e.ctrlKey || e.altKey) return;
            if (
              e.key === 'Backspace' &&
              e.currentTarget.selectionStart === 0 &&
              e.currentTarget.selectionEnd === 0
            ) {
              e.preventDefault();
              openCurrencyMenu('keyboard');
            } else if (/^[a-zA-Z€$£¥]$/.test(e.key)) {
              e.preventDefault();
              handleCurrencyTypeahead(e.key);
            }
          }}
          onBlur={() => {
            if (isDraftValid) {
              setAmountDraft(roundedDraft.toFixed(2));
            }
          }}
          placeholder="0.00"
          className={cn(
            'col-start-1 row-start-1 w-full min-w-0 bg-transparent text-left text-sm font-semibold tabular-nums outline-none placeholder:text-foreground/35',
            amountColor,
          )}
          aria-label={`Amount for ${trimmedNameDraft || tx.description}`}
        />
      </span>
    </div>
  );

  // Fixed-width right-aligned amount column on the left for 'amount-left' layout
  const renderLeftAmountSlot = () => {
    if (!isAmountLeft) return null;

    let content: React.ReactNode;
    if (primary === 'overdue_unpaid' && editingDueAmount) {
      content = (
        <form id={dueFormId} onSubmit={handleDueAmountSubmit} className="flex items-center justify-end">
          {renderDueAmountEditorField()}
        </form>
      );
    } else if (primary === 'overdue_unpaid') {
      content = (
        <button
          type="button"
          onClick={() => {
            setAmountDraft(tx.amount > 0 ? tx.amount.toFixed(2) : '');
            setEditingDueAmount(true);
          }}
          title="Paid a different amount? Click to edit"
          className={cn(
            'inline-flex items-center rounded-full px-1.5 -mr-1.5 py-0.5 text-sm font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer hover:bg-white/80',
            amountColor,
          )}
        >
          <span>
            {prefix}
            {formatCurrency(tx.amount, tx.currency)}
          </span>
        </button>
      );
    } else if (isAmountCheckRow) {
      content = (
        <form id={amountFormId} onSubmit={handleAmountCheckSubmit} className="flex items-center justify-end">
          {renderAmountCheckPill()}
        </form>
      );
    } else {
      content = (
        <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap', amountColor)}>
          {prefix}
          {formatCurrency(tx.amount, tx.currency)}
        </span>
      );
    }

    return (
      <div
        className="flex items-center justify-end text-right shrink-0"
        style={{ width: `${amountColWidthRem}rem` }}
      >
        {content}
      </div>
    );
  };

  // Single-line trailing amount + contextual actions
  const renderTrailingControls = () => {
    // 1. Due / overdue: clickable amount (to pay different amount) · No · Paid
    if (primary === 'overdue_unpaid') {
      if (editingDueAmount) {
        if (isAmountLeft) {
          return (
            <button type="submit" form={dueFormId} disabled={!isDraftValid} className={emeraldPill}>
              <ConfirmButtonIcon morph={morphConfirmIcon} />
              Save
            </button>
          );
        }
        return (
          <form onSubmit={handleDueAmountSubmit} className="flex items-center gap-1.5">
            {renderDueAmountEditorField()}
            <button type="submit" disabled={!isDraftValid} className={emeraldPill}>
              <ConfirmButtonIcon morph={morphConfirmIcon} />
              Save
            </button>
          </form>
        );
      }

      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <button
              type="button"
              onClick={() => {
                setAmountDraft(tx.amount > 0 ? tx.amount.toFixed(2) : '');
                setEditingDueAmount(true);
              }}
              title="Paid a different amount? Click to edit"
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer hover:bg-white/80',
                amountColor,
              )}
            >
              <span>
                {prefix}
                {formatCurrency(tx.amount, tx.currency)}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isNameChanged) {
                onConfirmWithAmount(tx, tx.amount, trimmedNameDraft);
              } else {
                onConfirm(tx.id);
              }
            }}
            className={emeraldPill}
            title="Mark as paid"
          >
            <ConfirmButtonIcon morph={morphConfirmIcon} />
            Paid
          </button>
        </div>
      );
    }

    // 2. Siri / Missing amount: matches standard transaction amount format (−CHF 14.50) inside an inline editable pill
    if (isAmountCheckRow) {
      const hasPendingChanges =
        isDraftChanged || isCurrencyChanged || isNameChanged || primary === 'missing_amount';
      if (isAmountLeft) {
        return (
          <button
            type="submit"
            form={amountFormId}
            disabled={!isDraftValid}
            className={emeraldPill}
            title={hasPendingChanges ? 'Save changes and confirm' : 'Looks right'}
          >
            <ConfirmButtonIcon morph={morphConfirmIcon} />
            OK
          </button>
        );
      }
      return (
        <form onSubmit={handleAmountCheckSubmit} className="flex items-center gap-1.5">
          {renderAmountCheckPill()}
          <button
            type="submit"
            disabled={!isDraftValid}
            className={emeraldPill}
            title={hasPendingChanges ? 'Save changes and confirm' : 'Looks right'}
          >
            <ConfirmButtonIcon morph={morphConfirmIcon} />
            OK
          </button>
        </form>
      );
    }

    // 3. Potential matches (planned / project item / recurring)
    if (primary === 'future_match' && futureMatch) {
      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
              {prefix}
              {formatCurrency(tx.amount, tx.currency)}
            </span>
          )}
          <button
            type="button"
            onClick={() => onOpenMergeFuture(tx, futureMatch.transaction.id)}
            className={skyPill}
          >
            <Link2 className="h-3 w-3" />
            Link
          </button>
        </div>
      );
    }

    if (primary === 'project_item_match' && projectItemMatch) {
      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
              {prefix}
              {formatCurrency(tx.amount, tx.currency)}
            </span>
          )}
          <button
            type="button"
            onClick={() => onMergeProjectItem(tx, projectItemMatch)}
            className={skyPill}
          >
            <Link2 className="h-3 w-3" />
            Link
          </button>
        </div>
      );
    }

    if (primary === 'recurring_match' && recurringMatch) {
      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
              {prefix}
              {formatCurrency(tx.amount, tx.currency)}
            </span>
          )}
          <button
            type="button"
            onClick={() => onOpenLinkRecurring(tx, recurringMatch.recurring.id)}
            className={skyPill}
            title={`Link to recurring "${recurringMatch.recurring.description}"`}
          >
            <Link2 className="h-3 w-3" />
            Link
          </button>
        </div>
      );
    }

    // 4. Uncertain project: Yes (Other ▾ with None is hover-revealed on the left)
    if (primary === 'project_suggestion' && projectSuggestion) {
      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
              {prefix}
              {formatCurrency(tx.amount, tx.currency)}
            </span>
          )}

          <button
            type="button"
            onClick={() =>
              onAssignProject(
                tx,
                projectSuggestion.project.id,
                projectSuggestion.recommendedEstimate?.id,
                canAutoConfirmOnResolve,
              )
            }
            className={emeraldPill}
            title={`Assign to ${projectSuggestion.project.name}`}
          >
            <ConfirmButtonIcon morph={morphConfirmIcon} />
            Yes
          </button>
        </div>
      );
    }

    // 5. Missing account
    if (primary === 'missing_account') {
      return (
        <div className="flex items-center gap-1.5">
          {!isAmountLeft && (
            <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
              {prefix}
              {formatCurrency(tx.amount, tx.currency)}
            </span>
          )}
          <TypeAccountCell
            type={tx.type}
            accountId={tx.accountId}
            toAccountId={tx.toAccountId}
            description={tx.description}
            accounts={accounts}
            onSelectAccount={(accId) => onAccountSelect(tx, accId, Boolean(accId) && canAutoConfirmOnResolve)}
            needsAttention
          />
        </div>
      );
    }

    // 6. Quick check
    return (
      <div className="flex items-center gap-1.5">
        {primary === 'missing_category' && (
          <CategoryCell
            category={tx.category}
            projectId={tx.projectId}
            estimateBudgetId={tx.estimateBudgetId}
            description={tx.description}
            onSelect={(cat) => onCategorySelect(tx, cat)}
            onLinkToProject={(projId, catName, estId) => onLinkToProject(tx, projId, catName, estId)}
            existingCategories={existingCategories}
            needsAttention
            suppressToast
          />
        )}
        {!isAmountLeft && (
          <span className={cn('text-sm font-semibold tabular-nums whitespace-nowrap mr-0.5', amountColor)}>
            {prefix}
            {formatCurrency(tx.amount, tx.currency)}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (isNameChanged) {
              onConfirmWithAmount(tx, tx.amount, trimmedNameDraft);
            } else {
              onConfirm(tx.id);
            }
          }}
          className={emeraldPill}
          title={isNameChanged ? 'Save name and confirm' : 'Confirm transaction'}
        >
          <ConfirmButtonIcon morph={morphConfirmIcon} />
          {isNameChanged ? 'Save' : 'OK'}
        </button>
      </div>
    );
  };

  return (
    <li
      className={cn(
        'group flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-2 rounded-xl py-2.5 transition-colors duration-150',
        preview
          ? 'mx-0 px-0 pointer-events-none select-none'
          : cn('-mx-2 px-2', surface === 'amber' ? 'hover:bg-white/65' : 'hover:bg-white/80'),
      )}
    >
      {/* Far left: Hover-revealed uniform-size grey secondary button OR fixed-width right-aligned amount */}
      {renderLeftGreyAction()}
      {renderLeftAmountSlot()}

      {/* Left: 2-line anatomy matching Recent Transactions (Title + Contextual copy & date) */}
      <div className="min-w-0 flex-1">
        {isSiriRow ? (
          <div className="relative inline-grid items-center -ml-2 max-w-[calc(100%+0.5rem)] group/name">
            <span
              aria-hidden="true"
              className="col-start-1 row-start-1 invisible whitespace-pre overflow-hidden px-2 py-0.5 pr-7 text-[15px] font-medium leading-snug"
            >
              {nameDraft || 'Transaction name'}
            </span>
            <input
              type="text"
              size={1}
              readOnly={preview}
              tabIndex={preview ? -1 : undefined}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onFocus={() => setEditingName(true)}
              onBlur={() => {
                setEditingName(false);
                if (!nameDraft.trim()) {
                  setNameDraft(tx.description);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!nameDraft.trim()) {
                    setNameDraft(tx.description);
                  }
                  if (isAmountCheckRow && amountInputRef.current) {
                    amountInputRef.current.focus();
                    amountInputRef.current.select();
                  } else {
                    e.currentTarget.blur();
                  }
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setNameDraft(tx.description);
                  e.currentTarget.blur();
                }
              }}
              placeholder="Transaction name"
              aria-label={`Transaction name for ${tx.description}`}
              title="Click to edit transaction name (saved when you confirm)"
              className={cn(
                'col-start-1 row-start-1 w-full min-w-0 rounded-xl px-2 py-0.5 pr-7 text-[15px] font-medium text-foreground leading-snug transition-colors duration-150 outline-none',
                editingName
                  ? 'bg-white ring-2 ring-ring/35'
                  : isNameChanged
                    ? 'bg-white/95 hover:bg-white'
                    : surface === 'amber'
                      ? 'bg-white/55 hover:bg-white/90'
                      : 'bg-white/70 hover:bg-white',
              )}
            />
            <Pencil
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute right-2 h-3 w-3 transition-opacity duration-150',
                editingName
                  ? 'opacity-0'
                  : isNameChanged
                    ? 'text-amber-700 opacity-80'
                    : 'text-foreground/45 opacity-60 group-hover/name:opacity-90',
              )}
            />
          </div>
        ) : (
          <p
            className="text-[15px] font-medium text-foreground truncate leading-snug"
            title={tx.description}
          >
            {tx.description}
          </p>
        )}
        {renderSecondLine()}
      </div>

      {/* Right: Amount + Contextual Controls */}
      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
        {renderAmountLeftGreyAction()}
        {renderTrailingControls()}
        {renderRightSecondarySlot()}
      </div>
    </li>
  );
}
