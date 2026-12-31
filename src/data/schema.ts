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
  // v7: budgets and planned items.
  `
  CREATE TABLE budgets (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    cadence TEXT NOT NULL CHECK (cadence IN ('daily','weekly','monthly','yearly','custom','once')),
    custom_days INTEGER CHECK (custom_days IS NULL OR custom_days > 0),
    anchor_on TEXT NOT NULL,
    end_on TEXT,
    limit_minor INTEGER NOT NULL CHECK (limit_minor > 0),
    filter_mode TEXT NOT NULL DEFAULT 'all' CHECK (filter_mode IN ('all','include','exclude')),
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE budget_categories (
    budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    limit_minor INTEGER CHECK (limit_minor IS NULL OR limit_minor > 0),
    PRIMARY KEY (budget_id, category_id)
  );
  CREATE TABLE planned_items (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    currency TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    to_account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    title TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    due_on TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','posted','skipped')),
    posted_on TEXT,
    posted_tx_id TEXT UNIQUE REFERENCES transactions(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_planned_status_due ON planned_items(status, due_on);
  `,
  // v8: planned items can carry a friend split or a friend payer. Both are copied onto the transaction when posted.
  `
  ALTER TABLE planned_items ADD COLUMN paid_by_friend_id TEXT REFERENCES friends(id);
  CREATE TABLE planned_splits (
    id TEXT PRIMARY KEY NOT NULL,
    planned_id TEXT NOT NULL UNIQUE REFERENCES planned_items(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    mode TEXT NOT NULL CHECK (mode IN ('equal','unequal','shares','percent')),
    your_share_minor INTEGER NOT NULL CHECK (your_share_minor >= 0),
    friend_share_minor INTEGER NOT NULL CHECK (friend_share_minor >= 0),
    created_at TEXT NOT NULL
  );
  `,
  // v9: recurring planned items (weekly, monthly, yearly) and a holdings table for investments.
  `
  ALTER TABLE planned_items ADD COLUMN repeat_every TEXT NOT NULL DEFAULT 'none' CHECK (repeat_every IN ('none','weekly','monthly','yearly'));
  ALTER TABLE planned_items ADD COLUMN repeat_day INTEGER;
  ALTER TABLE planned_items ADD COLUMN repeat_until TEXT;
  ALTER TABLE planned_items ADD COLUMN repeat_paused INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE planned_items ADD COLUMN series_id TEXT;
  CREATE TABLE holdings (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, symbol TEXT NOT NULL DEFAULT '', asset_type TEXT NOT NULL DEFAULT 'Other', sector TEXT NOT NULL DEFAULT 'Unclassified', cap TEXT NOT NULL DEFAULT 'Unknown', quantity REAL, invested_minor INTEGER, value_minor INTEGER NOT NULL CHECK (value_minor >= 0), day_change_pct REAL, currency TEXT NOT NULL, created_at TEXT NOT NULL);
  `,
  // v10: tags on transactions, and an import key that lets a repeated CSV import skip rows it already has.
  `
  CREATE TABLE tags (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL
  );
  CREATE TABLE transaction_tags (
    transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (transaction_id, tag_id)
  );
  CREATE INDEX idx_transaction_tags_tag ON transaction_tags(tag_id);
  ALTER TABLE transactions ADD COLUMN import_key TEXT;
  CREATE INDEX idx_transactions_import_key ON transactions(import_key);
  `,
  // v11: local chat history for the assistant. Not part of undo history or backups.
  `
  CREATE TABLE chats (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE chat_messages (
    id TEXT PRIMARY KEY NOT NULL,
    chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user','assistant','error')),
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX idx_chat_messages_chat ON chat_messages(chat_id, created_at);
  `,
  // v12: a planned bill can be linked to a transaction that already exists. match_tag_id is an optional extra rule.
  // link_mode records how the link was made. A planned item with link_mode 'manual' is never auto-linked again.
  `
  ALTER TABLE planned_items ADD COLUMN match_tag_id TEXT REFERENCES tags(id) ON DELETE SET NULL;
  ALTER TABLE planned_items ADD COLUMN link_mode TEXT CHECK (link_mode IN ('auto','manual'));
  `,
  // v13: an account can be archived (hidden from pickers, balance kept) or left out of net worth.
  `
  ALTER TABLE accounts ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE accounts ADD COLUMN exclude_from_total INTEGER NOT NULL DEFAULT 0;
  `,
  // v14: a friend payment has a direction. 'paid_back' and 'lent' both send money out of an account and raise what
  // the friend owes you. 'borrowed' brings money into an account and lowers what the friend owes you.
  `
  ALTER TABLE friend_payments ADD COLUMN direction TEXT NOT NULL DEFAULT 'paid_back' CHECK (direction IN ('paid_back','lent','borrowed'));
  `,
  // v15: one split can have several friends. splits stays the header of an expense split (your share, the mode, and the
  // friends total in friend_share_minor). split_shares holds one row per friend. Existing single-friend splits are copied
  // in with the share id equal to the split id, so their repayments resolve to the same share. A repayment points at its
  // share through share_id. Friend groups are named sets of friends that can be picked as a split set.
  `
  CREATE TABLE split_shares (
    id TEXT PRIMARY KEY NOT NULL,
    split_id TEXT NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    share_minor INTEGER NOT NULL CHECK (share_minor > 0),
    created_at TEXT NOT NULL,
    UNIQUE (split_id, friend_id)
  );
  CREATE INDEX idx_split_shares_friend ON split_shares(friend_id);
  INSERT INTO split_shares (id, split_id, friend_id, share_minor, created_at)
    SELECT id, id, friend_id, friend_share_minor, created_at FROM splits WHERE friend_share_minor > 0;
  ALTER TABLE repayments ADD COLUMN share_id TEXT REFERENCES split_shares(id) ON DELETE CASCADE;
  UPDATE repayments SET share_id = split_id WHERE split_id IN (SELECT id FROM split_shares);
  CREATE TABLE planned_split_shares (
    id TEXT PRIMARY KEY NOT NULL,
    planned_split_id TEXT NOT NULL REFERENCES planned_splits(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    share_minor INTEGER NOT NULL CHECK (share_minor > 0),
    created_at TEXT NOT NULL,
    UNIQUE (planned_split_id, friend_id)
  );
  INSERT INTO planned_split_shares (id, planned_split_id, friend_id, share_minor, created_at)
    SELECT id, id, friend_id, friend_share_minor, created_at FROM planned_splits WHERE friend_share_minor > 0;
  CREATE TABLE friend_groups (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL
  );
  CREATE TABLE friend_group_members (
    group_id TEXT NOT NULL REFERENCES friend_groups(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES friends(id),
    PRIMARY KEY (group_id, friend_id)
  );
  `,
  // v16: foreign-currency transactions, cached reference rates, and bill payments (many transactions per bill).
  `
  ALTER TABLE transactions ADD COLUMN orig_amount_minor INTEGER CHECK (orig_amount_minor IS NULL OR orig_amount_minor > 0);
  ALTER TABLE transactions ADD COLUMN orig_currency TEXT;
  ALTER TABLE transactions ADD COLUMN fx_rate REAL CHECK (fx_rate IS NULL OR fx_rate > 0);
  ALTER TABLE transactions ADD COLUMN fx_rate_on TEXT;
  ALTER TABLE transactions ADD COLUMN fx_source TEXT CHECK (fx_source IS NULL OR fx_source IN ('reference','manual'));
  CREATE TABLE fx_rates (base TEXT NOT NULL, quote TEXT NOT NULL, rate REAL NOT NULL CHECK (rate > 0), rate_on TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY (base, quote));
  CREATE TABLE bill_payments (id TEXT PRIMARY KEY NOT NULL, planned_id TEXT NOT NULL REFERENCES planned_items(id) ON DELETE CASCADE, transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE CASCADE, applied_minor INTEGER NOT NULL CHECK (applied_minor > 0), kind TEXT NOT NULL CHECK (kind IN ('posted','linked')), created_at TEXT NOT NULL);
  CREATE INDEX idx_bill_payments_planned ON bill_payments(planned_id);
  INSERT INTO bill_payments (id, planned_id, transaction_id, applied_minor, kind, created_at) SELECT 'bp_' || id, id, posted_tx_id, amount_minor, CASE WHEN link_mode IS NULL THEN 'posted' ELSE 'linked' END, updated_at FROM planned_items WHERE posted_tx_id IS NOT NULL AND posted_tx_id IN (SELECT id FROM transactions);
  UPDATE planned_items SET posted_tx_id = NULL WHERE posted_tx_id IS NOT NULL;
  ALTER TABLE planned_items ADD COLUMN remind INTEGER CHECK (remind IS NULL OR remind IN (0,1));
  ALTER TABLE planned_items ADD COLUMN remind_days INTEGER CHECK (remind_days IS NULL OR (remind_days BETWEEN 0 AND 30));
  `,
];

// The schema version after all migrations (PRAGMA user_version of an up-to-date database).
export const SCHEMA_VERSION = MIGRATIONS.length;
