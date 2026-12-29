import { fromMinor } from '../domain/money';
import type { Snapshot } from './repository';

// One row per transaction. Amounts are in major units (e.g. 12.50), as a spreadsheet expects.
// Split links are exported as a friend name and share columns, not as live links.
export function buildCsv(snap: Snapshot): string {
  const esc = (v: string | number | null | undefined): string => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const accounts = new Map(snap.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(snap.categories.map((c) => [c.id, c.name]));
  const friends = new Map(snap.friends.map((f) => [f.id, f.name]));
  const splitByTx = new Map(snap.splits.map((s) => [s.transactionId, s]));

  const lines = [
    ['date', 'type', 'title', 'category', 'account', 'to_account', 'amount', 'currency', 'your_share', 'friend', 'friend_share']
      .join(','),
  ];
  for (const tx of [...snap.transactions].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))) {
    const split = splitByTx.get(tx.id);
    lines.push(
      [
        tx.occurredOn,
        tx.type,
        tx.title,
        tx.categoryId ? categories.get(tx.categoryId) : '',
        accounts.get(tx.accountId),
        tx.toAccountId ? accounts.get(tx.toAccountId) : '',
        fromMinor(tx.amountMinor, tx.currency),
        tx.currency,
        split ? fromMinor(split.yourShareMinor, tx.currency) : '',
        split ? friends.get(split.friendId) : '',
        split ? fromMinor(split.friendShareMinor, tx.currency) : '',
      ]
        .map(esc)
        .join(','),
    );
  }
  return lines.join('\n');
}
