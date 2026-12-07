import type {
  Currency,
  Project,
  ProjectItem,
  RecurringTransaction,
  Transaction,
  TransactionType,
} from './types';
import { findMatchingRecurringRule } from './recurring-matcher';
import {
  buildMergedTransaction,
  findBestFutureMatch,
  findBestRecurringOccurrenceMatch,
  type FutureMatchCandidate,
  type RecurringOccurrenceMatchCandidate,
} from './future-matcher';
import {
  findBestProjectItemMatch,
  findBestProjectSuggestion,
  type ProjectItemMatch,
  type ProjectSuggestion,
} from './project-matcher';

export type SimulatedOutcomeKind =
  | 'recurring-auto'
  | 'future-unpaid'
  | 'recurring-occurrence'
  | 'project-item'
  | 'project-suggestion'
  | 'none';

export interface MatchPipelineWorld {
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  projects: Project[];
  projectItems: ProjectItem[];
  useProjectCategories: boolean;
}

export interface SimulatedIncomingTx {
  id: string;
  source: 'todoist' | 'email';
  rawPreview: string;
  description: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  date: string;
  category?: string;
}

export interface MatchPipelineResult {
  outcome: SimulatedOutcomeKind;
  matchedRecurringRule: RecurringTransaction | null;
  futureMatch: FutureMatchCandidate | null;
  recurringOccurrenceMatch: RecurringOccurrenceMatchCandidate | null;
  projectItemMatch: ProjectItemMatch | null;
  projectSuggestion: ProjectSuggestion | null;
  /** Resulting transaction as it would be created by Todoist/email import */
  importedTx: Transaction;
}

export interface SimulatorScenario {
  id: string;
  title: string;
  subtitle: string;
  expectedOutcome: SimulatedOutcomeKind;
  explanation: string;
  incoming: SimulatedIncomingTx;
}

export interface SandboxDataset {
  world: MatchPipelineWorld;
  scenarios: SimulatorScenario[];
}

function addDaysIso(base: Date, offsetDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Runs the exact same matching pipeline used during Todoist / email receipt
 * import and Dashboard / TransactionsManager review banners, strictly in memory.
 */
export function evaluateMatchPipeline(
  incoming: SimulatedIncomingTx,
  world: MatchPipelineWorld,
): MatchPipelineResult {
  const matchedRecurringRule =
    world.recurringTransactions.length > 0
      ? findMatchingRecurringRule(
          {
            description: incoming.description,
            amount: incoming.amount,
            currency: incoming.currency,
            type: incoming.type,
          },
          world.recurringTransactions,
        )
      : null;

  const finalDescription = matchedRecurringRule
    ? matchedRecurringRule.description
    : incoming.description;
  const originalDescription =
    matchedRecurringRule &&
    matchedRecurringRule.description.trim().toLowerCase() !== incoming.description.trim().toLowerCase()
      ? incoming.description
      : undefined;
  const effectiveCategory = matchedRecurringRule?.category ?? incoming.category;

  const futureMatch =
    !matchedRecurringRule && world.transactions.length > 0
      ? findBestFutureMatch(
          {
            id: incoming.id,
            description: incoming.description,
            amount: incoming.amount,
            currency: incoming.currency,
            type: incoming.type,
            date: incoming.date,
            category: effectiveCategory,
          },
          world.transactions,
        )
      : null;

  const recurringOccurrenceMatch =
    !matchedRecurringRule && !futureMatch && world.recurringTransactions.length > 0
      ? findBestRecurringOccurrenceMatch(
          {
            id: incoming.id,
            description: incoming.description,
            amount: incoming.amount,
            currency: incoming.currency,
            type: incoming.type,
            date: incoming.date,
            category: effectiveCategory,
          },
          world.recurringTransactions,
          world.transactions,
        )
      : null;

  const hasProjectContext = world.projects.length > 0;

  const projectItemMatch =
    !matchedRecurringRule && !futureMatch && !recurringOccurrenceMatch && hasProjectContext
      ? findBestProjectItemMatch(
          {
            id: incoming.id,
            description: finalDescription,
            originalDescription,
            amount: incoming.amount,
            currency: incoming.currency,
            type: incoming.type,
            date: incoming.date,
            category: effectiveCategory,
          },
          world.projects,
          world.projectItems,
          { useProjectCategories: world.useProjectCategories },
        )
      : null;

  const projectSuggestion =
    !matchedRecurringRule &&
    !futureMatch &&
    !recurringOccurrenceMatch &&
    !projectItemMatch &&
    hasProjectContext
      ? findBestProjectSuggestion(
          {
            id: incoming.id,
            description: finalDescription,
            originalDescription,
            amount: incoming.amount,
            currency: incoming.currency,
            type: incoming.type,
            date: incoming.date,
            category: effectiveCategory,
          },
          world.projects,
          world.projectItems,
          world.transactions,
          { useProjectCategories: world.useProjectCategories },
        )
      : null;

  const outcome: SimulatedOutcomeKind = matchedRecurringRule
    ? 'recurring-auto'
    : futureMatch
      ? 'future-unpaid'
      : recurringOccurrenceMatch
        ? 'recurring-occurrence'
        : projectItemMatch
          ? 'project-item'
          : projectSuggestion
            ? 'project-suggestion'
            : 'none';

  const importedTx: Transaction = {
    id: incoming.id,
    date: incoming.date,
    description: finalDescription,
    originalDescription,
    amount: incoming.amount,
    currency: incoming.currency,
    type: incoming.type,
    paid: true,
    source: incoming.source,
    needsReview:
      Boolean(matchedRecurringRule) ||
      Boolean(futureMatch) ||
      Boolean(recurringOccurrenceMatch) ||
      Boolean(projectItemMatch) ||
      Boolean(projectSuggestion) ||
      incoming.source === 'email' ||
      !effectiveCategory,
    category: effectiveCategory,
    projectId: matchedRecurringRule?.projectId ?? projectSuggestion?.project.id,
    estimateBudgetId:
      matchedRecurringRule?.estimateBudgetId ?? projectSuggestion?.recommendedEstimate?.id,
    recurringId: matchedRecurringRule?.id,
  };

  return {
    outcome,
    matchedRecurringRule,
    futureMatch,
    recurringOccurrenceMatch,
    projectItemMatch,
    projectSuggestion,
    importedTx,
  };
}

/**
 * Helper to simulate merging an incoming sandbox transaction with an unpaid
 * planned transaction in memory.
 */
export function simulateMergeWithUnpaidTx(
  incomingTx: Transaction,
  unpaidTx: Transaction,
  useFutureName: boolean = false,
): Transaction {
  return buildMergedTransaction(incomingTx, unpaidTx, { useFutureName });
}

/**
 * Generates a complete, self-contained fake sandbox world + 8 realistic
 * incoming Todoist/email scenarios covering every matching sub-case and
 * negative control, anchored to `referenceDate` (defaults to today).
 */
export function buildSandboxDataset(
  currency: Currency = 'CHF',
  referenceDate: Date = new Date(),
): SandboxDataset {
  const today = addDaysIso(referenceDate, 0);

  const projects: Project[] = [
    {
      id: 'sim-proj-rome',
      name: 'Rome Conference',
      startDate: addDaysIso(referenceDate, 10),
      endDate: addDaysIso(referenceDate, 14),
    },
    {
      id: 'sim-proj-milan',
      name: 'Milan Weekend',
      startDate: addDaysIso(referenceDate, 5),
      endDate: addDaysIso(referenceDate, 7),
    },
  ];

  const projectItems: ProjectItem[] = [
    {
      id: 'sim-est-flights',
      projectId: 'sim-proj-rome',
      description: 'Flights',
      amount: 500,
      currency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      category: 'Flights',
    },
    {
      id: 'sim-item-outbound',
      projectId: 'sim-proj-rome',
      description: 'Outbound Flight',
      amount: 245,
      currency,
      type: 'expense',
      paid: false,
      parentEstimateId: 'sim-est-flights',
      date: addDaysIso(referenceDate, 10),
      category: 'Flights',
    },
    {
      id: 'sim-est-meals',
      projectId: 'sim-proj-milan',
      description: 'Meals',
      amount: 180,
      currency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      category: 'Dining',
    },
    {
      id: 'sim-est-transport',
      projectId: 'sim-proj-milan',
      description: 'Local Transport',
      amount: 60,
      currency,
      type: 'expense',
      paid: false,
      isEstimate: true,
      category: 'Transport',
    },
  ];

  const recurringTransactions: RecurringTransaction[] = [
    {
      id: 'sim-rt-sbb',
      description: 'SBB GA Monthly',
      amount: 355,
      currency,
      type: 'expense',
      frequency: 'monthly',
      startDate: addDaysIso(referenceDate, -30),
      category: 'Transport',
      matchAliases: ['SBB CFF FFS'],
    },
    {
      id: 'sim-rt-gym',
      description: 'Gym Membership',
      amount: 89,
      currency,
      type: 'expense',
      frequency: 'monthly',
      startDate: addDaysIso(referenceDate, 2),
      category: 'Health',
    },
    {
      id: 'sim-rt-cloud',
      description: 'Cloud Storage',
      amount: 12,
      currency,
      type: 'expense',
      frequency: 'monthly',
      startDate: addDaysIso(referenceDate, 0),
      category: 'Subscriptions',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'sim-tx-dentist-unpaid',
      description: 'Dentist appointment',
      amount: 140,
      currency,
      type: 'expense',
      date: addDaysIso(referenceDate, 3),
      paid: false,
      category: 'Health',
    },
    {
      id: 'sim-tx-insurance-overdue',
      description: 'Auto Insurance Bill',
      amount: 200,
      currency,
      type: 'expense',
      date: addDaysIso(referenceDate, -4),
      paid: false,
      category: 'Bills',
    },
    {
      id: 'sim-tx-coop-paid',
      description: 'Coop Groceries',
      amount: 42.5,
      currency,
      type: 'expense',
      date: addDaysIso(referenceDate, -2),
      paid: true,
      category: 'Groceries',
    },
    {
      id: 'sim-tx-cloud-fulfilled',
      description: 'Cloud Storage',
      amount: 12,
      currency,
      type: 'expense',
      date: addDaysIso(referenceDate, -1),
      paid: true,
      category: 'Subscriptions',
      recurringId: 'sim-rt-cloud',
    },
  ];

  const scenarios: SimulatorScenario[] = [
    {
      id: 'sc-future-exact',
      title: '1. Future Unpaid Expense (Exact Price)',
      subtitle: 'Todoist notification with a different merchant name matches an upcoming unpaid entry.',
      expectedOutcome: 'future-unpaid',
      explanation: 'Exact price (140) within ±14 days matches unpaid "Dentist appointment" (+3d) even though the scraped merchant name differs.',
      incoming: {
        id: 'sim-inc-1',
        source: 'todoist',
        rawPreview: `Google Wallet · Paid ${currency} 140.00 at Zahnarztpraxis Bahnhof`,
        description: 'Zahnarztpraxis Bahnhof',
        amount: 140,
        currency,
        type: 'expense',
        date: today,
      },
    },
    {
      id: 'sc-overdue-unpaid',
      title: '2. Overdue Unpaid Expense (Name + Similar Price)',
      subtitle: 'Email receipt matches a recently passed unpaid transaction whose price changed slightly.',
      expectedOutcome: 'future-unpaid',
      explanation: 'Name similarity ("Auto Insurance") + price within ±20% (+9%) matches overdue unpaid "Auto Insurance Bill" (-4d).',
      incoming: {
        id: 'sim-inc-2',
        source: 'email',
        rawPreview: `Receipt from AXA · Auto Insurance Renewal · Total ${currency} 218.00`,
        description: 'AXA Auto Insurance Renewal',
        amount: 218,
        currency,
        type: 'expense',
        date: today,
        category: 'Bills',
      },
    },
    {
      id: 'sc-paid-negative',
      title: '3. Guardrail: Already-Paid Past Expense',
      subtitle: 'Same amount & merchant as a paid expense 2 days ago — must NOT suggest a merge.',
      expectedOutcome: 'none',
      explanation: 'Already-paid transactions are skipped immediately so a new Todoist expense never gets matched to a previous paid purchase.',
      incoming: {
        id: 'sim-inc-3',
        source: 'todoist',
        rawPreview: `Google Wallet · Paid ${currency} 42.50 at Coop City`,
        description: 'Coop City',
        amount: 42.5,
        currency,
        type: 'expense',
        date: today,
        category: 'Groceries',
      },
    },
    {
      id: 'sc-recurring-alias',
      title: '4. Recurring Rule Auto-Link (Alias Match)',
      subtitle: 'Todoist scrape matches a saved alias on a recurring rule and auto-links immediately.',
      expectedOutcome: 'recurring-auto',
      explanation: 'Alias "SBB CFF FFS" + amount within ±10% auto-links to "SBB GA Monthly" and preserves the raw scraped name.',
      incoming: {
        id: 'sim-inc-4',
        source: 'todoist',
        rawPreview: `Apple Pay · ${currency} 355.00 at SBB CFF FFS`,
        description: 'SBB CFF FFS',
        amount: 355,
        currency,
        type: 'expense',
        date: today,
      },
    },
    {
      id: 'sc-recurring-occurrence',
      title: '5. Unfulfilled Recurring Occurrence (Alias Missed)',
      subtitle: 'Email receipt has an unknown merchant name, but matches an upcoming recurring charge.',
      expectedOutcome: 'recurring-occurrence',
      explanation: 'No alias matched, so the occurrence matcher detected unfulfilled "Gym Membership" (89, due in +2d) and suggests linking it.',
      incoming: {
        id: 'sim-inc-5',
        source: 'email',
        rawPreview: `Email Receipt · POS FITNESS AG ZURICH · ${currency} 89.00`,
        description: 'POS FITNESS AG ZURICH',
        amount: 89,
        currency,
        type: 'expense',
        date: today,
      },
    },
    {
      id: 'sc-recurring-fulfilled-negative',
      title: '6. Guardrail: Already-Fulfilled Recurring Cycle',
      subtitle: 'Same price as a recurring rule that was already paid yesterday — must NOT re-suggest.',
      expectedOutcome: 'none',
      explanation: 'The current monthly cycle of "Cloud Storage" (12) is already fulfilled by a linked paid transaction (-1d), so no duplicate suggestion fires.',
      incoming: {
        id: 'sim-inc-6',
        source: 'todoist',
        rawPreview: `Google Wallet · Paid ${currency} 12.00 at Digital Store`,
        description: 'Digital Store',
        amount: 12,
        currency,
        type: 'expense',
        date: today,
        category: 'Shopping',
      },
    },
    {
      id: 'sc-project-item',
      title: '7. Planned Project Sub-Item (Pre-Trip Booking)',
      subtitle: 'Flight email receipt booked 10 days before a trip matches a planned project sub-item.',
      expectedOutcome: 'project-item',
      explanation: 'Exact price (245) + Flights category matches unpaid sub-item "Rome Conference › Flights › Outbound Flight" even before trip start.',
      incoming: {
        id: 'sim-inc-7',
        source: 'email',
        rawPreview: `SWISS Booking Confirmation · ZRH → FCO · ${currency} 245.00`,
        description: 'SWISS International Air Lines',
        amount: 245,
        currency,
        type: 'expense',
        date: today,
        category: 'Flights',
      },
    },
    {
      id: 'sc-project-suggestion',
      title: '8. Active Project & Estimate Suggestion',
      subtitle: 'Dining expense during an active trip date range recommends the project & Meals estimate.',
      expectedOutcome: 'project-suggestion',
      explanation: 'Date (+6d) falls inside "Milan Weekend" (+5d to +7d) and category "Dining" matches the "Meals" estimate budget.',
      incoming: {
        id: 'sim-inc-8',
        source: 'todoist',
        rawPreview: `Google Wallet · Paid ${currency} 48.00 at Trattoria Brera`,
        description: 'Trattoria Brera',
        amount: 48,
        currency,
        type: 'expense',
        date: addDaysIso(referenceDate, 6),
        category: 'Dining',
      },
    },
  ];

  return {
    world: {
      transactions,
      recurringTransactions,
      projects,
      projectItems,
      useProjectCategories: true,
    },
    scenarios,
  };
}

export function formatOutcomeLabel(outcome: SimulatedOutcomeKind): string {
  switch (outcome) {
    case 'recurring-auto':
      return 'Recurring Auto-Link';
    case 'future-unpaid':
      return 'Unpaid Transaction Match';
    case 'recurring-occurrence':
      return 'Recurring Occurrence Suggestion';
    case 'project-item':
      return 'Project Sub-Item Match';
    case 'project-suggestion':
      return 'Project / Estimate Suggestion';
    case 'none':
      return 'No Match (Standalone)';
  }
}
