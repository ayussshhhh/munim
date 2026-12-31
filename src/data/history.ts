import type * as SQLite from 'expo-sqlite';
import { getDb } from './db';

// Undo and redo for data changes. Before each change, a snapshot of the data tables is stored.
// Undo restores the latest snapshot and keeps the current state for redo. Settings are not included.

export const TABLES = [
  'accounts',
  'categories',
  'friends',
  'friend_groups',
  'friend_group_members',
  'transactions',
  'splits',
  'split_shares',
  'repayments',
  'friend_payments',
  'budgets',
  'budget_categories',
  'tags',
  'planned_items',
  'planned_splits',
  'planned_split_shares',
  'bill_payments',
  'transaction_tags',
] as const;
const KEEP = 50; // most recent undo steps kept

type Row = Record<string, unknown>;
type Snapshot = Record<(typeof TABLES)[number], Row[]>;

export interface HistoryEntry {
  id: number;
  stack: 'undo' | 'redo';
  label: string;
  createdAt: string;
}

async function snapshotData(db: SQLite.SQLiteDatabase): Promise<string> {
  const data = {} as Snapshot;
  for (const t of TABLES) data[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t}`);
  return JSON.stringify(data);
}

// Must be called inside the change's own transaction. A new change clears the redo stack.
export async function recordBefore(label: string): Promise<void> {
  const db = await getDb();
  const payload = await snapshotData(db);
  await db.runAsync(
    "INSERT INTO history (stack, label, payload, created_at) VALUES ('undo', ?, ?, ?)",
    label,
    payload,
    new Date().toISOString(),
  );
  await db.runAsync("DELETE FROM history WHERE stack = 'redo'");
  await db.runAsync(
    "DELETE FROM history WHERE stack = 'undo' AND id NOT IN (SELECT id FROM history WHERE stack = 'undo' ORDER BY id DESC LIMIT ?)",
    KEEP,
  );
}

// Replaces all data with a snapshot. Deletes children first and inserts parents first, so foreign keys hold.
// Tables missing from the payload (older snapshots, from before a migration) are left untouched.
export async function restoreRows(db: SQLite.SQLiteDatabase, payload: string): Promise<void> {
  const data = JSON.parse(payload) as Partial<Snapshot>;
  // A payload from before multi-friend splits has no share rows. Rebuild them one per split, with the share id equal
  // to the split id, exactly as the migration does, and point its repayments at them.
  if (data.splits !== undefined && data.split_shares === undefined) {
    data.split_shares = data.splits
      .filter((r) => Number(r.friend_share_minor) > 0)
      .map((r) => ({ id: r.id, split_id: r.id, friend_id: r.friend_id, share_minor: r.friend_share_minor, created_at: r.created_at }));
    const shareIds = new Set(data.split_shares.map((r) => r.id));
    if (data.repayments !== undefined) {
      data.repayments = data.repayments.map((r) => (r.share_id === undefined && shareIds.has(r.split_id as string) ? { ...r, share_id: r.split_id } : r));
    }
  }
  if (data.planned_splits !== undefined && data.planned_split_shares === undefined) {
    data.planned_split_shares = data.planned_splits
      .filter((r) => Number(r.friend_share_minor) > 0)
      .map((r) => ({ id: r.id, planned_split_id: r.id, friend_id: r.friend_id, share_minor: r.friend_share_minor, created_at: r.created_at }));
  }
  // A payload from before bill payments has the post link on the planned row. Move it into bill_payments.
  if (data.planned_items !== undefined && data.bill_payments === undefined) {
    const txIds = data.transactions ? new Set(data.transactions.map((r) => r.id)) : null;
    const linked = data.planned_items.filter((r) => r.posted_tx_id != null && (!txIds || txIds.has(r.posted_tx_id as string)));
    data.bill_payments = linked.map((r) => ({
      id: `bp_${r.id}`,
      planned_id: r.id,
      transaction_id: r.posted_tx_id,
      applied_minor: r.amount_minor,
      kind: r.link_mode == null ? 'posted' : 'linked',
      created_at: r.updated_at,
    }));
    data.planned_items = data.planned_items.map((r) => (r.posted_tx_id != null ? { ...r, posted_tx_id: null } : r));
  }
  const present = TABLES.filter((t) => data[t] !== undefined);
  // planned_items references accounts and categories without cascade, so clear it first even when the payload lacks it.
  if (data.planned_items === undefined) await db.runAsync('DELETE FROM planned_items');
  // planned_splits references friends without cascade, so clear it too when an older payload lacks it.
  if (data.planned_splits === undefined) await db.runAsync('DELETE FROM planned_splits');
  // Group members reference friends without cascade, so clear them when a payload predates groups.
  if (data.friend_group_members === undefined) await db.runAsync('DELETE FROM friend_group_members');
  if (data.friend_groups === undefined) await db.runAsync('DELETE FROM friend_groups');
  // A payload from before budgets existed has no budget rows. Categories are replaced below, which would cascade
  // away budget category filters, so budgets are cleared too (their category rows cascade with them).
  if (data.budgets === undefined) await db.runAsync('DELETE FROM budgets');
  // Payloads from before tags existed have no tag rows. Clear them (transaction_tags cascades with tags).
  if (data.tags === undefined) await db.runAsync('DELETE FROM tags');
  for (const t of [...present].reverse()) await db.runAsync(`DELETE FROM ${t}`);
  for (const t of present) {
    for (const row of data[t] ?? []) {
      const cols = Object.keys(row);
      await db.runAsync(
        `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        ...(cols.map((k) => row[k]) as (string | number | null)[]),
      );
    }
  }
}

// With expectedId, nothing is restored unless that row is still the newest entry on the stack (returns false).
async function step(from: 'undo' | 'redo', expectedId?: number): Promise<string | null | false> {
  const db = await getDb();
  const to = from === 'undo' ? 'redo' : 'undo';
  let result: string | null | false = null;
  await db.withTransactionAsync(async () => {
    const entry = await db.getFirstAsync<{ id: number; label: string; payload: string }>(
      'SELECT id, label, payload FROM history WHERE stack = ? ORDER BY id DESC LIMIT 1',
      from,
    );
    if (!entry) return;
    if (expectedId !== undefined && entry.id !== expectedId) {
      result = false;
      return;
    }
    const current = await snapshotData(db);
    await db.runAsync(
      'INSERT INTO history (stack, label, payload, created_at) VALUES (?, ?, ?, ?)',
      to,
      entry.label,
      current,
      new Date().toISOString(),
    );
    await restoreRows(db, entry.payload);
    await db.runAsync('DELETE FROM history WHERE id = ?', entry.id);
    result = entry.label;
  });
  return result;
}

export async function undoLast(): Promise<string | null> {
  const r = await step('undo');
  return r === false ? null : r;
}

export async function redoLast(): Promise<string | null> {
  const r = await step('redo');
  return r === false ? null : r;
}

// Id of the newest undo entry, or null when there is none.
export async function latestUndoId(): Promise<number | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM history WHERE stack = 'undo' ORDER BY id DESC LIMIT 1",
  );
  return row?.id ?? null;
}

// Undoes the newest change only if it is still expectedId. Otherwise nothing changes and this returns false.
export async function undoIfLatest(expectedId: number): Promise<boolean> {
  return typeof (await step('undo', expectedId)) === 'string';
}

export async function listHistory(): Promise<{ undo: HistoryEntry[]; redo: HistoryEntry[] }> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number; stack: 'undo' | 'redo'; label: string; created_at: string }>(
    'SELECT id, stack, label, created_at FROM history ORDER BY id DESC',
  );
  const map = (r: (typeof rows)[number]): HistoryEntry => ({
    id: r.id,
    stack: r.stack,
    label: r.label,
    createdAt: r.created_at,
  });
  return {
    undo: rows.filter((r) => r.stack === 'undo').map(map),
    redo: rows.filter((r) => r.stack === 'redo').map(map),
  };
}
