import type { Account, TransactionType } from './types';

export type CashflowEffectiveType = 'expense' | 'revenue' | 'investment' | null;

/**
 * Resolves how a transaction or recurring transaction impacts visible cash flow.
 *
 * - Regular expense / revenue:
 *   - If linked to an excluded (hidden) account, returns `null` (does not impact visible cash flow).
 *   - Otherwise returns its own `type` ('expense' | 'revenue').
 * - Investments (`type === 'investment'`):
 *   - Without `toAccountId` (external / "out in the air"):
 *     - If `accountId` is excluded, returns `null`; otherwise returns `'investment'`.
 *   - With optional `toAccountId` (investment fund tracked as an account):
 *     - Visible/Overall -> Excluded: counts as `'investment'` (money leaving visible cash flow into investment).
 *     - Excluded -> Visible: counts as `'revenue'` (money returning from excluded investment account to visible cash flow).
 *     - Visible/Overall -> Visible or Excluded -> Excluded: returns `null` (neutral for visible cash flow).
 * - Transfers (`type === 'transfer'`):
 *   - Visible -> Hidden: counts as 'expense' (money leaving visible cash flow).
 *   - Hidden -> Visible: counts as 'revenue' (money entering visible cash flow).
 *   - Visible -> Visible or Hidden -> Hidden: returns `null` (neutral internal transfer).
 */
export function getEffectiveCashflowType(
  tx: { type: TransactionType; accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): CashflowEffectiveType {
  if (tx.type === 'transfer') {
    const fromAcc = tx.accountId ? accountById.get(tx.accountId) : undefined;
    const toAcc = tx.toAccountId ? accountById.get(tx.toAccountId) : undefined;

    const fromVisible = fromAcc ? !fromAcc.excludeFromProjection : true;
    const toVisible = toAcc ? !toAcc.excludeFromProjection : true;

    if (fromVisible && !toVisible) return 'expense';
    if (!fromVisible && toVisible) return 'revenue';
    return null;
  }

  if (tx.type === 'investment') {
    const fromAcc = tx.accountId ? accountById.get(tx.accountId) : undefined;
    if (!tx.toAccountId) {
      if (fromAcc?.excludeFromProjection) return null;
      return 'investment';
    }
    const toAcc = accountById.get(tx.toAccountId);
    const fromVisible = fromAcc ? !fromAcc.excludeFromProjection : true;
    const toVisible = toAcc ? !toAcc.excludeFromProjection : true;

    if (fromVisible && !toVisible) return 'investment';
    if (!fromVisible && toVisible) return 'revenue';
    return null;
  }

  if (tx.accountId) {
    const acc = accountById.get(tx.accountId);
    if (acc?.excludeFromProjection) return null;
  }
  return tx.type;
}

/**
 * Returns true if a transfer is neutral (same visibility on both ends:
 * visible <-> visible, or hidden <-> hidden).
 */
export function isNeutralTransfer(
  tx: { type: TransactionType; accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): boolean {
  return tx.type === 'transfer' && getEffectiveCashflowType(tx, accountById) === null;
}

/**
 * Returns true if a paid transaction's effect on visible cash flow is already
 * reflected in the stored balance of a visible account.
 */
export function isLinkedToVisibleAccount(
  tx: { type: TransactionType; accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): boolean {
  if (tx.type === 'transfer' || (tx.type === 'investment' && tx.toAccountId)) {
    const fromAcc = tx.accountId ? accountById.get(tx.accountId) : undefined;
    const toAcc = tx.toAccountId ? accountById.get(tx.toAccountId) : undefined;
    return Boolean(
      (fromAcc && !fromAcc.excludeFromProjection) ||
      (toAcc && !toAcc.excludeFromProjection),
    );
  }
  if (!tx.accountId) return false;
  const acc = accountById.get(tx.accountId);
  return Boolean(acc && !acc.excludeFromProjection);
}

/**
 * Returns true for an investment with no source account ("overall funds")
 * transferring into a visible destination account. When paid and unreconciled,
 * the destination account's balance increases by +amount while no source account
 * is decremented, so currentCash must subtract amount to keep total visible cash
 * consistent.
 */
export function isUnlinkedSourceToVisibleDest(
  tx: { type: TransactionType; accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): boolean {
  if (tx.type !== 'investment' || tx.accountId || !tx.toAccountId) return false;
  const toAcc = accountById.get(tx.toAccountId);
  return Boolean(toAcc && !toAcc.excludeFromProjection);
}

/**
 * Builds a concise "From -> To" label for a transfer.
 */
export function formatTransferAccounts(
  tx: { accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): string {
  const fromName = tx.accountId ? accountById.get(tx.accountId)?.name : undefined;
  const toName = tx.toAccountId ? accountById.get(tx.toAccountId)?.name : undefined;
  if (fromName && toName) return `${fromName} → ${toName}`;
  if (fromName) return `${fromName} → ?`;
  if (toName) return `? → ${toName}`;
  return 'Transfer';
}

/**
 * Builds a concise account-route label for an investment when optional source
 * and/or destination accounts are set. Returns `undefined` when neither is set
 * so the badge falls back to "Investment".
 */
export function formatInvestmentAccounts(
  tx: { accountId?: string; toAccountId?: string },
  accountById: Map<string, Account>,
): string | undefined {
  const fromName = tx.accountId ? accountById.get(tx.accountId)?.name : undefined;
  const toName = tx.toAccountId ? accountById.get(tx.toAccountId)?.name : undefined;
  if (fromName && toName) return `${fromName} → ${toName}`;
  if (fromName) return fromName;
  if (toName) return `→ ${toName}`;
  return undefined;
}
