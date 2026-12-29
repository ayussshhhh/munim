import type { Account, Category, Friend, Split, Transaction } from './types';

// Id lookups over loaded rows. Pure helpers shared by screens.

export function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((r) => [r.id, r]));
}

export interface TxView {
  tx: Transaction;
  category: Category | undefined;
  account: Account | undefined;
  toAccount: Account | undefined;
  split: Split | undefined;
  friend: Friend | undefined;
}

// Joins one transaction with its category, accounts, split and friend.
export function viewOf(
  tx: Transaction,
  maps: {
    categories: Map<string, Category>;
    accounts: Map<string, Account>;
    splitByTx: Map<string, Split>;
    friends: Map<string, Friend>;
  },
): TxView {
  const split = maps.splitByTx.get(tx.id);
  return {
    tx,
    category: tx.categoryId ? maps.categories.get(tx.categoryId) : undefined,
    account: maps.accounts.get(tx.accountId),
    toAccount: tx.toAccountId ? maps.accounts.get(tx.toAccountId) : undefined,
    split,
    friend: split ? maps.friends.get(split.friendId) : undefined,
  };
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
