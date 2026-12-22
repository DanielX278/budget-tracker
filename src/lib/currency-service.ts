import type { Currency, CurrencyDisplayMode, CurrencyMode } from './types';
import { COMMON_CURRENCIES, CURRENCY_SYMBOLS, SUPPORTED_CURRENCIES } from './types';

// ─── Hardcoded fallback rates (all relative to CHF) ──────────────────

const HARDCODED_TO_CHF: Record<string, number> = {
  CHF: 1,
  EUR: 0.9500,
  USD: 0.8900,
  GBP: 1.1299,
  JPY: 0.0059,
  KRW: 0.00064,
  TRY: 0.0244,
  CNY: 0.1220,
  AUD: 0.5550,
  CAD: 0.6400,
  SEK: 0.0810,
  NOK: 0.0790,
  DKK: 0.1275,
  PLN: 0.2200,
  CZK: 0.0380,
  HUF: 0.0024,
  RON: 0.1900,
  BGN: 0.4860,
  BRL: 0.1520,
  MXN: 0.0510,
  INR: 0.0104,
  ZAR: 0.0470,
  SGD: 0.6500,
  HKD: 0.1130,
  NZD: 0.5100,
  THB: 0.0250,
  IDR: 0.000054,
  MYR: 0.1870,
  PHP: 0.0152,
  ILS: 0.2400,
  ISK: 0.0064,
};

function hardcodedConvert(amount: number, from: Currency, to: Currency): number {
  const fromRate = HARDCODED_TO_CHF[from];
  const toRate = HARDCODED_TO_CHF[to];
  if (fromRate && toRate) {
    // from → CHF → to
    return amount * (fromRate / toRate);
  }
  return amount; // unknown currency, return as-is
}

// ─── Settings persistence ────────────────────────────────────────────

const MODE_KEY = 'budgetTracker_currencyMode';
export const BASE_CURRENCY_KEY = 'budgetTracker_baseCurrency';
const CURRENCY_DISPLAY_KEY = 'budgetTracker_currencyDisplay';

let cachedCurrencyDisplayMode: CurrencyDisplayMode | null = null;

export function getCurrencyDisplayMode(): CurrencyDisplayMode {
  if (cachedCurrencyDisplayMode) return cachedCurrencyDisplayMode;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(CURRENCY_DISPLAY_KEY);
      if (stored === 'symbol' || stored === 'code') {
        cachedCurrencyDisplayMode = stored;
        return stored;
      }
    }
  } catch { /* ignore */ }
  cachedCurrencyDisplayMode = 'symbol';
  return 'symbol';
}

export function setCurrencyDisplayMode(mode: CurrencyDisplayMode): void {
  cachedCurrencyDisplayMode = mode;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CURRENCY_DISPLAY_KEY, mode);
    }
  } catch { /* ignore */ }
}

export function resetCurrencyDisplayModeCache(): void {
  cachedCurrencyDisplayMode = null;
}

export function getBaseCurrency(): Currency {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(BASE_CURRENCY_KEY);
      if (stored && SUPPORTED_CURRENCIES.includes(stored as Currency)) {
        return stored as Currency;
      }
    }
  } catch { /* ignore */ }
  return 'CHF';
}

export function setBaseCurrency(currency: Currency): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BASE_CURRENCY_KEY, currency);
    }
  } catch { /* ignore */ }
}

export function getReferenceCurrency(base: Currency): Currency {
  if (base === 'CHF') return 'EUR';
  if (base === 'EUR') return 'USD';
  return 'EUR';
}

export function getCurrencyMode(): CurrencyMode {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(MODE_KEY);
      if (stored === 'live' || stored === 'hardcoded') return stored;
    }
  } catch { /* ignore */ }
  return 'hardcoded';
}

export function setCurrencyMode(mode: CurrencyMode): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MODE_KEY, mode);
    }
  } catch { /* ignore */ }
}

// ─── Live rates cache ────────────────────────────────────────────────

interface RateCache {
  rates: Record<string, number>;
  base: string;
  fetchedAt: number;
}

export type LiveRateStatus = 'idle' | 'loading' | 'live' | 'fallback';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
let rateCache: RateCache | null = null;
let liveRateStatus: LiveRateStatus = 'idle';

export async function fetchLiveRates(base: Currency = getBaseCurrency()): Promise<Record<string, number>> {
  // Return cached if still fresh
  if (rateCache && rateCache.base === base && Date.now() - rateCache.fetchedAt < CACHE_TTL_MS) {
    liveRateStatus = 'live';
    return rateCache.rates;
  }

  liveRateStatus = 'loading';
  try {
    const response = await fetch(`https://api.frankfurter.app/latest?from=${base}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const rates: Record<string, number> = { [base]: 1, ...data.rates };
    rateCache = { rates, base, fetchedAt: Date.now() };
    liveRateStatus = 'live';
    return rates;
  } catch (error) {
    console.warn('Failed to fetch live rates, falling back to hardcoded:', error);
    liveRateStatus = 'fallback';
    // Build fallback: invert hardcoded CHF rates to base currency
    const baseToChf = HARDCODED_TO_CHF[base] ?? 1;
    const fallback: Record<string, number> = {};
    for (const [cur, chfRate] of Object.entries(HARDCODED_TO_CHF)) {
      fallback[cur] = chfRate / baseToChf;
    }
    fallback[base] = 1;
    return fallback;
  }
}

// ─── Conversion ──────────────────────────────────────────────────────

// Synchronous – uses hardcoded or last-cached live rates
export const convertCurrency = (
  amount: number,
  from: Currency,
  to: Currency
): number => {
  if (from === to) return amount;

  const mode = getCurrencyMode();

  if (mode === 'live' && rateCache) {
    const fromRate = rateCache.rates[from];
    const toRate = rateCache.rates[to];
    if (fromRate && toRate) {
      return amount * (toRate / fromRate);
    }
  }

  // Fallback to hardcoded cross-rate via CHF
  return hardcodedConvert(amount, from, to);
};

// ─── Formatting ──────────────────────────────────────────────────────

export const formatCurrencyLabel = (
  currency: Currency,
  mode: CurrencyDisplayMode = getCurrencyDisplayMode(),
): string => {
  if (mode === 'symbol') {
    return CURRENCY_SYMBOLS[currency] ?? currency;
  }
  return currency;
};

export const formatCurrency = (amount: number, currency: Currency): string => {
  return `${formatCurrencyLabel(currency)} ${amount.toFixed(2)}`;
};

// ─── Helpers for UI ──────────────────────────────────────────────────

export function getDisplayRate(from: Currency, to: Currency): string {
  const mode = getCurrencyMode();
  if (mode === 'live' && rateCache) {
    const fromRate = rateCache.rates[from];
    const toRate = rateCache.rates[to];
    if (fromRate && toRate) return (toRate / fromRate).toFixed(4);
  }
  const result = hardcodedConvert(1, from, to);
  return result.toFixed(4);
}

export function getDisplayRateInfo(
  from: Currency,
  to: Currency,
): { rate: string; mode: CurrencyMode; source: 'live' | 'fixed' | 'loading' | 'fallback' } {
  const mode = getCurrencyMode();
  const fixedRate = hardcodedConvert(1, from, to).toFixed(4);
  if (mode === 'hardcoded') {
    return { rate: fixedRate, mode, source: 'fixed' };
  }
  if (liveRateStatus === 'loading') {
    return { rate: fixedRate, mode, source: 'loading' };
  }
  if (liveRateStatus === 'live' && rateCache) {
    const fromRate = rateCache.rates[from];
    const toRate = rateCache.rates[to];
    if (fromRate && toRate) {
      return { rate: (toRate / fromRate).toFixed(4), mode, source: 'live' };
    }
  }
  return { rate: fixedRate, mode, source: 'fallback' };
}

export function isCommonCurrency(c: Currency): boolean {
  return COMMON_CURRENCIES.includes(c);
}
