import { getDb } from './db';
import { recordBefore, restoreRows, TABLES } from './history';
import { SCHEMA_VERSION } from './schema';
import { AI_KEY_SETTING } from './repository';

// Full local backup: build a versioned JSON document, validate one, and restore it. No UI imports.
// Undo history is not part of a backup.

export const BACKUP_FORMAT = 'munim-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const APP_VERSION = '0.1.1';
// Settings keys that belong to this device and are neither saved nor replaced.
export const DEVICE_SETTING_KEYS = ['backup_dir', 'ai_enabled', ...Object.values(AI_KEY_SETTING), 'app_lock', 'reminders_enabled', 'reminder_days'];

type Row = Record<string, unknown>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  createdAt: string;
  counts: Record<string, number>;
  checksum: string;
  tables: Record<string, Row[]>;
  settings: Record<string, string>;
  holdings: Row[];
}

// 32-bit FNV-1a over UTF-16 code units, as 8 hex digits.
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const payloadOf = (b: Pick<BackupFile, 'tables' | 'settings' | 'holdings'>) =>
  JSON.stringify({ tables: b.tables, settings: b.settings, holdings: b.holdings });

function countsOf(tables: Record<string, Row[]>, holdings: Row[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of Object.keys(tables)) counts[t] = tables[t].length;
  counts.holdings = holdings.length;
  return counts;
}

export async function buildBackup(): Promise<BackupFile> {
  const db = await getDb();
  const tables: Record<string, Row[]> = {};
  for (const t of TABLES) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t}`);
  const holdings = await db.getAllAsync<Row>('SELECT * FROM holdings');
  const settings: Record<string, string> = {};
  for (const r of await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings')) {
    if (!DEVICE_SETTING_KEYS.includes(r.key)) settings[r.key] = r.value;
  }
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    counts: countsOf(tables, holdings),
    checksum: fnv1a(payloadOf({ tables, settings, holdings })),
    tables,
    settings,
    holdings,
  };
}

export async function buildBackupJson(): Promise<string> {
  return JSON.stringify(await buildBackup());
}

// Parses and checks a backup before anything is changed. Throws an Error with a readable message.
export async function parseBackup(text: string): Promise<BackupFile> {
  let b: BackupFile;
  try {
    b = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('This file is not a Munim backup.');
  }
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT) throw new Error('This file is not a Munim backup.');
  if (b.formatVersion !== BACKUP_FORMAT_VERSION) throw new Error('Update Munim to restore this backup.');
  if (!Number.isInteger(b.schemaVersion) || b.schemaVersion < 1) throw new Error('This backup is damaged.');
  if (b.schemaVersion > SCHEMA_VERSION) throw new Error('Update Munim to restore this backup.');
  if (!b.tables || typeof b.tables !== 'object' || !b.settings || typeof b.settings !== 'object' || !Array.isArray(b.holdings) || !b.counts) {
    throw new Error('This backup is damaged.');
  }
  if (fnv1a(payloadOf(b)) !== b.checksum) throw new Error('This backup is damaged (checksum mismatch).');

  const known = new Set<string>(TABLES);
  const db = await getDb();
  const check = async (name: string, rows: unknown) => {
    if (!Array.isArray(rows)) throw new Error('This backup is damaged.');
    if (b.counts[name] !== rows.length) throw new Error('This backup is damaged (row counts differ).');
    const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${name})`);
    const cols = new Set(info.map((c) => c.name));
    for (const row of rows) {
      if (!row || typeof row !== 'object') throw new Error('This backup is damaged.');
      for (const k of Object.keys(row)) {
        if (!cols.has(k)) throw new Error(`This backup has an unknown column (${name}.${k}).`);
      }
    }
  };
  for (const name of Object.keys(b.tables)) {
    if (!known.has(name)) throw new Error(`This backup has an unknown table (${name}).`);
    await check(name, b.tables[name]);
  }
  await check('holdings', b.holdings);
  for (const v of Object.values(b.settings)) if (typeof v !== 'string') throw new Error('This backup is damaged.');
  return b;
}

// Row counts of the live database, keyed like BackupFile.counts, for the before-restore comparison.
export async function currentCounts(): Promise<Record<string, number>> {
  const db = await getDb();
  const counts: Record<string, number> = {};
  for (const t of [...TABLES, 'holdings']) {
    counts[t] = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))?.n ?? 0;
  }
  return counts;
}

// Replaces all data with the backup in one transaction (undoable as "Restore backup"). saveSafetyCopy receives the
// current data as JSON before anything is overwritten. Any failure, including a foreign key problem, rolls back.
export async function restoreBackup(b: BackupFile, saveSafetyCopy: (json: string) => Promise<void>): Promise<void> {
  await saveSafetyCopy(await buildBackupJson());
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Restore backup');
    await restoreRows(db, JSON.stringify(b.tables));
    await db.runAsync('DELETE FROM holdings');
    for (const row of b.holdings) {
      const cols = Object.keys(row);
      await db.runAsync(
        `INSERT INTO holdings (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        ...(cols.map((k) => row[k]) as (string | number | null)[]),
      );
    }
    const keep = DEVICE_SETTING_KEYS.map(() => '?').join(', ');
    await db.runAsync(`DELETE FROM settings WHERE key NOT IN (${keep})`, ...DEVICE_SETTING_KEYS);
    for (const [key, value] of Object.entries(b.settings)) {
      if (DEVICE_SETTING_KEYS.includes(key)) continue;
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', key, value);
    }
    const bad = await db.getAllAsync<Row>('PRAGMA foreign_key_check');
    if (bad.length > 0) throw new Error('This backup has broken links between records. Nothing was changed.');
  });
}
