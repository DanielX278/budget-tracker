import type { Account, RecurringTransaction, Transaction } from './types';
import type { FutureMatchCandidate, RecurringOccurrenceMatchCandidate } from './future-matcher';
import type { ProjectItemMatch, ProjectSuggestion } from './project-matcher';

export type ReviewUrgency = 'critical' | 'check' | 'polish';

export type ReviewLayout = 'grouped' | 'flat';

export type ReviewSecondaryActionPlacement = 'left-hover' | 'right-inline' | 'amount-left';

export type ReviewPrimaryButtonStyle = 'tinted' | 'outline';

export type ReviewPrimaryButtonIcon = 'check' | 'question-morph';

export type ReviewDecisionGroup =
  | 'due_payment'
  | 'check_amount'
  | 'confirm_match'
  | 'assign_project'
  | 'missing_details';

export interface ReviewRulesConfig {
  /** Flag Siri voice captures (%siri% inbox files & Siri JSON) for amount verification */
  siriCaptures: boolean;
  /** Flag due/overdue recurring & planned transactions to confirm whether they were paid */
  dueRecurringAndPlanned: boolean;
  /** Flag potential matches with planned, recurring, or project items for confirmation */
  potentialMatches: boolean;
  /** Flag transactions during active projects when project assignment is uncertain */
  uncertainProjects: boolean;
  /** Flag transactions that have no account matched */
  missingAccount: boolean;
  /** Flag transactions that have no category matched */
  missingCategory: boolean;
  /** Flag all other automated imports (Apple Pay, bank email, receipts) even when complete */
  otherAutomatedImports: boolean;
}

export const DEFAULT_REVIEW_RULES: ReviewRulesConfig = {
  siriCaptures: true,
  dueRecurringAndPlanned: true,
  potentialMatches: true,
  uncertainProjects: true,
  missingAccount: true,
  missingCategory: false,
  otherAutomatedImports: false,
};

const REVIEW_LAYOUT_KEY = 'budgetTracker_reviewLayout';
const REVIEW_SECONDARY_PLACEMENT_KEY = 'budgetTracker_reviewSecondaryActionPlacement';
const REVIEW_PRIMARY_BUTTON_STYLE_KEY = 'budgetTracker_reviewPrimaryButtonStyle';
const REVIEW_PRIMARY_BUTTON_ICON_KEY = 'budgetTracker_reviewPrimaryButtonIcon';
const REVIEW_RULES_KEY = 'budgetTracker_reviewRules';

export function getStoredReviewLayout(): ReviewLayout {
  if (typeof localStorage === 'undefined') return 'grouped';
  const raw = localStorage.getItem(REVIEW_LAYOUT_KEY);
  return raw === 'flat' ? 'flat' : 'grouped';
}

export function setStoredReviewLayout(layout: ReviewLayout): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REVIEW_LAYOUT_KEY, layout);
}

export function getStoredReviewSecondaryActionPlacement(): ReviewSecondaryActionPlacement {
  if (typeof localStorage === 'undefined') return 'left-hover';
  const raw = localStorage.getItem(REVIEW_SECONDARY_PLACEMENT_KEY);
  if (raw === 'right-inline' || raw === 'amount-left') return raw;
  return 'left-hover';
}

export function setStoredReviewSecondaryActionPlacement(
  placement: ReviewSecondaryActionPlacement,
): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REVIEW_SECONDARY_PLACEMENT_KEY, placement);
}

export function getStoredReviewPrimaryButtonStyle(): ReviewPrimaryButtonStyle {
  if (typeof localStorage === 'undefined') return 'tinted';
  const raw = localStorage.getItem(REVIEW_PRIMARY_BUTTON_STYLE_KEY);
  return raw === 'outline' ? 'outline' : 'tinted';
}

export function setStoredReviewPrimaryButtonStyle(style: ReviewPrimaryButtonStyle): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REVIEW_PRIMARY_BUTTON_STYLE_KEY, style);
}

export function getStoredReviewPrimaryButtonIcon(): ReviewPrimaryButtonIcon {
  if (typeof localStorage === 'undefined') return 'check';
  const raw = localStorage.getItem(REVIEW_PRIMARY_BUTTON_ICON_KEY);
  return raw === 'question-morph' ? 'question-morph' : 'check';
}

export function setStoredReviewPrimaryButtonIcon(icon: ReviewPrimaryButtonIcon): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REVIEW_PRIMARY_BUTTON_ICON_KEY, icon);
}

export function getStoredReviewRules(): ReviewRulesConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_REVIEW_RULES };
  try {
    const raw = localStorage.getItem(REVIEW_RULES_KEY);
    if (!raw) return { ...DEFAULT_REVIEW_RULES };
    const parsed = JSON.parse(raw) as Partial<ReviewRulesConfig>;
    return {
      siriCaptures: typeof parsed.siriCaptures === 'boolean' ? parsed.siriCaptures : DEFAULT_REVIEW_RULES.siriCaptures,
      dueRecurringAndPlanned:
        typeof parsed.dueRecurringAndPlanned === 'boolean'
          ? parsed.dueRecurringAndPlanned
          : DEFAULT_REVIEW_RULES.dueRecurringAndPlanned,
      potentialMatches:
        typeof parsed.potentialMatches === 'boolean' ? parsed.potentialMatches : DEFAULT_REVIEW_RULES.potentialMatches,
      uncertainProjects:
        typeof parsed.uncertainProjects === 'boolean' ? parsed.uncertainProjects : DEFAULT_REVIEW_RULES.uncertainProjects,
      missingAccount:
        typeof parsed.missingAccount === 'boolean' ? parsed.missingAccount : DEFAULT_REVIEW_RULES.missingAccount,
      missingCategory:
        typeof parsed.missingCategory === 'boolean' ? parsed.missingCategory : DEFAULT_REVIEW_RULES.missingCategory,
      otherAutomatedImports:
        typeof parsed.otherAutomatedImports === 'boolean'
          ? parsed.otherAutomatedImports
          : DEFAULT_REVIEW_RULES.otherAutomatedImports,
    };
  } catch {
    return { ...DEFAULT_REVIEW_RULES };
  }
}

export function setStoredReviewRules(rules: ReviewRulesConfig): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REVIEW_RULES_KEY, JSON.stringify(rules));
}

export function isSiriFilename(filename: string): boolean {
  return /siri/i.test(filename);
}

export function isSiriRawPayload(rawText?: string): boolean {
  if (!rawText) return false;
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(trimmed) as { source?: unknown };
    return typeof parsed.source === 'string' && parsed.source.toLowerCase().includes('siri');
  } catch {
    return false;
  }
}

export function isTransactionNeedingReview(
  tx: Transaction,
  today: string,
  rules: ReviewRulesConfig = DEFAULT_REVIEW_RULES,
): boolean {
  if (tx.ignored) return false;
  if (tx.needsReview) return true;
  if (rules.dueRecurringAndPlanned && !tx.paid && tx.date <= today) return true;
  return false;
}

export type ReviewReasonKind =
  | 'missing_amount'
  | 'siri_amount'
  | 'overdue_unpaid'
  | 'future_match'
  | 'project_item_match'
  | 'recurring_match'
  | 'project_suggestion'
  | 'missing_account'
  | 'imported_capture'
  | 'recurring_linked'
  | 'manual_review'
  | 'missing_category';

export type ReviewPrimaryAction =
  | 'paid'
  | 'check_amount'
  | 'merge_future'
  | 'merge_project_item'
  | 'link_recurring'
  | 'assign_project'
  | 'pick_account'
  | 'confirm';

export interface ReviewFieldCues {
  amount: boolean;
  date: boolean;
  account: boolean;
  project: boolean;
  category: boolean;
}

export interface ReviewAnalysis {
  urgency: ReviewUrgency;
  group: ReviewDecisionGroup;
  primaryReason: ReviewReasonKind;
  reasons: ReviewReasonKind[];
  priorityRank: number;
  question: string;
  primaryAction: ReviewPrimaryAction;
  blocksBulkConfirm: boolean;
  fieldCues: ReviewFieldCues;
  overdueDays: number;
}

export interface AnalyzeReviewInput {
  tx: Transaction;
  today: string;
  hasAccounts: boolean;
  rules?: ReviewRulesConfig;
  accountById?: Map<string, Account>;
  recurringById?: Map<string, RecurringTransaction>;
  futureMatch?: FutureMatchCandidate;
  recurringMatch?: RecurringOccurrenceMatchCandidate;
  projectItemMatch?: ProjectItemMatch;
  projectSuggestion?: ProjectSuggestion;
}

export const REVIEW_GROUP_META: Record<
  ReviewDecisionGroup,
  { title: string; order: number; accentDot: string }
> = {
  due_payment: {
    title: 'Did you pay these?',
    order: 0,
    accentDot: 'bg-rose-600',
  },
  check_amount: {
    title: 'Check the amount',
    order: 1,
    accentDot: 'bg-amber-600',
  },
  confirm_match: {
    title: 'Confirm potential match',
    order: 2,
    accentDot: 'bg-sky-700',
  },
  assign_project: {
    title: 'Which project?',
    order: 3,
    accentDot: 'bg-teal-700',
  },
  missing_details: {
    title: 'Quick check',
    order: 4,
    accentDot: 'bg-foreground/35',
  },
};

function diffDaysISO(earlierISO: string, laterISO: string): number {
  const a = new Date(`${earlierISO}T00:00:00Z`).getTime();
  const b = new Date(`${laterISO}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function formatOverduePhrase(days: number): string {
  if (days <= 0) return 'Due today — did you pay it?';
  if (days === 1) return 'Due yesterday — did you pay it?';
  if (days < 14) return `Due ${days} days ago — did you pay it?`;
  const weeks = Math.round(days / 7);
  return `Due ${weeks}w ago — did you pay it?`;
}

function formatSourceQuestion(source: Transaction['source']): string {
  switch (source) {
    case 'siri':
      return 'From Siri — verify the amount';
    case 'email':
      return 'Imported from email — looks right?';
    case 'phone':
      return 'Imported from phone — looks right?';
    case 'folder':
      return 'Imported from inbox — looks right?';
    case 'todoist':
      return 'Imported from Todoist — looks right?';
    default:
      return 'Flagged for review — looks right?';
  }
}

function truncateLabel(text: string, maxLen = 28): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Computes structured verification cues, decision group, plain-English question,
 * contextual primary action, and bulk-confirm eligibility for a single unverified transaction.
 */
export function analyzeTransactionReview({
  tx,
  today,
  hasAccounts,
  rules = DEFAULT_REVIEW_RULES,
  recurringById,
  futureMatch,
  recurringMatch,
  projectItemMatch,
  projectSuggestion,
}: AnalyzeReviewInput): ReviewAnalysis {
  const reasons: ReviewReasonKind[] = [];

  const isMissingAmount = !Number.isFinite(tx.amount) || tx.amount <= 0;
  const isSiriCapture = tx.source === 'siri';
  const isOverdueUnpaid = !tx.paid && !tx.ignored && tx.date <= today;
  const overdueDays = isOverdueUnpaid ? diffDaysISO(tx.date, today) : 0;

  const needsAccountField =
    rules.missingAccount &&
    hasAccounts &&
    !tx.accountId &&
    tx.type !== 'transfer' &&
    tx.type !== 'investment';

  const isAutomatedImport =
    tx.source === 'email' || tx.source === 'phone' || tx.source === 'folder' || tx.source === 'todoist';

  const isMissingCategory = rules.missingCategory && !tx.category && tx.type !== 'transfer';

  // Critical decision cues (block Confirm Ready)
  if (isMissingAmount) reasons.push('missing_amount');
  if (isOverdueUnpaid && rules.dueRecurringAndPlanned) reasons.push('overdue_unpaid');
  if (isSiriCapture && rules.siriCaptures && !isMissingAmount) reasons.push('siri_amount');
  if (futureMatch && rules.potentialMatches) reasons.push('future_match');
  if (projectItemMatch && rules.potentialMatches) reasons.push('project_item_match');
  if (recurringMatch && rules.potentialMatches) reasons.push('recurring_match');
  if (projectSuggestion && rules.uncertainProjects) reasons.push('project_suggestion');

  // Secondary / detail cues
  if (needsAccountField) reasons.push('missing_account');
  if (tx.recurringId && tx.needsReview) reasons.push('recurring_linked');
  if (isAutomatedImport && rules.otherAutomatedImports) reasons.push('imported_capture');
  if (isMissingCategory) reasons.push('missing_category');

  // Fallback when needsReview is explicitly true
  if (reasons.length === 0) {
    if (isOverdueUnpaid) {
      reasons.push('overdue_unpaid');
    } else if (isSiriCapture) {
      reasons.push('siri_amount');
    } else if (isAutomatedImport) {
      reasons.push('imported_capture');
    } else {
      reasons.push('manual_review');
    }
  }

  const primaryReason = reasons[0];

  const urgency: ReviewUrgency =
    primaryReason === 'missing_amount' ||
    primaryReason === 'siri_amount' ||
    primaryReason === 'overdue_unpaid' ||
    primaryReason === 'future_match' ||
    primaryReason === 'project_item_match' ||
    primaryReason === 'recurring_match' ||
    primaryReason === 'project_suggestion'
      ? 'critical'
      : primaryReason === 'missing_category'
        ? 'polish'
        : 'check';

  const groupMap: Record<ReviewReasonKind, ReviewDecisionGroup> = {
    overdue_unpaid: 'due_payment',
    missing_amount: 'check_amount',
    siri_amount: 'check_amount',
    future_match: 'confirm_match',
    project_item_match: 'confirm_match',
    recurring_match: 'confirm_match',
    project_suggestion: 'assign_project',
    missing_account: 'missing_details',
    recurring_linked: 'missing_details',
    imported_capture: 'missing_details',
    manual_review: 'missing_details',
    missing_category: 'missing_details',
  };

  const rankMap: Record<ReviewReasonKind, number> = {
    overdue_unpaid: 0,
    missing_amount: 1,
    siri_amount: 2,
    future_match: 3,
    project_item_match: 4,
    recurring_match: 5,
    project_suggestion: 6,
    missing_account: 7,
    recurring_linked: 8,
    imported_capture: 9,
    manual_review: 10,
    missing_category: 11,
  };

  let question = 'Looks right?';
  let primaryAction: ReviewPrimaryAction = 'confirm';

  switch (primaryReason) {
    case 'missing_amount':
      question = isSiriCapture ? 'From Siri — amount missing' : 'Amount missing — enter what you paid';
      primaryAction = 'check_amount';
      break;
    case 'siri_amount':
      question = 'From Siri — check the amount';
      primaryAction = 'check_amount';
      break;
    case 'overdue_unpaid':
      question = formatOverduePhrase(overdueDays);
      primaryAction = 'paid';
      break;
    case 'future_match':
      question = futureMatch
        ? `Matches planned "${truncateLabel(futureMatch.transaction.description)}"?`
        : 'Matches a planned transaction?';
      primaryAction = 'merge_future';
      break;
    case 'project_item_match':
      question = projectItemMatch
        ? `Matches "${truncateLabel(projectItemMatch.item.description)}" in ${truncateLabel(projectItemMatch.project.name, 20)}?`
        : 'Matches a project item?';
      primaryAction = 'merge_project_item';
      break;
    case 'recurring_match':
      question = recurringMatch
        ? `Matches recurring "${truncateLabel(recurringMatch.recurring.description)}"?`
        : 'Matches a recurring rule?';
      primaryAction = 'link_recurring';
      break;
    case 'project_suggestion':
      question = projectSuggestion
        ? projectSuggestion.recommendedEstimate
          ? `Assign to ${truncateLabel(projectSuggestion.project.name, 20)} › ${truncateLabel(projectSuggestion.recommendedEstimate.description, 20)}?`
          : `Assign to ${truncateLabel(projectSuggestion.project.name, 24)}?`
        : 'Assign to a project?';
      primaryAction = 'assign_project';
      break;
    case 'missing_account':
      question = 'Which account was this paid from?';
      primaryAction = 'pick_account';
      break;
    case 'recurring_linked': {
      const ruleName = tx.recurringId ? recurringById?.get(tx.recurringId)?.description : undefined;
      question = ruleName
        ? `Linked to "${truncateLabel(ruleName)}" — looks right?`
        : 'Linked to recurring — looks right?';
      primaryAction = 'confirm';
      break;
    }
    case 'imported_capture':
      question = formatSourceQuestion(tx.source);
      primaryAction = 'confirm';
      break;
    case 'missing_category':
      question = 'Add a category?';
      primaryAction = 'confirm';
      break;
    case 'manual_review':
    default:
      question = 'Looks right?';
      primaryAction = 'confirm';
      break;
  }

  const fieldCues: ReviewFieldCues = {
    amount: isMissingAmount || isSiriCapture || isOverdueUnpaid,
    date: isOverdueUnpaid,
    account: needsAccountField,
    project: Boolean(projectSuggestion && rules.uncertainProjects),
    category: isMissingCategory,
  };

  return {
    urgency,
    group: groupMap[primaryReason],
    primaryReason,
    reasons,
    priorityRank: rankMap[primaryReason],
    question,
    primaryAction,
    blocksBulkConfirm: urgency === 'critical',
    fieldCues,
    overdueDays,
  };
}

/**
 * Sorts unverified transactions by urgency rank (critical -> check -> polish),
 * then newest date first.
 */
export function sortByReviewUrgency<T extends { tx: Transaction; analysis: ReviewAnalysis }>(
  items: T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.analysis.priorityRank !== b.analysis.priorityRank) {
      return a.analysis.priorityRank - b.analysis.priorityRank;
    }
    if (a.tx.date !== b.tx.date) {
      return b.tx.date.localeCompare(a.tx.date);
    }
    return (b.tx.createdAt ?? '').localeCompare(a.tx.createdAt ?? '');
  });
}
