import type { Account, FriendPayment, PlannedItem, Repayment, Split, Transaction } from './types';
import { accountBalances, netWorth } from './ledger';

// What a change would do to net worth, for the warning shown before the user confirms.

export function deleteAccountImpact(
  accounts: Account[],
  transactions: Transaction[],
  repayments: Repayment[],
  friendPayments: FriendPayment[],
  accountId: string,
): { payments: number; netWorthDelta: number; blocked: boolean } {
  const before = netWorth(accountBalances(accounts, transactions, repayments, friendPayments), accounts);
  const remainingAccounts = accounts.filter((a) => a.id !== accountId);
  const removedTx = transactions.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
  const remainingTx = transactions.filter((t) => t.accountId !== accountId && t.toAccountId !== accountId);
  const remainingRep = repayments.filter((r) => r.accountId !== accountId);
  const remainingFp = friendPayments.filter((p) => p.accountId !== accountId);
  const after = netWorth(accountBalances(remainingAccounts, remainingTx, remainingRep, remainingFp), remainingAccounts);
  const blocked =
    repayments.some((r) => r.accountId === accountId) ||
    friendPayments.some((p) => p.accountId === accountId) ||
    transactions.some((t) => t.accountId === accountId && t.paidByFriendId !== null);
  return { payments: removedTx.length, netWorthDelta: after - before, blocked };
}

// Changing an opening balance moves net worth by exactly the difference.
export function openingChangeImpact(oldMinor: number, newMinor: number): number {
  return newMinor - oldMinor;
}

// What deleting the selected payments would remove or change beyond the payments themselves.
export function bulkDeleteImpact(
  ids: string[],
  transactions: Transaction[],
  splits: Split[],
  repayments: Repayment[],
  planned: PlannedItem[],
): { count: number; splitCount: number; repaymentCount: number; friendPaidCount: number; postedPlannedCount: number } {
  const selected = new Set(ids);
  const picked = transactions.filter((t) => selected.has(t.id));
  const splitIds = new Set(splits.filter((s) => selected.has(s.transactionId)).map((s) => s.id));
  return {
    count: picked.length,
    splitCount: picked.filter((t) => splits.some((s) => s.transactionId === t.id)).length,
    repaymentCount: repayments.filter((r) => splitIds.has(r.splitId)).length,
    friendPaidCount: picked.filter((t) => t.paidByFriendId !== null).length,
    postedPlannedCount: planned.filter((p) => p.paymentTxIds.some((id) => selected.has(id))).length,
  };
}
