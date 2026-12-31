import { amountInCurrency } from './billPayments';
import { addDaysIso } from './dates';
import type { PlannedItem, PlannedStatus, Transaction } from './types';

// Pure rule for matching a planned bill to a transaction the user already recorded.
// Linking never creates or changes a transaction: a bill is either linked to an existing one or posted
// (which creates a new one), never both.

export function normTitle(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Days either side of the due date in which a transaction can count as this bill.
function windowDays(item: PlannedItem): number {
  if (item.repeatEvery === 'weekly') return 3;
  if (item.repeatEvery === 'monthly') return 7;
  if (item.repeatEvery === 'yearly') return 15;
  return 7;
}

export function occurrenceWindow(item: PlannedItem): { from: string; to: string } {
  const d = windowDays(item);
  return { from: addDaysIso(item.dueOn, -d), to: addDaysIso(item.dueOn, d) };
}

export function isBillMatch(
  item: PlannedItem,
  tx: Transaction,
  txTagIds: string[],
  linkedTxIds: ReadonlySet<string>,
): boolean {
  if (item.status !== 'planned') return false;
  if (tx.type !== item.type) return false;
  if (item.paidMinor !== 0 || item.paidByFriendId) return false;
  if (amountInCurrency(tx, item.currency) !== item.amountMinor) return false;
  if (normTitle(tx.title) !== normTitle(item.title)) return false;
  if (item.matchTagId && !txTagIds.includes(item.matchTagId)) return false;
  const { from, to } = occurrenceWindow(item);
  if (tx.occurredOn < from || tx.occurredOn > to) return false;
  if (linkedTxIds.has(tx.id)) return false;
  return true;
}

function dayDistance(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.abs(Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000;
}

// One-to-one links. Items go earliest due first; each takes the closest free transaction.
// When the two closest candidates are equally close, no link is made so the user decides.
export function autoLinks(
  items: PlannedItem[],
  txs: Transaction[],
  tagsByTx: Record<string, string[]> | Map<string, string[]>,
  linkedTxIds: ReadonlySet<string>,
): { plannedId: string; txId: string }[] {
  const tagsOf = (id: string): string[] =>
    (tagsByTx instanceof Map ? tagsByTx.get(id) : tagsByTx[id]) ?? [];
  const used = new Set<string>(linkedTxIds);
  const out: { plannedId: string; txId: string }[] = [];
  const ordered = items
    .filter((p) => p.status === 'planned')
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.id < b.id ? -1 : 1));
  for (const item of ordered) {
    const cands = txs
      .filter((tx) => isBillMatch(item, tx, tagsOf(tx.id), used))
      .map((tx) => ({ tx, dist: dayDistance(tx.occurredOn, item.dueOn) }))
      .sort((a, b) => a.dist - b.dist);
    if (cands.length === 0) continue;
    if (cands.length > 1 && cands[0].dist === cands[1].dist) continue;
    used.add(cands[0].tx.id);
    out.push({ plannedId: item.id, txId: cands[0].tx.id });
  }
  return out;
}

// Legacy whole-bill status changes (bill_payments now tracks partial payments). Link records the existing transaction; unlink and skip never touch any transaction.
export const transitions = {
  link(txId: string): { status: PlannedStatus; postedTxId: string } {
    return { status: 'posted', postedTxId: txId };
  },
  unlink(): { status: PlannedStatus; postedTxId: null } {
    return { status: 'planned', postedTxId: null };
  },
  skip(): { status: PlannedStatus } {
    return { status: 'skipped' };
  },
};
