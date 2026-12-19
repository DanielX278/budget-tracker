export type Currency =
  | 'CHF' | 'EUR' | 'USD' | 'GBP'
  | 'JPY' | 'KRW' | 'TRY' | 'CNY'
  | 'AUD' | 'CAD' | 'SEK' | 'NOK' | 'DKK'
  | 'PLN' | 'CZK' | 'HUF' | 'RON' | 'BGN'
  | 'BRL' | 'MXN' | 'INR' | 'ZAR'
  | 'SGD' | 'HKD' | 'NZD' | 'THB' | 'IDR'
  | 'MYR' | 'PHP' | 'ILS' | 'ISK';

export type TransactionType = 'expense' | 'revenue' | 'investment' | 'transfer';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'fortnightly' | 'monthly' | 'yearly';
export type CurrencyMode = 'hardcoded' | 'live';
export type CurrencyDisplayMode = 'symbol' | 'code';

/** Currencies shown first in selectors */
export const COMMON_CURRENCIES: Currency[] = ['CHF', 'EUR', 'USD', 'GBP'];

/** Full list of selectable currencies */
export const SUPPORTED_CURRENCIES: Currency[] = [
  'CHF', 'EUR', 'USD', 'GBP',
  'JPY', 'KRW', 'TRY', 'CNY',
  'AUD', 'CAD', 'SEK', 'NOK', 'DKK',
  'PLN', 'CZK', 'HUF', 'RON', 'BGN',
  'BRL', 'MXN', 'INR', 'ZAR',
  'SGD', 'HKD', 'NZD', 'THB', 'IDR',
  'MYR', 'PHP', 'ILS', 'ISK',
];

/** Human-readable currency names */
export const CURRENCY_NAMES: Record<Currency, string> = {
  CHF: 'Swiss Franc', EUR: 'Euro', USD: 'US Dollar', GBP: 'British Pound',
  JPY: 'Japanese Yen', KRW: 'Korean Won', TRY: 'Turkish Lira', CNY: 'Chinese Yuan',
  AUD: 'Australian Dollar', CAD: 'Canadian Dollar', SEK: 'Swedish Krona',
  NOK: 'Norwegian Krone', DKK: 'Danish Krone',
  PLN: 'Polish Złoty', CZK: 'Czech Koruna', HUF: 'Hungarian Forint',
  RON: 'Romanian Leu', BGN: 'Bulgarian Lev',
  BRL: 'Brazilian Real', MXN: 'Mexican Peso', INR: 'Indian Rupee',
  ZAR: 'South African Rand',
  SGD: 'Singapore Dollar', HKD: 'Hong Kong Dollar', NZD: 'New Zealand Dollar',
  THB: 'Thai Baht', IDR: 'Indonesian Rupiah',
  MYR: 'Malaysian Ringgit', PHP: 'Philippine Peso', ILS: 'Israeli Shekel',
  ISK: 'Icelandic Króna',
};

/** Standard symbols for currencies that have one (others fall back to their ISO code) */
export const CURRENCY_SYMBOLS: Partial<Record<Currency, string>> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  JPY: '¥',
  KRW: '₩',
  TRY: '₺',
  CNY: 'CN¥',
  AUD: 'A$',
  CAD: 'CA$',
  BRL: 'R$',
  MXN: 'MX$',
  INR: '₹',
  SGD: 'S$',
  HKD: 'HK$',
  NZD: 'NZ$',
  THB: '฿',
  PHP: '₱',
  ILS: '₪',
};

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  balance: number;
  excludeFromProjection?: boolean;
}

export interface Project {
  id: string;
  name: string;
  archived?: boolean;
  archivedAt?: string; // Optional ISO timestamp when the project was archived
  ignored?: boolean;
  startDate?: string; // Optional ISO date string (YYYY-MM-DD)
  endDate?: string; // Optional ISO date string (YYYY-MM-DD)
  emergencyPercent?: number; // Optional emergency contingency percentage (e.g. 10 for +10%) while unlocked
  budgetBaseline?: number; // Optional locked initial total estimate snapshot
  budgetBaselineCurrency?: Currency; // Currency in which budgetBaseline was captured
  budgetLockedAt?: string; // Optional ISO date string (YYYY-MM-DD) when the plan was locked
  defaultCurrency?: Currency; // Default currency for new items/budgets in this project
  skippedEstimateIds?: string[]; // Recurring estimate IDs skipped during this project's dated span
}

export interface ProjectItem {
  id: string;
  projectId: string;
  description: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  paid: boolean;
  paidDate?: string;
  date?: string; // Optional expected or original date
  ignored?: boolean;
  reconciled?: boolean;
  linkedTransactionId?: string;
  isEstimate?: boolean;
  isEmergency?: boolean; // Special emergency buffer estimate
  excludeFromEmergency?: boolean; // For estimates: opt out of having overbudget absorbed by project's Emergency buffer
  closed?: boolean; // For estimates: releases unused remainder from unpaid cashflow
  parentEstimateId?: string;
  amountFormula?: string;
  category?: string;
  accountId?: string;
  originalDescription?: string; // Original planned or scraped description before rename/merge
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  date: string; // ISO date string
  paid: boolean;
  category?: string;
  projectId?: string;
  estimateBudgetId?: string;
  ignored?: boolean;
  reconciled?: boolean;
  source?: 'manual' | 'todoist' | 'email' | 'phone' | 'folder' | 'siri';
  accountId?: string;
  toAccountId?: string; // Destination account for 'transfer' or optional destination for 'investment' transactions
  needsReview?: boolean;
  createdAt?: string; // ISO timestamp for same-day ordering (not displayed)
  recurringId?: string; // Link to RecurringTransaction rule
  originalDescription?: string; // Raw scraped/original description before rename
  matchAliases?: string[]; // Alternate names that match this planned transaction
  variableAmount?: boolean; // When true, match alternate names regardless of amount difference
}

export interface RecurringTransaction {
  id: string;
  description: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  frequency: RecurrenceFrequency;
  startDate: string; // ISO date string
  anchorDate?: string; // Optional ISO date string resetting future cycle schedule from a manual early payment
  endDate?: string; // Optional end date
  category?: string;
  projectId?: string;
  estimateBudgetId?: string;
  ignored?: boolean;
  accountId?: string;
  toAccountId?: string; // Destination account for 'transfer' or optional destination for 'investment' recurring transactions
  matchAliases?: string[]; // Raw scraped/merchant names that map to this recurring rule
  variableAmount?: boolean; // When true, match alias regardless of amount difference
  isEstimate?: boolean; // Living/baseline spending or revenue estimate: never written as past tx, prorated daily in projections
  ignoreDuringProjectDays?: boolean; // When true (for estimates), exclude days covered by active projects with dates
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
}
