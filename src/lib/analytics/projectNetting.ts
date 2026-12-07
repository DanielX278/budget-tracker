/**
 * Project netting (reimbursement cancellation) helper.
 *
 * When a project has both revenues and expenses in the active range,
 * the overlapping portion `min(revenue, expense)` cancels out so that
 * reimbursed projects do not artificially inflate both revenue and expense bars.
 *
 * Running cash balances are NEVER altered by netting — only flow bars,
 * category expense totals, and gross flow averages.
 */

export interface ProjectFlowTotals {
  revenue: number;
  expense: number;
}

export interface ProjectNettingFactor {
  /** Multiplier in [0, 1] to apply to this project's revenue bars */
  revenueScale: number;
  /** Multiplier in [0, 1] to apply to this project's expense & category bars */
  expenseScale: number;
  /** Amount cancelled out (min(revenue, expense)) */
  cancelled: number;
}

export function computeProjectNettingFactors(
  projectTotals: Map<string, ProjectFlowTotals>,
): Map<string, ProjectNettingFactor> {
  const factors = new Map<string, ProjectNettingFactor>();

  for (const [projectId, totals] of projectTotals.entries()) {
    const rev = Math.max(0, totals.revenue);
    const exp = Math.max(0, totals.expense);
    const cancelled = Math.min(rev, exp);
    const revenueScale = rev > 0 ? Math.max(0, (rev - cancelled) / rev) : 1;
    const expenseScale = exp > 0 ? Math.max(0, (exp - cancelled) / exp) : 1;
    factors.set(projectId, { revenueScale, expenseScale, cancelled });
  }

  return factors;
}
