/* eslint-disable react-refresh/only-export-components */
import type { TransactionType } from '@/lib/types';

export const CHART = {
  revenue: '#10b981',
  expense: '#ef4444',
  investment: '#eab308',
  cash: '#3b82f6',
  cashSoft: '#6366f1',
  neutral: 'var(--muted-foreground)',
  grid: 'var(--border)',
  axis: 'var(--muted-foreground)',
} as const;

export const CATEGORY_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#06b6d4',
  '#84cc16',
  '#a855f7',
  '#0ea5e9',
  '#22c55e',
  '#eab308',
  '#f43f5e',
  '#6366f1',
];

const DEFAULT_CATEGORY_COLOR_MAP: Record<string, string> = {
  groceries: '#10b981',
  dining: '#f59e0b',
  transport: '#3b82f6',
  entertainment: '#8b5cf6',
  shopping: '#ec4899',
  health: '#f43f5e',
  utilities: '#06b6d4',
  housing: '#f97316',
  other: '#64748b',
  uncategorized: '#64748b',
  uncategorised: '#64748b',
};

export function colorForCategory(name: string, idx?: number): string {
  if (idx !== undefined) return CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length];
  const lower = name?.toLowerCase().trim() || '';
  if (DEFAULT_CATEGORY_COLOR_MAP[lower]) {
    return DEFAULT_CATEGORY_COLOR_MAP[lower];
  }
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return CATEGORY_PALETTE[Math.abs(hash) % CATEGORY_PALETTE.length];
}

export function colorForType(t: TransactionType): string {
  if (t === 'revenue') return CHART.revenue;
  if (t === 'investment') return CHART.investment;
  if (t === 'transfer') return '#64748b';
  return CHART.expense;
}

export const GRADIENT_IDS = {
  revenue: 'analytics-gradient-revenue',
  expense: 'analytics-gradient-expense',
  investment: 'analytics-gradient-investment',
  cash: 'analytics-gradient-cash',
  cashBand: 'analytics-gradient-cashband',
  net: 'analytics-gradient-net',
} as const;

export function ChartGradients() {
  return (
    <defs>
      <linearGradient id={GRADIENT_IDS.revenue} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.revenue} stopOpacity={0.55} />
        <stop offset="100%" stopColor={CHART.revenue} stopOpacity={0} />
      </linearGradient>
      <linearGradient id={GRADIENT_IDS.expense} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.expense} stopOpacity={0} />
        <stop offset="100%" stopColor={CHART.expense} stopOpacity={0.55} />
      </linearGradient>
      <linearGradient id={GRADIENT_IDS.investment} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.investment} stopOpacity={0} />
        <stop offset="100%" stopColor={CHART.investment} stopOpacity={0.5} />
      </linearGradient>
      <linearGradient id={GRADIENT_IDS.cash} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.cash} stopOpacity={0.45} />
        <stop offset="100%" stopColor={CHART.cash} stopOpacity={0} />
      </linearGradient>
      <linearGradient id={GRADIENT_IDS.cashBand} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.cash} stopOpacity={0.22} />
        <stop offset="100%" stopColor={CHART.cash} stopOpacity={0.04} />
      </linearGradient>
      <linearGradient id={GRADIENT_IDS.net} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={CHART.cash} stopOpacity={0.85} />
        <stop offset="100%" stopColor={CHART.cashSoft} stopOpacity={0.85} />
      </linearGradient>
    </defs>
  );
}
