import { computeSplit, type SplitInput } from '../domain/splits';
import type {
  Account,
  Category,
  CurrencyCode,
  Friend,
  Repayment,
  FriendPayment,
  RepaymentMethod,
  Settings,
  Split,
  Transaction,
  TransactionType,
} from '../domain/types';
import { getDb } from './db';
import { recordBefore } from './history';

// Data access for local SQLite. Business rules come from src/domain; this file only moves rows.

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

const nowIso = () => new Date().toISOString();

// ---------- Row mappers ----------

type Row = Record<string, any>;

const toAccount = (r: Row): Account => ({
  id: r.id,
  name: r.name,
  currency: r.currency,
  openingMinor: r.opening_minor,
  isPrimary: r.is_primary === 1,
  createdAt: r.created_at,
});

const toCategory = (r: Row): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  parentId: r.parent_id ?? null,
  icon: r.icon,
});

const toFriend = (r: Row): Friend => ({
  id: r.id,
  name: r.name,
  phone: r.phone ?? '',
  upiId: r.upi_id ?? '',
  createdAt: r.created_at,
});

const toFriendPayment = (r: Row): FriendPayment => ({
  id: r.id,
  friendId: r.friend_id,
  accountId: r.account_id,
  amountMinor: r.amount_minor,
  occurredOn: r.occurred_on,
  note: r.note ?? '',
  createdAt: r.created_at,
});

const toTransaction = (r: Row): Transaction => ({
  id: r.id,
  type: r.type,
  amountMinor: r.amount_minor,
  currency: r.currency,
  accountId: r.account_id,
  toAccountId: r.to_account_id,
  categoryId: r.category_id,
  title: r.title,
  note: r.note,
  occurredOn: r.occurred_on,
  occurredTime: r.occurred_time,
  personalMinor: r.personal_minor,
  paidByFriendId: r.paid_by_friend_id ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toSplit = (r: Row): Split => ({
  id: r.id,
  transactionId: r.transaction_id,
  friendId: r.friend_id,
  mode: r.mode,
  yourShareMinor: r.your_share_minor,
  friendShareMinor: r.friend_share_minor,
  createdAt: r.created_at,
});

const toRepayment = (r: Row): Repayment => ({
  id: r.id,
  splitId: r.split_id,
  accountId: r.account_id,
  amountMinor: r.amount_minor,
  method: r.method,
  reference: r.reference,
  occurredOn: r.occurred_on,
  createdAt: r.created_at,
});

// ---------- Reads ----------

export interface Snapshot {
  accounts: Account[];
  categories: Category[];
  friends: Friend[];
  transactions: Transaction[];
  splits: Split[];
  repayments: Repayment[];
  friendPayments: FriendPayment[];
}

// Loads everything the screens need. Fine for a personal ledger; add paging if it grows large.
export async function loadSnapshot(): Promise<Snapshot> {
  const db = await getDb();
  const [accounts, categories, friends, transactions, splits, repayments, friendPayments] = await Promise.all([
    db.getAllAsync<Row>('SELECT * FROM accounts ORDER BY created_at'),
    db.getAllAsync<Row>('SELECT * FROM categories ORDER BY name'),
    db.getAllAsync<Row>('SELECT * FROM friends ORDER BY name'),
    db.getAllAsync<Row>('SELECT * FROM transactions ORDER BY occurred_on DESC, created_at DESC'),
    db.getAllAsync<Row>('SELECT * FROM splits'),
    db.getAllAsync<Row>('SELECT * FROM repayments ORDER BY occurred_on DESC, created_at DESC'),
    db.getAllAsync<Row>('SELECT * FROM friend_payments ORDER BY occurred_on DESC, created_at DESC'),
  ]);
  return {
    accounts: accounts.map(toAccount),
    categories: categories.map(toCategory),
    friends: friends.map(toFriend),
    transactions: transactions.map(toTransaction),
    splits: splits.map(toSplit),
    repayments: repayments.map(toRepayment),
    friendPayments: friendPayments.map(toFriendPayment),
  };
}

export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    name: map.get('name') ?? '',
    currency: (map.get('currency') ?? 'INR') as CurrencyCode,
    theme: (map.get('theme') ?? 'dark') as Settings['theme'],
    onboarded: map.get('onboarded') === '1',
    avatar: map.get('avatar') ?? '',
    includeInvestments: map.get('include_investments') === '1',
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const db = await getDb();
  const entries: [string, string][] = [];
  if (patch.name !== undefined) entries.push(['name', patch.name]);
  if (patch.currency !== undefined) entries.push(['currency', patch.currency]);
  if (patch.theme !== undefined) entries.push(['theme', patch.theme]);
  if (patch.onboarded !== undefined) entries.push(['onboarded', patch.onboarded ? '1' : '0']);
  if (patch.avatar !== undefined) entries.push(['avatar', patch.avatar]);
  if (patch.includeInvestments !== undefined) entries.push(['include_investments', patch.includeInvestments ? '1' : '0']);
  await db.withTransactionAsync(async () => {
    for (const [key, value] of entries) {
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key,
        value,
      );
    }
  });
}

// ---------- Accounts, categories, friends ----------

export async function createAccount(input: {
  name: string;
  currency: CurrencyCode;
  openingMinor: number;
  isPrimary?: boolean;
}): Promise<Account> {
  const db = await getDb();
  const account: Account = {
    id: newId('acc'),
    name: input.name.trim(),
    currency: input.currency,
    openingMinor: input.openingMinor,
    isPrimary: input.isPrimary ?? false,
    createdAt: nowIso(),
  };
  await db.withTransactionAsync(async () => {
    await recordBefore('Added account');
    if (account.isPrimary) await db.runAsync('UPDATE accounts SET is_primary = 0');
    await db.runAsync(
      'INSERT INTO accounts (id, name, currency, opening_minor, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      account.id,
      account.name,
      account.currency,
      account.openingMinor,
      account.isPrimary ? 1 : 0,
      account.createdAt,
    );
  });
  return account;
}

// Edits an account's name and opening balance. Currency stays fixed once set.
export async function updateAccount(id: string, input: { name: string; openingMinor: number }): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited account');
    await db.runAsync(
      'UPDATE accounts SET name = ?, opening_minor = ? WHERE id = ?',
      input.name.trim(),
      input.openingMinor,
      id,
    );
  });
}

// Deleting an account also deletes every payment that touches it (as paid-from or transfer target),
// their splits, and the repayments that were paid into it. Keeps one primary account afterwards.
export async function deleteAccount(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted account');
    await db.runAsync('DELETE FROM repayments WHERE account_id = ?', id);
    await db.runAsync('DELETE FROM friend_payments WHERE account_id = ?', id);
    await db.runAsync('DELETE FROM transactions WHERE account_id = ? OR to_account_id = ?', id, id);
    await db.runAsync('DELETE FROM accounts WHERE id = ?', id);
    const primary = await db.getFirstAsync<{ id: string }>('SELECT id FROM accounts WHERE is_primary = 1');
    if (!primary) {
      await db.runAsync(
        'UPDATE accounts SET is_primary = 1 WHERE id = (SELECT id FROM accounts ORDER BY created_at LIMIT 1)',
      );
    }
  });
}

// Only used when the display currency changes before any transaction exists.
export async function setAccountsCurrency(currency: CurrencyCode): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Changed currency');
    await db.runAsync('UPDATE accounts SET currency = ?', currency);
  });
}

export async function createCategory(input: Omit<Category, 'id'>): Promise<Category> {
  const db = await getDb();
  const category: Category = { id: newId('cat'), ...input, name: input.name.trim() };
  await db.withTransactionAsync(async () => {
    await recordBefore('Added category');
    await db.runAsync(
      'INSERT INTO categories (id, name, kind, icon, parent_id) VALUES (?, ?, ?, ?, ?)',
      category.id,
      category.name,
      category.kind,
      category.icon,
      category.parentId,
    );
  });
  return category;
}

export async function updateCategory(id: string, input: { name: string; kind: Category['kind']; icon: string }): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited category');
    await db.runAsync(
      'UPDATE categories SET name = ?, kind = ?, icon = ? WHERE id = ?',
      input.name.trim(),
      input.kind,
      input.icon,
      id,
    );
  });
}

// Payments that used the category keep their amounts and lose only the category label.
export async function deleteCategory(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted category');
    await db.runAsync('UPDATE transactions SET category_id = NULL WHERE category_id = ?', id);
    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
  });
}

export async function createFriend(name: string, phone = ''): Promise<Friend> {
  const db = await getDb();
  const friend: Friend = { id: newId('fri'), name: name.trim(), phone: phone.trim(), upiId: '', createdAt: nowIso() };
  await db.withTransactionAsync(async () => {
    await recordBefore('Added person');
    await db.runAsync(
      'INSERT INTO friends (id, name, phone, created_at) VALUES (?, ?, ?, ?)',
      friend.id,
      friend.name,
      friend.phone,
      friend.createdAt,
    );
  });
  return friend;
}

// ---------- Transactions and splits ----------

export interface NewTransaction {
  type: TransactionType;
  amountMinor: number;
  currency: CurrencyCode;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  title?: string;
  note?: string;
  occurredOn: string;
  occurredTime?: string; // HH:MM, defaults to 00:00
  // Optional split. Only valid for expenses paid for by you and shared with one friend.
  split?: { friendId: string } & Omit<SplitInput, 'totalMinor'>;
  // Set when a friend paid for you. Counts as your expense; your wallet is not debited.
  paidByFriendId?: string | null;
}

export async function createTransaction(input: NewTransaction): Promise<Transaction> {
  if (!input.split && (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0)) {
    throw new Error('Enter an amount above zero.');
  }
  if (input.type === 'transfer' && (!input.toAccountId || input.toAccountId === input.accountId)) {
    throw new Error('A transfer needs a different destination account.');
  }
  if (input.split && input.type !== 'expense') {
    throw new Error('Only expenses can be split.');
  }
  if (input.paidByFriendId && (input.type !== 'expense' || input.split)) {
    throw new Error('Only a plain expense can be paid by a friend.');
  }

  const db = await getDb();
  const now = nowIso();
  const txId = newId('txn');
  const personal = input.split ? computeSplit({ ...input.split, totalMinor: input.amountMinor }) : null;

  const tx: Transaction = {
    id: txId,
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    accountId: input.accountId,
    toAccountId: input.type === 'transfer' ? input.toAccountId ?? null : null,
    categoryId: input.categoryId ?? null,
    title: input.title?.trim() ?? '',
    note: input.note?.trim() ?? '',
    occurredOn: input.occurredOn,
    occurredTime: input.occurredTime ?? '00:00',
    personalMinor: personal ? personal.yourShareMinor : input.amountMinor,
    paidByFriendId: input.paidByFriendId ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await db.withTransactionAsync(async () => {
    await recordBefore('Added payment');
    await db.runAsync(
      `INSERT INTO transactions (id, type, amount_minor, currency, account_id, to_account_id, category_id,
        title, note, occurred_on, occurred_time, personal_minor, paid_by_friend_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      tx.id,
      tx.type,
      tx.amountMinor,
      tx.currency,
      tx.accountId,
      tx.toAccountId,
      tx.categoryId,
      tx.title,
      tx.note,
      tx.occurredOn,
      tx.occurredTime,
      tx.personalMinor,
      tx.paidByFriendId,
      tx.createdAt,
      tx.updatedAt,
    );

    if (input.split && personal) {
      await db.runAsync(
        `INSERT INTO splits (id, transaction_id, friend_id, mode, your_share_minor, friend_share_minor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        newId('spl'),
        txId,
        input.split.friendId,
        input.split.mode,
        personal.yourShareMinor,
        personal.friendShareMinor,
        now,
      );
    }
  });

  return tx;
}

// Deleting a transaction also removes its split and that split's repayments (foreign keys cascade).
export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted payment');
    await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
  });
}

// ---------- Repayments ----------

export async function createRepayment(input: {
  splitId: string;
  accountId: string;
  amountMinor: number;
  method: RepaymentMethod;
  reference?: string;
  occurredOn: string;
}): Promise<Repayment> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error('Enter an amount above zero.');
  const db = await getDb();
  const split = await db.getFirstAsync<{ friend_share_minor: number }>(
    'SELECT friend_share_minor FROM splits WHERE id = ?',
    input.splitId,
  );
  if (!split) throw new Error('This split no longer exists.');
  const paid =
    (await db.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(amount_minor), 0) AS total FROM repayments WHERE split_id = ?',
      input.splitId,
    ))?.total ?? 0;
  if (input.amountMinor > split.friend_share_minor - paid) throw new Error('That is more than is still owed.');
  const repayment: Repayment = {
    id: newId('rep'),
    splitId: input.splitId,
    accountId: input.accountId,
    amountMinor: input.amountMinor,
    method: input.method,
    reference: input.reference?.trim() ?? '',
    occurredOn: input.occurredOn,
    createdAt: nowIso(),
  };
  await db.withTransactionAsync(async () => {
    await recordBefore('Recorded repayment');
    await db.runAsync(
      `INSERT INTO repayments (id, split_id, account_id, amount_minor, method, reference, occurred_on, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      repayment.id,
      repayment.splitId,
      repayment.accountId,
      repayment.amountMinor,
      repayment.method,
      repayment.reference,
      repayment.occurredOn,
      repayment.createdAt,
    );
  });
  return repayment;
}

export async function deleteRepayment(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted repayment');
    await db.runAsync('DELETE FROM repayments WHERE id = ?', id);
  });
}

// Money you paid back to a friend from one of your accounts. Undoable like every other write.
export async function createFriendPayment(input: {
  friendId: string;
  accountId: string;
  amountMinor: number;
  occurredOn: string;
  note?: string;
}): Promise<FriendPayment> {
  if (!(input.amountMinor > 0)) throw new Error('Enter an amount above zero.');
  const db = await getDb();
  const payment: FriendPayment = {
    id: newId('fpay'),
    friendId: input.friendId,
    accountId: input.accountId,
    amountMinor: input.amountMinor,
    occurredOn: input.occurredOn,
    note: input.note?.trim() ?? '',
    createdAt: nowIso(),
  };
  await db.withTransactionAsync(async () => {
    await recordBefore('Paid friend back');
    await db.runAsync(
      'INSERT INTO friend_payments (id, friend_id, account_id, amount_minor, occurred_on, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      payment.id,
      payment.friendId,
      payment.accountId,
      payment.amountMinor,
      payment.occurredOn,
      payment.note,
      payment.createdAt,
    );
  });
  return payment;
}

// Sets or changes a person's contact details. Phone has the country code; UPI ID is the payee address. Undoable.
export async function updateFriendContact(id: string, input: { phone: string; upiId: string }): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited person');
    await db.runAsync('UPDATE friends SET phone = ?, upi_id = ? WHERE id = ?', input.phone.trim(), input.upiId.trim(), id);
  });
}

// Edits a payment. Its split keeps the same row (so repayments stay attached) unless the split is removed.
export async function updateTransaction(id: string, input: NewTransaction): Promise<void> {
  if (!input.split && (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0)) {
    throw new Error('Enter an amount above zero.');
  }
  if (input.type === 'transfer' && (!input.toAccountId || input.toAccountId === input.accountId)) {
    throw new Error('A transfer needs a different destination account.');
  }
  if (input.split && input.type !== 'expense') throw new Error('Only expenses can be split.');
  if (input.paidByFriendId && (input.type !== 'expense' || input.split)) {
    throw new Error('Only a plain expense can be paid by a friend.');
  }
  const db = await getDb();
  const existing = await db.getFirstAsync<{ id: string; friend_id: string }>(
    'SELECT id, friend_id FROM splits WHERE transaction_id = ?',
    id,
  );
  const repaid = existing
    ? (await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(amount_minor), 0) AS total FROM repayments WHERE split_id = ?',
        existing.id,
      ))?.total ?? 0
    : 0;
  const personal = input.split ? computeSplit({ ...input.split, totalMinor: input.amountMinor }) : null;
  if (existing && !personal && repaid > 0) {
    throw new Error('This split already has repayments. Undo them before removing the split.');
  }
  if (existing && personal && personal.friendShareMinor < repaid) {
    throw new Error('The friend has already repaid more than this new share.');
  }
  // PRD 4.4: once a repayment exists, the friend, wallet, currency and date stay fixed. Undo repayments first.
  if (existing && personal && input.split && repaid > 0) {
    const old = await db.getFirstAsync<{ account_id: string; currency: string; occurred_on: string }>(
      'SELECT account_id, currency, occurred_on FROM transactions WHERE id = ?',
      id,
    );
    if (old) {
      if (input.split.friendId !== existing.friend_id) throw new Error('Undo the repayments before changing the friend.');
      if (input.accountId !== old.account_id) throw new Error('Undo the repayments before changing the wallet.');
      if (input.currency !== old.currency) throw new Error('Undo the repayments before changing the currency.');
      if (input.occurredOn !== old.occurred_on) throw new Error('Undo the repayments before changing the date.');
    }
  }

  await db.withTransactionAsync(async () => {
    await recordBefore('Edited payment');
    await db.runAsync(
      `UPDATE transactions SET type = ?, amount_minor = ?, currency = ?, account_id = ?, to_account_id = ?,
        category_id = ?, title = ?, note = ?, occurred_on = ?, occurred_time = ?, personal_minor = ?,
        paid_by_friend_id = ?, updated_at = ? WHERE id = ?`,
      input.type,
      input.amountMinor,
      input.currency,
      input.accountId,
      input.type === 'transfer' ? input.toAccountId ?? null : null,
      input.categoryId ?? null,
      input.title?.trim() ?? '',
      input.note?.trim() ?? '',
      input.occurredOn,
      input.occurredTime ?? '00:00',
      personal ? personal.yourShareMinor : input.amountMinor,
      input.paidByFriendId ?? null,
      nowIso(),
      id,
    );
    if (existing && personal && input.split) {
      await db.runAsync(
        'UPDATE splits SET friend_id = ?, mode = ?, your_share_minor = ?, friend_share_minor = ? WHERE id = ?',
        input.split.friendId,
        input.split.mode,
        personal.yourShareMinor,
        personal.friendShareMinor,
        existing.id,
      );
    } else if (existing && !personal) {
      await db.runAsync('DELETE FROM splits WHERE id = ?', existing.id);
    } else if (!existing && personal && input.split) {
      await db.runAsync(
        `INSERT INTO splits (id, transaction_id, friend_id, mode, your_share_minor, friend_share_minor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        newId('spl'),
        id,
        input.split.friendId,
        input.split.mode,
        personal.yourShareMinor,
        personal.friendShareMinor,
        nowIso(),
      );
    }
  });
}
