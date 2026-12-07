/**
 * Lightweight SOTA personal-finance forecasting engine.
 *
 * Hybrid Structural + Damped ETS (Holt-Winters) model:
 *  1. Operates on canonical monthly variable/discretionary expense history
 *     (committed recurring, unpaid, and project items are handled deterministically).
 *  2. MAD winsorization dampens one-off outliers.
 *  3. Empirical-Bayes shrinkage seasonality (activated when >= 12 months exist).
 *  4. Damped-trend exponential smoothing (phi = 0.85) with lightweight Huber-loss
 *     grid search over (alpha, beta).
 *  5. Asymmetric residual quantiles (P15 / P85) scaled analytically with horizon
 *     for realistic right-skewed uncertainty bands and Optimistic/Pessimistic scenarios.
 *  6. EWMA category shares so category-breakdown mode stays realistic in the future.
 */

export interface MonthlyExpenseInput {
  /** Canonical 'YYYY-MM' key */
  monthKey: string;
  /** 0-11 calendar month index */
  monthIndex: number;
  /** Total variable (non-project, non-recurring) paid expense in base currency */
  amount: number;
  /** Per-category breakdown of variable expense in this month */
  byCategory: Record<string, number>;
}

export interface MonthlyForecastPoint {
  /** Expected variable expense for this calendar month (base currency, >= 0) */
  expected: number;
  /** Optimistic (P15) variable expense for this month (base currency, >= 0) */
  lowExpense: number;
  /** Pessimistic (P85) variable expense for this month (base currency, >= 0) */
  highExpense: number;
  /** Per-category expected variable expense */
  byCategory: Record<string, number>;
}

export interface VariableExpenseForecast {
  /** Whether there was enough history to produce a statistical forecast */
  hasModel: boolean;
  /** Fitted ETS parameters */
  alpha: number;
  beta: number;
  phi: number;
  /** Fitted terminal deseasonalized level & trend (monthly) */
  level: number;
  trend: number;
  /** 1-step residual quantiles (qLow <= 0, qHigh >= 0) */
  qLow: number;
  qHigh: number;
  /** Recency-weighted category shares summing to 1 (empty if no categories) */
  categoryShares: Record<string, number>;
  /** Forecast variable expense for a future month h >= 1 steps ahead of last full month */
  forMonth: (monthIndex: number, stepsAhead: number) => MonthlyForecastPoint;
  /**
   * Cumulative asymmetric cash-balance offsets after `monthsAhead` (>= 0) months:
   *  - `upside`: positive delta above base balance (optimistic = spending less)
   *  - `downside`: positive magnitude below base balance (pessimistic = spending more)
   */
  cumulativeBalanceBand: (monthsAhead: number) => { upside: number; downside: number };
}

const PHI = 0.85;
const SEASONAL_MIN_MONTHS = 12;
const SEASONAL_SHRINKAGE_K = 2;
const ALPHA_GRID = [0.2, 0.35, 0.5, 0.7];
const BETA_GRID = [0.0, 0.08, 0.2];

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function mad(xs: number[]): number {
  if (xs.length === 0) return 0;
  const med = median(xs);
  const absDevs = xs.map(x => Math.abs(x - med));
  return median(absDevs);
}

export function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const pos = Math.max(0, Math.min(1, q)) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function huberLoss(err: number, delta: number): number {
  const abs = Math.abs(err);
  if (abs <= delta) return 0.5 * err * err;
  return delta * (abs - 0.5 * delta);
}

/**
 * Fits a damped ETS(A, Ad, N/M) model to monthly variable expense history.
 */
export function fitVariableExpenseForecast(history: MonthlyExpenseInput[]): VariableExpenseForecast {
  const empty: VariableExpenseForecast = {
    hasModel: false,
    alpha: 0.35,
    beta: 0,
    phi: PHI,
    level: 0,
    trend: 0,
    qLow: 0,
    qHigh: 0,
    categoryShares: {},
    forMonth: () => ({ expected: 0, lowExpense: 0, highExpense: 0, byCategory: {} }),
    cumulativeBalanceBand: () => ({ upside: 0, downside: 0 }),
  };

  if (history.length === 0) return empty;

  const rawAmounts = history.map(h => Math.max(0, h.amount));
  const totalRaw = rawAmounts.reduce((s, x) => s + x, 0);
  if (totalRaw <= 0) return empty;

  // 1. MAD winsorization (cap extreme right-tail one-off spikes when n >= 4)
  const med = median(rawAmounts);
  const sigmaMad = 1.4826 * mad(rawAmounts);
  const upperCap = history.length >= 4
    ? (sigmaMad > 0 ? med + 2.5 * sigmaMad : Math.max(med * 2.5, 1))
    : Infinity;
  const winsorized = rawAmounts.map(x => Math.min(x, upperCap));

  // 2. Shrinkage seasonality (when >= 12 months exist)
  const seasonalFactors = new Array<number>(12).fill(1);
  if (history.length >= SEASONAL_MIN_MONTHS) {
    const baseMean = winsorized.reduce((s, x) => s + x, 0) / winsorized.length;
    if (baseMean > 0) {
      const sums = new Array<number>(12).fill(0);
      const counts = new Array<number>(12).fill(0);
      for (let i = 0; i < history.length; i++) {
        const m = history[i].monthIndex;
        sums[m] += winsorized[i] / baseMean;
        counts[m] += 1;
      }
      for (let m = 0; m < 12; m++) {
        if (counts[m] > 0) {
          const rawFactor = sums[m] / counts[m];
          const shrunk = (counts[m] * rawFactor + SEASONAL_SHRINKAGE_K * 1.0) / (counts[m] + SEASONAL_SHRINKAGE_K);
          // Clamp seasonal multiplier to a sensible range [0.65, 1.5]
          seasonalFactors[m] = Math.max(0.65, Math.min(1.5, shrunk));
        }
      }
      const meanFactor = seasonalFactors.reduce((s, x) => s + x, 0) / 12;
      if (meanFactor > 0) {
        for (let m = 0; m < 12; m++) seasonalFactors[m] /= meanFactor;
      }
    }
  }

  // Deseasonalized series
  const deseasonalized = winsorized.map((y, i) => y / seasonalFactors[history[i].monthIndex]);

  // 3. Fit damped Holt's method (ETS(A, Ad, N))
  const runETS = (alpha: number, beta: number) => {
    let level = deseasonalized[0];
    let trend = beta > 0 && deseasonalized.length >= 2
      ? (deseasonalized[1] - deseasonalized[0]) * 0.5
      : 0;
    const residuals: number[] = [];
    const huberDelta = Math.max(sigmaMad, 0.15 * med, 1);
    let loss = 0;

    for (let t = 1; t < deseasonalized.length; t++) {
      const predDeseason = Math.max(0, level + PHI * trend);
      const predSeasonal = predDeseason * seasonalFactors[history[t].monthIndex];
      // Evaluate residual against raw (unwinsorized) actual so uncertainty reflects real spend
      const rawErr = rawAmounts[t] - predSeasonal;
      residuals.push(rawErr);
      loss += huberLoss(deseasonalized[t] - predDeseason, huberDelta);

      const prevLevel = level;
      level = alpha * deseasonalized[t] + (1 - alpha) * predDeseason;
      trend = beta * (level - prevLevel) + (1 - beta) * PHI * trend;
    }

    return { level: Math.max(0, level), trend, residuals, loss };
  };

  let bestAlpha = 0.4;
  let bestBeta = 0.0;
  let bestFit = runETS(bestAlpha, bestBeta);

  if (deseasonalized.length >= 4) {
    let bestLoss = Infinity;
    for (const alpha of ALPHA_GRID) {
      for (const beta of BETA_GRID) {
        const fit = runETS(alpha, beta);
        if (fit.loss < bestLoss) {
          bestLoss = fit.loss;
          bestAlpha = alpha;
          bestBeta = beta;
          bestFit = fit;
        }
      }
    }
  }

  // 4. Asymmetric residual quantiles (P15 / P85)
  let qLow: number;
  let qHigh: number;
  if (bestFit.residuals.length >= 4) {
    qLow = Math.min(0, quantile(bestFit.residuals, 0.15));
    qHigh = Math.max(0, quantile(bestFit.residuals, 0.85));
    // Ensure a small floor when history is almost constant
    if (qHigh - qLow < bestFit.level * 0.05) {
      qLow = -0.1 * bestFit.level;
      qHigh = 0.12 * bestFit.level;
    }
  } else {
    // Short-history fallback: slightly right-skewed personal spend band
    const ref = Math.max(bestFit.level, med);
    qLow = -0.18 * ref;
    qHigh = 0.25 * ref;
  }

  // 5. EWMA category shares (lambda = 0.35)
  const catWeights: Record<string, number> = {};
  const lambda = 0.35;
  for (let i = 0; i < history.length; i++) {
    const age = history.length - 1 - i;
    const w = Math.pow(1 - lambda, age);
    for (const [cat, amt] of Object.entries(history[i].byCategory)) {
      if (amt <= 0) continue;
      catWeights[cat] = (catWeights[cat] || 0) + amt * w;
    }
  }
  const totalCatWeight = Object.values(catWeights).reduce((s, x) => s + x, 0);
  const categoryShares: Record<string, number> = {};
  if (totalCatWeight > 0) {
    for (const [cat, w] of Object.entries(catWeights)) {
      categoryShares[cat] = w / totalCatWeight;
    }
  }

  // Analytical per-step scale factor for damped ETS
  const stepScale = (h: number): number => {
    if (h <= 1) return 1;
    let sumSq = 0;
    for (let j = 1; j < h; j++) {
      const c = bestAlpha * Math.pow(PHI, j);
      sumSq += c * c;
    }
    return Math.sqrt(1 + sumSq);
  };

  const forMonth = (monthIndex: number, stepsAhead: number): MonthlyForecastPoint => {
    const h = Math.max(1, stepsAhead);
    const dampedSum = PHI * (1 - Math.pow(PHI, h)) / (1 - PHI);
    const deseasonPred = Math.max(0, bestFit.level + dampedSum * bestFit.trend);
    const factor = seasonalFactors[((monthIndex % 12) + 12) % 12] ?? 1;
    const expected = Math.max(0, deseasonPred * factor);

    const scale = stepScale(h);
    const lowExpense = Math.max(0, expected + qLow * scale);
    const highExpense = Math.max(expected, expected + qHigh * scale);

    const byCategory: Record<string, number> = {};
    if (expected > 0) {
      for (const [cat, share] of Object.entries(categoryShares)) {
        const val = expected * share;
        if (val > 0) byCategory[cat] = val;
      }
    }

    return { expected, lowExpense, highExpense, byCategory };
  };

  const cumulativeBalanceBand = (monthsAhead: number): { upside: number; downside: number } => {
    if (monthsAhead <= 0) return { upside: 0, downside: 0 };
    const fullMonths = Math.floor(monthsAhead);
    const frac = monthsAhead - fullMonths;
    let sumScaleSq = 0;
    for (let k = 1; k <= fullMonths; k++) {
      const s = stepScale(k);
      sumScaleSq += s * s;
    }
    if (frac > 0) {
      const s = stepScale(fullMonths + 1);
      sumScaleSq += frac * s * s;
    }
    const cumScale = Math.sqrt(sumScaleSq);
    return {
      // Optimistic balance = spending less (qLow is negative, so -qLow > 0)
      upside: Math.abs(qLow) * cumScale,
      // Pessimistic balance = spending more (qHigh is positive)
      downside: Math.abs(qHigh) * cumScale,
    };
  };

  return {
    hasModel: true,
    alpha: bestAlpha,
    beta: bestBeta,
    phi: PHI,
    level: bestFit.level,
    trend: bestFit.trend,
    qLow,
    qHigh,
    categoryShares,
    forMonth,
    cumulativeBalanceBand,
  };
}

/**
 * Returns the number of days in a calendar month (year, 0-indexed month).
 */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Checks whether a historical paid expense transaction likely corresponds to an
 * active recurring expense rule so we don't double-count committed bills in the
 * variable/discretionary forecast layer.
 */
export function isLikelyRecurringExpense(
  tx: { description: string; originalDescription?: string; amount: number; currency: string; recurringId?: string },
  recurringExpenses: Array<{ id?: string; description: string; matchAliases?: string[]; amount: number; currency: string; variableAmount?: boolean }>,
): boolean {
  if (recurringExpenses.length === 0) return false;
  if (tx.recurringId && recurringExpenses.some(rt => rt.id && rt.id === tx.recurringId)) {
    return true;
  }

  const txDescs = [tx.description, tx.originalDescription]
    .filter((s): s is string => Boolean(s && s.trim()))
    .map(s => s.trim().toLowerCase());
  if (txDescs.length === 0) return false;

  for (const rt of recurringExpenses) {
    const rtPatterns = [rt.description, ...(rt.matchAliases ?? [])]
      .filter((s): s is string => Boolean(s && s.trim()))
      .map(s => s.trim().toLowerCase());

    for (const rtDesc of rtPatterns) {
      for (const txDesc of txDescs) {
        const descMatch =
          txDesc === rtDesc ||
          (rtDesc.length >= 3 && txDesc.includes(rtDesc)) ||
          (txDesc.length >= 3 && rtDesc.includes(txDesc));
        if (!descMatch) continue;

        if (rt.variableAmount) return true;
        if (txDesc === rtDesc) return true;
        if (tx.currency === rt.currency && rt.amount > 0) {
          const ratio = tx.amount / rt.amount;
          if (ratio >= 0.75 && ratio <= 1.25) return true;
        }
      }
    }
  }
  return false;
}
