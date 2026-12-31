// Transaction filter. Pure: no UI or storage imports. Amounts compare in minor units.
import type { Split, Transaction } from './types';

export interface TxFilter {
  from?: string; // YYYY-MM-DD, inclusive
  to?: string; // YYYY-MM-DD, inclusive
  minMinor?: number;
  maxMinor?: number;
  accountIds: string[];
  categoryIds: string[];
  friendIds: string[];
  hasSplit?: boolean;
}

export const EMPTY_FILTER: TxFilter = { accountIds: [], categoryIds: [], friendIds: [] };

export function isEmptyFilter(f: TxFilter): boolean {
  return filterCount(f) === 0;
}

// Number of active criteria. The date range and the amount range each count once.
export function filterCount(f: TxFilter): number {
  let n = 0;
  if (f.from || f.to) n++;
  if (f.minMinor !== undefined || f.maxMinor !== undefined) n++;
  if (f.accountIds.length) n++;
  if (f.categoryIds.length) n++;
  if (f.friendIds.length) n++;
  if (f.hasSplit !== undefined) n++;
  return n;
}

export function applyTxFilter(txs: Transaction[], splits: Split[], f: TxFilter): Transaction[] {
  if (isEmptyFilter(f)) return txs;
  // A split with several friends has one Split per friend, so collect them per payment.
  const splitByTx = new Map<string, Split[]>();
  for (const s of splits) splitByTx.set(s.transactionId, [...(splitByTx.get(s.transactionId) ?? []), s]);
  return txs.filter((tx) => {
    if (f.from && tx.occurredOn < f.from) return false;
    if (f.to && tx.occurredOn > f.to) return false;
    if (f.minMinor !== undefined && tx.amountMinor < f.minMinor) return false;
    if (f.maxMinor !== undefined && tx.amountMinor > f.maxMinor) return false;
    if (f.accountIds.length && !f.accountIds.includes(tx.accountId) && !(tx.toAccountId && f.accountIds.includes(tx.toAccountId))) {
      return false;
    }
    if (f.categoryIds.length && !(tx.categoryId && f.categoryIds.includes(tx.categoryId))) return false;
    const split = splitByTx.get(tx.id);
    if (f.friendIds.length) {
      const involved = (split && split.some((sp) => f.friendIds.includes(sp.friendId))) || (tx.paidByFriendId && f.friendIds.includes(tx.paidByFriendId));
      if (!involved) return false;
    }
    if (f.hasSplit !== undefined && (split !== undefined) !== f.hasSplit) return false;
    return true;
  });
}
