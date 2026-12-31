import { fromMinor } from '../domain/money';
import type { Snapshot } from './repository';

const esc = (v: string | number | null | undefined): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// One row per transaction. Amounts are in major units (e.g. 12.50), as a spreadsheet expects.
// Split links are exported as a friend name and share columns, not as live links. Tags are joined with "; ".
export function buildCsv(snap: Snapshot): string {
  const accounts = new Map(snap.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(snap.categories.map((c) => [c.id, c.name]));
  const friends = new Map(snap.friends.map((f) => [f.id, f.name]));
  // A split with several friends has one Split per friend. Their names and shares are joined with "; " in order.
  const splitsByTx = new Map<string, typeof snap.splits>();
  for (const s of snap.splits) splitsByTx.set(s.transactionId, [...(splitsByTx.get(s.transactionId) ?? []), s]);
  const tagNames = new Map(snap.tags.map((t) => [t.id, t.name]));
  const tagsByTx = new Map<string, string[]>();
  for (const l of snap.transactionTags) {
    const name = tagNames.get(l.tagId);
    if (name) tagsByTx.set(l.transactionId, [...(tagsByTx.get(l.transactionId) ?? []), name]);
  }

  const lines = [
    ['date', 'time', 'type', 'title', 'category', 'account', 'to_account', 'amount', 'currency', 'your_share', 'friend', 'friend_share', 'tags']
      .join(','),
  ];
  for (const tx of [...snap.transactions].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.occurredTime.localeCompare(b.occurredTime))) {
    const shares = splitsByTx.get(tx.id) ?? [];
    const split = shares[0];
    lines.push(
      [
        tx.occurredOn,
        tx.occurredTime,
        tx.type,
        tx.title,
        tx.categoryId ? categories.get(tx.categoryId) : '',
        accounts.get(tx.accountId),
        tx.toAccountId ? accounts.get(tx.toAccountId) : '',
        fromMinor(tx.amountMinor, tx.currency),
        tx.currency,
        split ? fromMinor(split.yourShareMinor, tx.currency) : '',
        shares.map((sh) => friends.get(sh.friendId) ?? '').join('; '),
        shares.map((sh) => fromMinor(sh.friendShareMinor, tx.currency)).join('; '),
        (tagsByTx.get(tx.id) ?? []).join('; '),
      ]
        .map(esc)
        .join(','),
    );
  }
  return lines.join('\n');
}

// One row per friend event: a split (what the friend owes), a repayment from the friend, or a payment to the friend.
export function buildFriendActivityCsv(snap: Snapshot): string {
  const accounts = new Map(snap.accounts.map((a) => [a.id, a.name]));
  const friends = new Map(snap.friends.map((f) => [f.id, f.name]));
  const txById = new Map(snap.transactions.map((t) => [t.id, t]));
  const splitById = new Map(snap.splits.map((s) => [s.id, s]));
  const currency = (code: string | undefined) => code ?? '';
  type Line = { date: string; cells: (string | number)[] };
  const out: Line[] = [];

  for (const s of snap.splits) {
    const tx = txById.get(s.transactionId);
    if (!tx) continue;
    out.push({
      date: tx.occurredOn,
      cells: [tx.occurredOn, 'split', friends.get(s.friendId) ?? '', fromMinor(s.friendShareMinor, tx.currency), tx.currency, accounts.get(tx.accountId) ?? '', tx.title],
    });
  }
  for (const r of snap.repayments) {
    const split = splitById.get(r.splitId);
    const tx = split ? txById.get(split.transactionId) : undefined;
    if (!split || !tx) continue;
    out.push({
      date: r.occurredOn,
      cells: [r.occurredOn, 'repayment', friends.get(split.friendId) ?? '', fromMinor(r.amountMinor, tx.currency), currency(tx.currency), accounts.get(r.accountId) ?? '', [r.method, r.reference].filter(Boolean).join(' ')],
    });
  }
  for (const p of snap.friendPayments) {
    const account = snap.accounts.find((a) => a.id === p.accountId);
    out.push({
      date: p.occurredOn,
      cells: [p.occurredOn, 'friend_payment', friends.get(p.friendId) ?? '', account ? fromMinor(p.amountMinor, account.currency) : p.amountMinor, currency(account?.currency), account?.name ?? '', p.note],
    });
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return [['date', 'kind', 'friend', 'amount', 'currency', 'account', 'detail'].join(','), ...out.map((l) => l.cells.map(esc).join(','))].join('\n');
}
