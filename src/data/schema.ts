// SQLite schema and migrations for local-first storage (PRD §6, §9).
// Each migration runs once, in order, tracked by PRAGMA user_version.
// Money columns are INTEGER minor units. Dates are YYYY-MM-DD text.

export const MIGRATIONS: string[] = [
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    currency TEXT NOT NULL,
    opening_minor INTEGER NOT NULL DEFAULT 0,
    is_primary INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
    icon TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE friends (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE transactions (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    currency TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    to_account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    title TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    occurred_on TEXT NOT NULL,
    personal_minor INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_transactions_date ON transactions(occurred_on);

  CREATE TABLE splits (
    id TEXT PRIMARY KEY NOT NULL,
    transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    mode TEXT NOT NULL CHECK (mode IN ('equal','unequal','shares','percent')),
    your_share_minor INTEGER NOT NULL,
    friend_share_minor INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE repayments (
    id TEXT PRIMARY KEY NOT NULL,
    split_id TEXT NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    method TEXT NOT NULL CHECK (method IN ('cash','bank','upi')),
    reference TEXT NOT NULL DEFAULT '',
    occurred_on TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // v2: payments carry a time of day (HH:MM) alongside the date.
  `
  ALTER TABLE transactions ADD COLUMN occurred_time TEXT NOT NULL DEFAULT '00:00';
  `,
  // v3: undo and redo history of data snapshots (see history.ts).
  `
  CREATE TABLE history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stack TEXT NOT NULL CHECK (stack IN ('undo','redo')),
    label TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // v4: friend phone numbers (for WhatsApp reminders), friend-paid expenses, and money paid back to friends.
  `
  ALTER TABLE friends ADD COLUMN phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE transactions ADD COLUMN paid_by_friend_id TEXT REFERENCES friends(id);
  CREATE TABLE friend_payments (
    id TEXT PRIMARY KEY NOT NULL,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    account_id TEXT NOT NULL REFERENCES accounts(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    occurred_on TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  `,
  // v5: UPI ID for paying and requesting money with a friend.
  `
  ALTER TABLE friends ADD COLUMN upi_id TEXT NOT NULL DEFAULT '';
  `,
  // v6: sub-categories. A category with a parent_id belongs under that category.
  `
  ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories(id);
  `,
];
