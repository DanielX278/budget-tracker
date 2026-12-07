import type { Account } from './types';

function escapeRegex(str: string): string {
  return str.split('').map(char => ("-[]{}/()*+?.^$|\\".includes(char) ? String.fromCharCode(92) + char : char)).join('');
}

const STOP_WORDS = new Set([
  'bank', 'account', 'checking', 'current', 'savings',
  'card', 'main', 'konto', 'compte', 'conto', 'debit',
  'credit', 'the', 'and', 'for', 'via', 'from', 'with',
]);

/**
 * Identifies the account tied to a transaction.
 * 1. Checks explicit `accountId` first.
 * 2. If not found or empty, inspects the transaction description for matches with account names or key identifiers.
 * 3. Returns the matching Account or undefined if none is identified.
 */
export function identifyAccountForTransaction(
  tx: { accountId?: string; description?: string },
  accounts: Account[]
): Account | undefined {
  if (!accounts || accounts.length === 0) return undefined;

  // 1. Direct match by accountId
  if (tx.accountId) {
    const directMatch = accounts.find(a => a.id === tx.accountId);
    if (directMatch) return directMatch;
  }

  if (!tx.description) return undefined;

  const desc = tx.description.toLowerCase();

  // 2. Full account name match (e.g. "UBS Main", "Revolut", "UniCredit")
  for (const acc of accounts) {
    const name = acc.name.trim().toLowerCase();
    if (!name || name.length < 2) continue;

    // Word-boundary match: (^|[^a-z0-9])name([^a-z0-9]|$)
    const regex = new RegExp('(^|[^a-z0-9])' + escapeRegex(name) + '([^a-z0-9]|$)', 'i');
    if (regex.test(desc)) {
      return acc;
    }
  }

  // 3. Significant distinct words from account name (length >= 3, not generic stop words)
  for (const acc of accounts) {
    const tokens = acc.name
      .toLowerCase()
      .split(/[\s_\-–—/]+/)
      .map(t => t.trim())
      .filter(t => t.length >= 3 && !STOP_WORDS.has(t));

    for (const token of tokens) {
      const regex = new RegExp('(^|[^a-z0-9])' + escapeRegex(token) + '([^a-z0-9]|$)', 'i');
      if (regex.test(desc)) {
        return acc;
      }
    }
  }

  return undefined;
}
