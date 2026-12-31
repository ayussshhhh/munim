import type { Split, Transaction } from './types';

export interface TitleSuggestion {
  categoryId: string | null;
  accountId: string | null;
  friendId: string | null;
  friendIds: string[]; // every friend of the earlier split, empty when it had none
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

function newer(a: Transaction, b: Transaction): boolean {
  const ka = `${a.occurredOn}T${a.occurredTime}|${a.createdAt}`;
  const kb = `${b.occurredOn}T${b.occurredTime}|${b.createdAt}`;
  return ka > kb;
}

// Looks up the most recent payment with the same title (case and spacing ignored), then the most recent one whose
// title starts with what was typed. Transfers are skipped. Returns null when the title is empty or nothing matches.
export function suggestFromTitle(title: string, txs: Transaction[], splits: Split[]): TitleSuggestion | null {
  const q = norm(title);
  if (q.length < 2) return null;
  let exact: Transaction | null = null;
  let prefix: Transaction | null = null;
  for (const t of txs) {
    if (t.type === 'transfer') continue;
    const n = norm(t.title);
    if (!n) continue;
    if (n === q) {
      if (!exact || newer(t, exact)) exact = t;
    } else if (n.startsWith(q)) {
      if (!prefix || newer(t, prefix)) prefix = t;
    }
  }
  const hit = exact ?? prefix;
  if (!hit) return null;
  const shares = splits.filter((s) => s.transactionId === hit.id);
  return {
    categoryId: hit.categoryId,
    accountId: hit.accountId,
    friendId: shares.length > 0 ? shares[0].friendId : null,
    friendIds: shares.map((s) => s.friendId),
  };
}
