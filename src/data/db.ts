import * as SQLite from 'expo-sqlite';
import { MIGRATIONS } from './schema';

// Opens the on-device database and applies pending migrations. Local-only; no network (PRD §9).
const DB_NAME = 'munim.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = open().catch((err) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return dbPromise;
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  for (let i = current; i < MIGRATIONS.length; i++) {
    // Each migration and its version bump run in one transaction, so a failure leaves no half-applied schema.
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
  await seedCategories(db);
  return db;
}

// Default categories are inserted once, on a fresh database.
const DEFAULT_CATEGORIES: [string, string, 'expense' | 'income'][] = [
  ['Groceries', 'shopping-cart', 'expense'],
  ['Dining', 'coffee', 'expense'],
  ['Transport', 'navigation', 'expense'],
  ['Bills', 'file-text', 'expense'],
  ['Shopping', 'shopping-bag', 'expense'],
  ['Subscriptions', 'repeat', 'expense'],
  ['Health', 'heart', 'expense'],
  ['Other', 'more-horizontal', 'expense'],
  ['Salary', 'briefcase', 'income'],
  ['Other income', 'plus-circle', 'income'],
];

async function seedCategories(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
  if ((row?.n ?? 0) > 0) return;
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const [name, icon, kind] = DEFAULT_CATEGORIES[i];
      await db.runAsync(
        'INSERT INTO categories (id, name, kind, icon) VALUES (?, ?, ?, ?)',
        `cat_default_${i}`,
        name,
        kind,
        icon,
      );
    }
  });
}
