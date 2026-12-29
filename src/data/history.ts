import type * as SQLite from 'expo-sqlite';
import { getDb } from './db';

// Undo and redo for data changes. Before each change, a snapshot of the data tables is stored.
// Undo restores the latest snapshot and keeps the current state for redo. Settings are not included.

const TABLES = ['accounts', 'categories', 'friends', 'transactions', 'splits', 'repayments', 'friend_payments'] as const;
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
async function restoreRows(db: SQLite.SQLiteDatabase, payload: string): Promise<void> {
  const data = JSON.parse(payload) as Snapshot;
  for (const t of [...TABLES].reverse()) await db.runAsync(`DELETE FROM ${t}`);
  for (const t of TABLES) {
    for (const row of data[t] ?? []) {
      const cols = Object.keys(row);
      await db.runAsync(
        `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        ...(cols.map((k) => row[k]) as (string | number | null)[]),
      );
    }
  }
}

async function step(from: 'undo' | 'redo'): Promise<string | null> {
  const db = await getDb();
  const to = from === 'undo' ? 'redo' : 'undo';
  const entry = await db.getFirstAsync<{ id: number; label: string; payload: string }>(
    'SELECT id, label, payload FROM history WHERE stack = ? ORDER BY id DESC LIMIT 1',
    from,
  );
  if (!entry) return null;
  await db.withTransactionAsync(async () => {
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
  });
  return entry.label;
}

export function undoLast(): Promise<string | null> {
  return step('undo');
}

export function redoLast(): Promise<string | null> {
  return step('redo');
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
