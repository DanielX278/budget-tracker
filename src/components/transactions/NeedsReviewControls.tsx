import { useMemo, useState } from 'react';
import { Info, SlidersHorizontal } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import {
  analyzeTransactionReview,
  REVIEW_GROUP_META,
  type ReviewPrimaryButtonIcon,
  type ReviewPrimaryButtonStyle,
  type ReviewRulesConfig,
  type ReviewSecondaryActionPlacement,
} from '@/lib/review-reasons';
import type {
  Account,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
} from '@/lib/types';
import type { RecurringOccurrenceMatchCandidate } from '@/lib/future-matcher';
import type { ProjectSuggestion } from '@/lib/project-matcher';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { NeedsReviewRow, type AnalyzedReviewEntry } from '@/components/transactions/NeedsReviewRow';

const REVIEW_RULE_ITEMS: ReadonlyArray<{
  key: keyof ReviewRulesConfig;
  label: string;
  shortHint: string;
}> = [
  {
    key: 'siriCaptures',
    label: 'Siri voice (%siri%)',
    shortHint: 'Verify amount on Siri inbox captures',
  },
  {
    key: 'dueRecurringAndPlanned',
    label: 'Due recurring & planned',
    shortHint: 'Confirm whether overdue bills were paid',
  },
  {
    key: 'potentialMatches',
    label: 'Potential matches',
    shortHint: 'Confirm before merging or linking',
  },
  {
    key: 'uncertainProjects',
    label: 'Uncertain project',
    shortHint: 'Ask which project instead of auto-assigning',
  },
  {
    key: 'missingAccount',
    label: 'Missing account',
    shortHint: 'Flag captures with no matched account',
  },
  {
    key: 'missingCategory',
    label: 'Missing category',
    shortHint: 'Flag uncategorized items',
  },
  {
    key: 'otherAutomatedImports',
    label: 'Other auto-imports',
    shortHint: 'Also review clean Apple Pay / email captures',
  },
];

interface NeedsReviewHeaderActionsProps {
  surface: 'amber' | 'stone';
}

export function NeedsReviewHeaderActions({ surface }: NeedsReviewHeaderActionsProps) {
  const {
    reviewLayout,
    setReviewLayout,
    reviewSecondaryActionPlacement,
    setReviewSecondaryActionPlacement,
    reviewPrimaryButtonStyle,
    setReviewPrimaryButtonStyle,
    reviewPrimaryButtonIcon,
    setReviewPrimaryButtonIcon,
    reviewRules,
    setReviewRules,
  } = useData();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const iconBtnClass = cn(
    'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring',
    surface === 'amber'
      ? 'text-foreground/60 hover:text-foreground hover:bg-white/80 data-[state=open]:bg-white data-[state=open]:text-foreground'
      : 'text-muted-foreground hover:text-foreground hover:bg-white data-[state=open]:bg-white data-[state=open]:text-foreground',
  );

  const toggleRule = (key: keyof ReviewRulesConfig, next: boolean) => {
    setReviewRules({ ...reviewRules, [key]: next });
  };

  return (
    <div className="flex items-center gap-1">
      {/* Info / Preview Button */}
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        aria-label="Preview how each review type looks"
        title="How Needs Review works"
        className={iconBtnClass}
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {/* Inline Review Settings Popover */}
      <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Needs Review settings"
            title="Review layout & rules"
            className={iconBtnClass}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 rounded-2xl p-4 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">Layout</p>
            <SegmentedControl
              ariaLabel="Needs Review layout"
              value={reviewLayout}
              onValueChange={setReviewLayout}
              className="w-full"
              options={[
                { value: 'grouped', label: 'Grouped' },
                { value: 'flat', label: 'Flat list' },
              ]}
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-border/60">
            <p className="text-xs font-semibold text-foreground">Row layout</p>
            <SegmentedControl
              ariaLabel="Needs Review row layout"
              size="xs"
              fullWidth
              value={reviewSecondaryActionPlacement}
              onValueChange={setReviewSecondaryActionPlacement}
              options={[
                { value: 'left-hover', label: 'Left hover' },
                { value: 'right-inline', label: 'Right inline' },
                { value: 'amount-left', label: 'Amount left' },
              ]}
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-border/60">
            <p className="text-xs font-semibold text-foreground">Confirm button</p>
            <SegmentedControl
              ariaLabel="Confirm button style"
              size="xs"
              fullWidth
              value={reviewPrimaryButtonStyle}
              onValueChange={setReviewPrimaryButtonStyle}
              options={[
                { value: 'tinted', label: 'Tinted' },
                { value: 'outline', label: 'Outline' },
              ]}
            />
            <SegmentedControl
              ariaLabel="Confirm button icon"
              size="xs"
              fullWidth
              value={reviewPrimaryButtonIcon}
              onValueChange={setReviewPrimaryButtonIcon}
              options={[
                { value: 'check', label: 'Check tick' },
                { value: 'question-morph', label: '? → ✓ on hover' },
              ]}
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-border/60">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-foreground">What needs review</p>
              <p className="text-xs text-muted-foreground">
                Turn off any item to auto-confirm it on import.
              </p>
            </div>
            <div className="divide-y divide-border/45">
              {REVIEW_RULE_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0">
                    <Label
                      htmlFor={`popover-review-${item.key}`}
                      className="text-xs font-medium text-foreground cursor-pointer block truncate"
                    >
                      {item.label}
                    </Label>
                    <p className="text-xs text-muted-foreground truncate">
                      {item.shortHint}
                    </p>
                  </div>
                  <Switch
                    id={`popover-review-${item.key}`}
                    size="sm"
                    checked={reviewRules[item.key]}
                    onCheckedChange={(next) => toggleRule(item.key, next)}
                    className="shrink-0"
                  />
                </div>
              ))}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      {/* Preview Dialog showing every review type using the live NeedsReviewRow component */}
      <NeedsReviewPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        reviewRules={reviewRules}
        secondaryActionPlacement={reviewSecondaryActionPlacement}
        primaryButtonStyle={reviewPrimaryButtonStyle}
        primaryButtonIcon={reviewPrimaryButtonIcon}
      />
    </div>
  );
}

const PREVIEW_TODAY = '2026-12-13';

const PREVIEW_ALL_RULES: ReviewRulesConfig = {
  siriCaptures: true,
  dueRecurringAndPlanned: true,
  potentialMatches: true,
  uncertainProjects: true,
  missingAccount: true,
  missingCategory: true,
  otherAutomatedImports: true,
};

const PREVIEW_ACCOUNT: Account = {
  id: 'preview-acc-checking',
  name: 'Checking',
  balance: 2400,
  currency: 'CHF',
};

const PREVIEW_ACCOUNTS: Account[] = [PREVIEW_ACCOUNT];
const PREVIEW_ACCOUNT_BY_ID = new Map<string, Account>([[PREVIEW_ACCOUNT.id, PREVIEW_ACCOUNT]]);

const PREVIEW_PROJECT: Project = {
  id: 'preview-proj-tokyo',
  name: 'Tokyo Trip',
  startDate: '2026-12-01',
  endDate: '2026-12-20',
};

const PREVIEW_ESTIMATE: ProjectItem = {
  id: 'preview-est-transport',
  projectId: PREVIEW_PROJECT.id,
  description: 'Transport',
  amount: 300,
  currency: 'CHF',
  type: 'expense',
  paid: false,
  isEstimate: true,
};

const PREVIEW_PROJECTS: Project[] = [PREVIEW_PROJECT];
const PREVIEW_PROJECT_ITEMS: ProjectItem[] = [PREVIEW_ESTIMATE];

const PREVIEW_SPOTIFY_RECURRING: RecurringTransaction = {
  id: 'preview-rec-spotify',
  description: 'Spotify',
  amount: 12.95,
  currency: 'CHF',
  type: 'expense',
  frequency: 'monthly',
  startDate: '2026-01-13',
  accountId: PREVIEW_ACCOUNT.id,
};

const PREVIEW_RENT_RECURRING: RecurringTransaction = {
  id: 'preview-rec-rent',
  description: 'Rent',
  amount: 1200,
  currency: 'CHF',
  type: 'expense',
  frequency: 'monthly',
  startDate: '2026-01-10',
  accountId: PREVIEW_ACCOUNT.id,
};

const PREVIEW_RECURRING_BY_ID = new Map<string, RecurringTransaction>([
  [PREVIEW_SPOTIFY_RECURRING.id, PREVIEW_SPOTIFY_RECURRING],
  [PREVIEW_RENT_RECURRING.id, PREVIEW_RENT_RECURRING],
]);

const NOOP = () => {};

interface PreviewSpecimen {
  id: string;
  ruleKey: keyof ReviewRulesConfig;
  titleOverride?: string;
  caption: string;
  entry: AnalyzedReviewEntry;
}

function buildPreviewSpecimens(): PreviewSpecimen[] {
  const dueTx: Transaction = {
    id: 'preview-tx-due',
    description: 'Rent',
    amount: 1200,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-10',
    paid: false,
    needsReview: true,
    recurringId: PREVIEW_RENT_RECURRING.id,
    accountId: PREVIEW_ACCOUNT.id,
    source: 'manual',
  };

  const siriTx: Transaction = {
    id: 'preview-tx-siri',
    description: 'Coffee',
    originalDescription: 'twenty five coffee',
    amount: 25,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-13',
    paid: true,
    needsReview: true,
    accountId: PREVIEW_ACCOUNT.id,
    source: 'siri',
  };

  const matchTx: Transaction = {
    id: 'preview-tx-match',
    description: 'Spotify',
    amount: 12.95,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-13',
    paid: true,
    needsReview: true,
    accountId: PREVIEW_ACCOUNT.id,
    source: 'email',
  };
  const recurringMatch: RecurringOccurrenceMatchCandidate = {
    recurring: PREVIEW_SPOTIFY_RECURRING,
    occurrenceDate: '2026-12-13',
    score: 0.96,
    dayDiff: 0,
    relAmountDiff: 0,
    absAmountDiff: 0,
    reasons: [],
  };

  const projectTx: Transaction = {
    id: 'preview-tx-project',
    description: 'Shinkansen',
    amount: 140,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-12',
    paid: true,
    needsReview: true,
    accountId: PREVIEW_ACCOUNT.id,
    source: 'phone',
  };
  const projectSuggestion: ProjectSuggestion = {
    project: PREVIEW_PROJECT,
    recommendedEstimate: PREVIEW_ESTIMATE,
    otherEstimates: [],
    rangeDays: 20,
    score: 0.9,
  };

  const missingAccountTx: Transaction = {
    id: 'preview-tx-account',
    description: 'Migros',
    amount: 42.5,
    currency: 'CHF',
    type: 'expense',
    date: '2026-12-12',
    paid: true,
    needsReview: true,
    source: 'phone',
  };

  const analyze = (
    tx: Transaction,
    extras?: {
      recurringMatch?: RecurringOccurrenceMatchCandidate;
      projectSuggestion?: ProjectSuggestion;
    },
  ): AnalyzedReviewEntry => ({
    tx,
    recurringMatch: extras?.recurringMatch,
    projectSuggestion: extras?.projectSuggestion,
    analysis: analyzeTransactionReview({
      tx,
      today: PREVIEW_TODAY,
      hasAccounts: true,
      rules: PREVIEW_ALL_RULES,
      accountById: PREVIEW_ACCOUNT_BY_ID,
      recurringById: PREVIEW_RECURRING_BY_ID,
      recurringMatch: extras?.recurringMatch,
      projectSuggestion: extras?.projectSuggestion,
    }),
  });

  return [
    {
      id: 'due-payment',
      ruleKey: 'dueRecurringAndPlanned',
      caption:
        'Appears when a recurring or planned bill passes its expected date. Click the amount to adjust what you actually paid.',
      entry: analyze(dueTx),
    },
    {
      id: 'siri-amount',
      ruleKey: 'siriCaptures',
      caption:
        'Appears for Siri inbox captures (%siri%) or missing amounts. Edit the name or number inline, then press Save / OK to confirm.',
      entry: analyze(siriTx),
    },
    {
      id: 'potential-match',
      ruleKey: 'potentialMatches',
      caption:
        'Appears when an import looks like a planned bill, project item, or recurring schedule. Link connects them; Split keeps it standalone.',
      entry: analyze(matchTx, { recurringMatch }),
    },
    {
      id: 'project-assignment',
      ruleKey: 'uncertainProjects',
      caption:
        'Appears during an active project so you can confirm the suggested project, pick another, or keep it as everyday spending.',
      entry: analyze(projectTx, { projectSuggestion }),
    },
    {
      id: 'missing-account',
      ruleKey: 'missingAccount',
      titleOverride: 'Quick check (Missing account)',
      caption:
        'Appears when no bank account or card matched on import. Picking an account confirms the row automatically.',
      entry: analyze(missingAccountTx),
    },
  ];
}

interface NeedsReviewPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reviewRules: ReviewRulesConfig;
  secondaryActionPlacement: ReviewSecondaryActionPlacement;
  primaryButtonStyle: ReviewPrimaryButtonStyle;
  primaryButtonIcon: ReviewPrimaryButtonIcon;
}

function NeedsReviewPreviewDialog({
  open,
  onOpenChange,
  reviewRules,
  secondaryActionPlacement,
  primaryButtonStyle,
  primaryButtonIcon,
}: NeedsReviewPreviewDialogProps) {
  const specimens = useMemo(() => buildPreviewSpecimens(), []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[86vh] flex flex-col gap-0 p-0 overflow-hidden rounded-3xl">
        <div className="px-6 pt-6 pb-4 sm:px-7 border-b border-border/60 shrink-0">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="text-xl font-semibold tracking-[-0.02em]">
              How Needs Review works
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Each row shows only the buttons for its specific decision. Clean imports with no ambiguity confirm automatically.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 sm:px-7 space-y-4">
          {specimens.map((item) => {
            const meta = REVIEW_GROUP_META[item.entry.analysis.group];
            const ruleActive = reviewRules[item.ruleKey];
            return (
              <div key={item.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className={cn('h-2 w-2 rounded-full shrink-0', meta.accentDot)} />
                    <h3 className="text-xs font-semibold text-foreground">
                      {item.titleOverride ?? meta.title}
                    </h3>
                  </div>
                  {!ruleActive && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      Auto-confirmed
                    </span>
                  )}
                </div>

                <ul
                  aria-hidden="true"
                  className={cn(
                    'rounded-2xl bg-[#FFFBEB] px-4',
                    !ruleActive && 'opacity-60',
                  )}
                >
                  <NeedsReviewRow
                    entry={item.entry}
                    surface="amber"
                    secondaryActionPlacement={secondaryActionPlacement}
                    primaryButtonStyle={primaryButtonStyle}
                    primaryButtonIcon={primaryButtonIcon}
                    amountColWidthRem={5.8}
                    preview
                    accounts={PREVIEW_ACCOUNTS}
                    accountById={PREVIEW_ACCOUNT_BY_ID}
                    projects={PREVIEW_PROJECTS}
                    projectItems={PREVIEW_PROJECT_ITEMS}
                    recurringById={PREVIEW_RECURRING_BY_ID}
                    existingCategories={[]}
                    hasMergeCandidates={false}
                    onConfirm={NOOP}
                    onConfirmWithAmount={NOOP}
                    onAccountSelect={NOOP}
                    onCategorySelect={NOOP}
                    onLinkToProject={NOOP}
                    onAssignProject={NOOP}
                    onOpenMergeFuture={NOOP}
                    onDismissFutureMatch={NOOP}
                    onOpenLinkRecurring={NOOP}
                    onDismissRecurringMatch={NOOP}
                    onMergeProjectItem={NOOP}
                    onDismissProjectItemMatch={NOOP}
                    onDismissProjectSuggestion={NOOP}
                    onDidNotPay={NOOP}
                    onDefer={NOOP}
                    onEdit={NOOP}
                    onDelete={NOOP}
                  />
                </ul>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  {item.caption}
                </p>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
