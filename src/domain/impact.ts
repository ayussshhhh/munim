import type { Account, Repayment, Transaction } from './types';
import { accountBalances, netWorth } from './ledger';

// What a change would do to net worth, for the warning shown before the user confirms.

export function deleteAccountImpact(
  accounts: Account[],
  transactions: Transaction[],
  repayments: Repayment[],
  accountId: string,
): { payments: number; netWorthDelta: number } {
  const before = netWorth(accountBalances(accounts, transactions, repayments));
  const remainingAccounts = accounts.filter((a) => a.id !== accountId);
  const removedTx = transactions.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
  const remainingTx = transactions.filter((t) => t.accountId !== accountId && t.toAccountId !== accountId);
  const remainingRep = repayments.filter((r) => r.accountId !== accountId);
  const after = netWorth(accountBalances(remainingAccounts, remainingTx, remainingRep));
  return { payments: removedTx.length, netWorthDelta: after - before };
}

// Changing an opening balance moves net worth by exactly the difference.
export function openingChangeImpact(oldMinor: number, newMinor: number): number {
  return newMinor - oldMinor;
}
