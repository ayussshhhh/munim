import type * as SQLite from 'expo-sqlite';
import { addDaysIso, todayIso } from '../domain/dates';
import type { Holding } from '../domain/holdings';
import { parseHomeSections } from '../domain/homeSections';
import { nextOccurrence, rollForwardWithin } from '../domain/planned';
import type { ExistingTx, ReadyRow } from '../domain/csvImport';
import { autoLinks } from '../domain/billMatch';
import { amountInCurrency, afterPayment, billProgress, validatePayment } from '../domain/billPayments';
import { convertMinor } from '../domain/fx';
import { cleanGroup } from '../domain/groups';
import { splitFromSpec, type MultiSplitResult, type SplitSpec } from '../domain/splits';
import type {
  Account,
  Budget,
  Category,
  CurrencyCode,
  Friend,
  FriendGroup,
  Repayment,
  FriendPayment,
  FriendPaymentDirection,
  PlannedItem,
  PlannedRepeat,
  PlannedSplit,
  RepaymentMethod,
  Settings,
  Split,
  Tag,
  Transaction,
  TransactionTag,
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
  archived: r.archived === 1,
  excludeFromTotal: r.exclude_from_total === 1,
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
  direction: (r.direction ?? 'paid_back') as FriendPaymentDirection,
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
  origAmountMinor: r.orig_amount_minor ?? null,
  origCurrency: r.orig_currency ?? null,
  fxRate: r.fx_rate ?? null,
  fxRateOn: r.fx_rate_on ?? null,
  fxSource: r.fx_source ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// Categories are attached by loadSnapshot, since they live in budget_categories.
const toBudget = (r: Row, categories: Budget['categories']): Budget => ({
  id: r.id,
  name: r.name,
  cadence: r.cadence,
  customDays: r.custom_days ?? null,
  anchorOn: r.anchor_on,
  endOn: r.end_on ?? null,
  limitMinor: r.limit_minor,
  filterMode: r.filter_mode,
  categories,
  archived: r.archived === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// Planned rows with paid totals from bill_payments (the only record of bill links) in one aggregate.
const PLANNED_SELECT = `SELECT p.*, COALESCE(b.paid, 0) AS paid, b.txs AS txs, b.ltxs AS ltxs,
  (SELECT transaction_id FROM bill_payments WHERE planned_id = p.id ORDER BY created_at DESC, rowid DESC LIMIT 1) AS last_tx
  FROM planned_items p LEFT JOIN (SELECT planned_id, SUM(applied_minor) AS paid, GROUP_CONCAT(transaction_id) AS txs,
  GROUP_CONCAT(CASE WHEN kind = 'linked' THEN transaction_id END) AS ltxs
  FROM bill_payments GROUP BY planned_id) b ON b.planned_id = p.id`;

const toPlanned = (r: Row): PlannedItem => ({
  id: r.id,
  type: r.type,
  amountMinor: r.amount_minor,
  currency: r.currency,
  accountId: r.account_id,
  toAccountId: r.to_account_id ?? null,
  categoryId: r.category_id ?? null,
  title: r.title ?? '',
  note: r.note ?? '',
  dueOn: r.due_on,
  status: r.status,
  postedOn: r.posted_on ?? null,
  // postedTxId is the latest payment's transaction (kept for older readers); bill_payments is the record.
  postedTxId: r.last_tx ?? null,
  paidMinor: r.paid ?? 0,
  paymentTxIds: r.txs ? String(r.txs).split(',') : [],
  linkedTxIds: r.ltxs ? String(r.ltxs).split(',').filter(Boolean) : [],
  remind: r.remind == null ? null : r.remind === 1,
  remindDays: r.remind_days ?? null,
  paidByFriendId: r.paid_by_friend_id ?? null,
  repeatEvery: (r.repeat_every ?? 'none') as PlannedRepeat,
  repeatDay: r.repeat_day ?? null,
  repeatUntil: r.repeat_until ?? null,
  repeatPaused: r.repeat_paused === 1,
  seriesId: r.series_id ?? null,
  matchTagId: r.match_tag_id ?? null,
  linkMode: r.link_mode ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// A row of split_shares joined with its splits header. Each friend's share is one Split, so a split with three
// friends loads as three of them that share a transactionId. yourShareMinor is per transaction, repeated on each
// share row, and must never be summed; readers use shares[0] or tx.personalMinor.
const toSplit = (r: Row): Split => ({
  id: r.id,
  headerId: r.split_id,
  transactionId: r.transaction_id,
  friendId: r.friend_id,
  mode: r.mode,
  yourShareMinor: r.your_share_minor,
  friendShareMinor: r.share_minor,
  createdAt: r.created_at,
});

const toPlannedSplit = (r: Row): PlannedSplit => ({
  id: r.id,
  headerId: r.planned_split_id,
  plannedId: r.planned_id,
  friendId: r.friend_id,
  mode: r.mode,
  yourShareMinor: r.your_share_minor,
  friendShareMinor: r.share_minor,
  createdAt: r.created_at,
});

const toRepayment = (r: Row): Repayment => ({
  id: r.id,
  // The share this repayment pays down. Old rows without share_id use the split id, which is also their share id.
  splitId: r.share_id ?? r.split_id,
  accountId: r.account_id,
  amountMinor: r.amount_minor,
  method: r.method,
  reference: r.reference,
  occurredOn: r.occurred_on,
  createdAt: r.created_at,
});

const toHolding = (r: Row): Holding => ({
  id: r.id,
  name: r.name,
  symbol: r.symbol ?? '',
  assetType: r.asset_type,
  sector: r.sector,
  cap: r.cap,
  quantity: r.quantity ?? null,
  investedMinor: r.invested_minor ?? null,
  valueMinor: r.value_minor,
  dayChangePct: r.day_change_pct ?? null,
  currency: r.currency,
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
  budgets: Budget[];
  planned: PlannedItem[];
  plannedSplits: PlannedSplit[];
  holdings: Holding[];
  tags: Tag[];
  transactionTags: TransactionTag[];
  groups: FriendGroup[];
}

// Loads everything the screens need. Fine for a personal ledger; add paging if it grows large.
export async function loadSnapshot(): Promise<Snapshot> {
  const db = await getDb();
  const [accounts, categories, friends, transactions, splits, repayments, friendPayments, budgetRows, budgetCategoryRows, plannedRows, plannedSplitRows, holdingRows, tagRows, transactionTagRows, groupRows, groupMemberRows] =
    await Promise.all([
      db.getAllAsync<Row>('SELECT * FROM accounts ORDER BY created_at'),
      db.getAllAsync<Row>('SELECT * FROM categories ORDER BY name'),
      db.getAllAsync<Row>('SELECT * FROM friends ORDER BY name'),
      db.getAllAsync<Row>('SELECT * FROM transactions ORDER BY occurred_on DESC, created_at DESC'),
      db.getAllAsync<Row>(
        `SELECT sh.id, sh.split_id, sh.friend_id, sh.share_minor, sh.created_at, s.transaction_id, s.mode, s.your_share_minor
         FROM split_shares sh JOIN splits s ON s.id = sh.split_id ORDER BY s.created_at, sh.created_at, sh.id`,
      ),
      db.getAllAsync<Row>('SELECT * FROM repayments ORDER BY occurred_on DESC, created_at DESC'),
      db.getAllAsync<Row>('SELECT * FROM friend_payments ORDER BY occurred_on DESC, created_at DESC'),
      db.getAllAsync<Row>('SELECT * FROM budgets ORDER BY created_at'),
      db.getAllAsync<Row>('SELECT * FROM budget_categories'),
      db.getAllAsync<Row>(`${PLANNED_SELECT} ORDER BY p.due_on, p.created_at`),
      db.getAllAsync<Row>(
        `SELECT sh.id, sh.planned_split_id, sh.friend_id, sh.share_minor, sh.created_at, p.planned_id, p.mode, p.your_share_minor
         FROM planned_split_shares sh JOIN planned_splits p ON p.id = sh.planned_split_id ORDER BY p.created_at, sh.created_at, sh.id`,
      ),
      db.getAllAsync<Row>('SELECT * FROM holdings ORDER BY value_minor DESC'),
      db.getAllAsync<Row>('SELECT * FROM tags ORDER BY name'),
      db.getAllAsync<Row>('SELECT * FROM transaction_tags'),
      db.getAllAsync<Row>('SELECT * FROM friend_groups ORDER BY name'),
      db.getAllAsync<Row>('SELECT * FROM friend_group_members'),
    ]);
  const budgetCategories = new Map<string, Budget['categories']>();
  for (const r of budgetCategoryRows) {
    const list = budgetCategories.get(r.budget_id) ?? [];
    list.push({ categoryId: r.category_id, limitMinor: r.limit_minor ?? null });
    budgetCategories.set(r.budget_id, list);
  }
  const members = new Map<string, string[]>();
  for (const r of groupMemberRows) members.set(r.group_id, [...(members.get(r.group_id) ?? []), r.friend_id]);
  return {
    accounts: accounts.map(toAccount),
    categories: categories.map(toCategory),
    friends: friends.map(toFriend),
    transactions: transactions.map(toTransaction),
    splits: splits.map(toSplit),
    repayments: repayments.map(toRepayment),
    friendPayments: friendPayments.map(toFriendPayment),
    budgets: budgetRows.map((r) => toBudget(r, budgetCategories.get(r.id) ?? [])),
    planned: plannedRows.map(toPlanned),
    plannedSplits: plannedSplitRows.map(toPlannedSplit),
    holdings: holdingRows.map(toHolding),
    tags: tagRows.map((r): Tag => ({ id: r.id, name: r.name, createdAt: r.created_at })),
    transactionTags: transactionTagRows.map((r): TransactionTag => ({ transactionId: r.transaction_id, tagId: r.tag_id })),
    groups: groupRows.map((r): FriendGroup => ({ id: r.id, name: r.name, friendIds: members.get(r.id) ?? [], createdAt: r.created_at })),
  };
}

export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    name: map.get('name') ?? '',
    currency: (map.get('currency') ?? 'INR') as CurrencyCode,
    theme: (map.get('theme') ?? 'black') as Settings['theme'],
    onboarded: map.get('onboarded') === '1',
    avatar: map.get('avatar') ?? '',
    includeInvestments: map.get('include_investments') === '1',
    postOn: map.get('post_on') === 'due' ? 'due' : 'today',
    holdingsFile: map.get('holdings_file') ?? '',
    holdingsImportedAt: map.get('holdings_imported_at') ?? '',
    backupDir: map.get('backup_dir') ?? '',
    aiEnabled: map.get('ai_enabled') === '1',
    aiDetail: map.get('ai_detail') === 'names' ? 'names' : 'totals',
    aiProvider: ((p) => (AI_PROVIDERS.includes(p as AiProvider) ? (p as AiProvider) : 'gemini'))(map.get('ai_provider')),
    aiBaseUrl: map.get('ai_base_url') ?? '',
    aiModel: map.get('ai_model') ?? '',
    aiKeyLast4: Object.fromEntries(
      AI_PROVIDERS.filter((p) => (map.get(AI_KEY_SETTING[p]) ?? '') !== '').map((p) => [p, (map.get(AI_KEY_SETTING[p]) as string).slice(-4)]),
    ) as Settings['aiKeyLast4'],
    // Saved orders from before the new default reset once; the flag is written at startup in the store.
    remindersEnabled: map.get('reminders_enabled') === '1',
    reminderDays: Math.min(30, Math.max(0, Number(map.get('reminder_days') ?? 1) || 0)),
    appLock: map.get('app_lock') === '1',
    homeSections: map.get('home_sections_v2') === '1' ? parseHomeSections(map.get('home_sections')) : parseHomeSections(null),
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
  if (patch.homeSections !== undefined) {
    entries.push(['home_sections', JSON.stringify(patch.homeSections)]);
    entries.push(['home_sections_v2', '1']);
  }
  if (patch.postOn !== undefined) entries.push(['post_on', patch.postOn]);
  if (patch.backupDir !== undefined) entries.push(['backup_dir', patch.backupDir]);
  if (patch.aiEnabled !== undefined) entries.push(['ai_enabled', patch.aiEnabled ? '1' : '0']);
  if (patch.aiDetail !== undefined) entries.push(['ai_detail', patch.aiDetail]);
  if (patch.aiProvider !== undefined) entries.push(['ai_provider', patch.aiProvider]);
  if (patch.aiBaseUrl !== undefined) entries.push(['ai_base_url', patch.aiBaseUrl]);
  if (patch.aiModel !== undefined) entries.push(['ai_model', patch.aiModel]);
  if (patch.remindersEnabled !== undefined) entries.push(['reminders_enabled', patch.remindersEnabled ? '1' : '0']);
  if (patch.reminderDays !== undefined) entries.push(['reminder_days', String(Math.min(30, Math.max(0, Math.round(patch.reminderDays))))]);
  if (patch.appLock !== undefined) entries.push(['app_lock', patch.appLock ? '1' : '0']);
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

export async function saveAiSettings(
  patch: Pick<Partial<Settings>, 'aiEnabled' | 'aiDetail' | 'aiProvider' | 'aiBaseUrl' | 'aiModel'>,
): Promise<void> {
  await saveSettings(patch);
}

// Full keys are read only by the AI client (src/data/aiProvider.ts). They stay on this device and out of backups.
export type AiProvider = 'gemini' | 'anthropic' | 'openai' | 'mistral' | 'groq' | 'openrouter' | 'deepseek' | 'xai' | 'custom';
export const AI_PROVIDERS: AiProvider[] = ['gemini', 'anthropic', 'openai', 'mistral', 'groq', 'openrouter', 'deepseek', 'xai', 'custom'];
export const AI_KEY_SETTING: Record<AiProvider, string> = {
  gemini: 'gemini_api_key',
  anthropic: 'ai_anthropic_key',
  openai: 'ai_openai_key',
  mistral: 'ai_mistral_key',
  groq: 'ai_groq_key',
  openrouter: 'ai_openrouter_key',
  deepseek: 'ai_deepseek_key',
  xai: 'ai_xai_key',
  custom: 'ai_custom_key',
};

export async function getAiKey(provider: AiProvider): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', AI_KEY_SETTING[provider]);
  return row && row.value ? row.value : null;
}

export async function setAiKey(provider: AiProvider, key: string): Promise<void> {
  const trimmed = key.trim();
  if (!trimmed) throw new Error('Enter an API key.');
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    AI_KEY_SETTING[provider],
    trimmed,
  );
}

export async function clearAiKey(provider: AiProvider): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM settings WHERE key = ?', AI_KEY_SETTING[provider]);
}

// Provider, endpoint and model for the next request. Used only by the AI client.
export async function getAiConfig(): Promise<{ provider: AiProvider; baseUrl: string; model: string; apiKey: string | null; enabled: boolean }> {
  const s = await getSettings();
  return { provider: s.aiProvider, baseUrl: s.aiBaseUrl, model: s.aiModel, apiKey: await getAiKey(s.aiProvider), enabled: s.aiEnabled };
}

// ---------- Assistant chats (local only; not in undo history or backups) ----------

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
}
export interface ChatMessageRow {
  id: string;
  role: 'user' | 'assistant' | 'error';
  body: string;
}

export async function createChat(title: string): Promise<string> {
  const db = await getDb();
  const id = newId('chat');
  const now = Date.now();
  await db.runAsync('INSERT INTO chats (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)', id, title, now, now);
  return id;
}

export async function updateChatTitle(chatId: string, title: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE chats SET title = ? WHERE id = ?', title, chatId);
}

export async function appendChatMessage(m: { id: string; chatId: string; role: ChatMessageRow['role']; body: string }): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT INTO chat_messages (id, chat_id, role, body, created_at) VALUES (?, ?, ?, ?, ?)', m.id, m.chatId, m.role, m.body, now);
    await db.runAsync('UPDATE chats SET updated_at = ? WHERE id = ?', now, m.chatId);
  });
}

export async function deleteChatMessage(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM chat_messages WHERE id = ?', id);
}

export async function loadChats(): Promise<ChatSummary[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; title: string; updated_at: number }>('SELECT id, title, updated_at FROM chats ORDER BY updated_at DESC');
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at }));
}

export async function loadChatMessages(chatId: string): Promise<ChatMessageRow[]> {
  const db = await getDb();
  return db.getAllAsync<ChatMessageRow>('SELECT id, role, body FROM chat_messages WHERE chat_id = ? ORDER BY created_at, rowid', chatId);
}

export async function deleteChat(chatId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM chat_messages WHERE chat_id = ?', chatId);
  await db.runAsync('DELETE FROM chats WHERE id = ?', chatId);
}

// ---------- Holdings (from an uploaded sheet) ----------
// Holdings are not in the undo history. The UI confirms replace and remove instead.

export async function loadHoldings(): Promise<Holding[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>('SELECT * FROM holdings ORDER BY value_minor DESC');
  return rows.map(toHolding);
}

// Swaps the whole holdings list for the rows from one sheet, and records the file name and import time.
export async function replaceHoldings(rows: Omit<Holding, 'id'>[], fileName: string, currency: CurrencyCode): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const now = nowIso();
    await db.runAsync('DELETE FROM holdings');
    for (const h of rows) {
      await db.runAsync(
        'INSERT INTO holdings (id, name, symbol, asset_type, sector, cap, quantity, invested_minor, value_minor, day_change_pct, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        newId('hld'),
        h.name,
        h.symbol,
        h.assetType,
        h.sector,
        h.cap,
        h.quantity,
        h.investedMinor,
        h.valueMinor,
        h.dayChangePct,
        currency,
        now,
      );
    }
    for (const [key, value] of [
      ['holdings_file', fileName],
      ['holdings_imported_at', now],
    ]) {
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key,
        value,
      );
    }
  });
}

export async function clearHoldings(): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM holdings');
    await db.runAsync("DELETE FROM settings WHERE key IN ('holdings_file', 'holdings_imported_at')");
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
    archived: false,
    excludeFromTotal: false,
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

// Archives or restores an account, and sets whether it counts toward net worth. Balances and payments are never
// changed. The primary account cannot be archived.
export async function setAccountFlags(id: string, flags: { archived?: boolean; excludeFromTotal?: boolean }): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Changed account');
    const row = await db.getFirstAsync<Row>('SELECT is_primary FROM accounts WHERE id = ?', id);
    if (!row) throw new Error('This account no longer exists.');
    if (flags.archived && row.is_primary === 1) throw new Error('The primary account cannot be archived.');
    if (flags.archived !== undefined) await db.runAsync('UPDATE accounts SET archived = ? WHERE id = ?', flags.archived ? 1 : 0, id);
    if (flags.excludeFromTotal !== undefined) {
      await db.runAsync('UPDATE accounts SET exclude_from_total = ? WHERE id = ?', flags.excludeFromTotal ? 1 : 0, id);
    }
  });
}

// Deleting an account also deletes every payment that touches it (as paid-from or transfer target),
// their splits, and the repayments that were paid into it. Keeps one primary account afterwards.
export async function deleteAccount(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const blocked =
      (await db.getFirstAsync<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM repayments WHERE account_id = ?)
              + (SELECT COUNT(*) FROM friend_payments WHERE account_id = ?)
              + (SELECT COUNT(*) FROM transactions WHERE account_id = ? AND paid_by_friend_id IS NOT NULL) AS n`,
        id,
        id,
        id,
      ))?.n ?? 0;
    if (blocked > 0) {
      throw new Error('This account still has repayments, friend payments or friend-paid expenses. Move or remove them first.');
    }
    await recordBefore('Deleted account');
    await db.runAsync('DELETE FROM planned_items WHERE account_id = ? OR to_account_id = ?', id, id);
    await db.runAsync('DELETE FROM repayments WHERE account_id = ?', id);
    await db.runAsync('DELETE FROM friend_payments WHERE account_id = ?', id);
    await reopenPostedFor(db, 'SELECT id FROM transactions WHERE account_id = ? OR to_account_id = ?', id, id);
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
    // Deleting a category would silently drop it from budgets, changing what they count. Ask the user to fix the budget first.
    const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM budget_categories WHERE category_id = ?', id);
    if (used && used.n > 0) throw new Error('A budget uses this category. Remove it from the budget first.');
    await recordBefore('Deleted category');
    await db.runAsync('UPDATE transactions SET category_id = NULL WHERE category_id = ?', id);
    await db.runAsync('UPDATE planned_items SET category_id = NULL WHERE category_id = ?', id);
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

export async function updateFriend(id: string, name: string): Promise<void> {
  const db = await getDb();
  const clean = name.trim();
  if (!clean) throw new Error('Enter a name.');
  await db.withTransactionAsync(async () => {
    await recordBefore('Renamed person');
    await db.runAsync('UPDATE friends SET name = ? WHERE id = ?', clean, id);
  });
}

// Refuses when the friend has any activity, so balances and history stay intact.
export async function deleteFriend(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const used = await db.getFirstAsync<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM transactions WHERE paid_by_friend_id = ?)
            + (SELECT COUNT(*) FROM splits WHERE friend_id = ?)
            + (SELECT COUNT(*) FROM split_shares WHERE friend_id = ?)
            + (SELECT COUNT(*) FROM friend_payments WHERE friend_id = ?)
            + (SELECT COUNT(*) FROM planned_items WHERE paid_by_friend_id = ?)
            + (SELECT COUNT(*) FROM planned_splits WHERE friend_id = ?)
            + (SELECT COUNT(*) FROM planned_split_shares WHERE friend_id = ?) AS n`,
      id, id, id, id, id, id, id,
    );
    if ((used?.n ?? 0) > 0) throw new Error("Has activity, can't delete.");
    await recordBefore('Deleted person');
    // Leaving a group is not activity: the friend is taken out of every group first.
    await db.runAsync('DELETE FROM friend_group_members WHERE friend_id = ?', id);
    await db.runAsync('DELETE FROM friends WHERE id = ?', id);
  });
}

// ---------- Friend groups ----------
// A group is a named set of friends. It only fills in the friends of a split; the split itself is stored per friend.

async function assertFriendsExist(db: SQLite.SQLiteDatabase, ids: string[]): Promise<void> {
  for (const fid of ids) {
    if (!(await db.getFirstAsync<{ id: string }>('SELECT id FROM friends WHERE id = ?', fid))) {
      throw new Error('One of the friends no longer exists.');
    }
  }
}

export async function createGroup(name: string, friendIds: string[]): Promise<FriendGroup> {
  const clean = cleanGroup(name, friendIds);
  const db = await getDb();
  const group: FriendGroup = { id: newId('grp'), name: clean.name, friendIds: clean.friendIds, createdAt: nowIso() };
  await db.withTransactionAsync(async () => {
    if (await db.getFirstAsync<{ id: string }>('SELECT id FROM friend_groups WHERE name = ?', clean.name)) {
      throw new Error('A group with that name already exists.');
    }
    await assertFriendsExist(db, clean.friendIds);
    await recordBefore('Added group');
    await db.runAsync('INSERT INTO friend_groups (id, name, created_at) VALUES (?, ?, ?)', group.id, group.name, group.createdAt);
    for (const fid of group.friendIds) {
      await db.runAsync('INSERT INTO friend_group_members (group_id, friend_id) VALUES (?, ?)', group.id, fid);
    }
  });
  return group;
}

export async function updateGroup(id: string, name: string, friendIds: string[]): Promise<void> {
  const clean = cleanGroup(name, friendIds);
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    if (await db.getFirstAsync<{ id: string }>('SELECT id FROM friend_groups WHERE name = ? AND id <> ?', clean.name, id)) {
      throw new Error('A group with that name already exists.');
    }
    await assertFriendsExist(db, clean.friendIds);
    await recordBefore('Edited group');
    await db.runAsync('UPDATE friend_groups SET name = ? WHERE id = ?', clean.name, id);
    await db.runAsync('DELETE FROM friend_group_members WHERE group_id = ?', id);
    for (const fid of clean.friendIds) {
      await db.runAsync('INSERT INTO friend_group_members (group_id, friend_id) VALUES (?, ?)', id, fid);
    }
  });
}

// Past splits keep their friends; only the saved set is removed.
export async function deleteGroup(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted group');
    await db.runAsync('DELETE FROM friend_groups WHERE id = ?', id);
  });
}

// ---------- Tags ----------

export async function createTag(name: string): Promise<Tag> {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a tag name.');
  const db = await getDb();
  const tag: Tag = { id: newId('tag'), name: clean, createdAt: nowIso() };
  await db.withTransactionAsync(async () => {
    const dup = await db.getFirstAsync<{ id: string }>('SELECT id FROM tags WHERE name = ?', clean);
    if (dup) throw new Error('That tag already exists.');
    await recordBefore('Added tag');
    await db.runAsync('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)', tag.id, tag.name, tag.createdAt);
  });
  return tag;
}

export async function renameTag(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a tag name.');
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const dup = await db.getFirstAsync<{ id: string }>('SELECT id FROM tags WHERE name = ? AND id <> ?', clean, id);
    if (dup) throw new Error('That tag already exists.');
    await recordBefore('Renamed tag');
    await db.runAsync('UPDATE tags SET name = ? WHERE id = ?', clean, id);
  });
}

// Links to payments are removed too (foreign keys cascade). The payments themselves stay.
export async function deleteTag(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted tag');
    await db.runAsync('DELETE FROM tags WHERE id = ?', id);
  });
}

// Call inside a db transaction. Replaces the tag links of one payment.
async function writeTransactionTags(db: SQLite.SQLiteDatabase, transactionId: string, tagIds: string[]): Promise<void> {
  await db.runAsync('DELETE FROM transaction_tags WHERE transaction_id = ?', transactionId);
  for (const tagId of new Set(tagIds)) {
    await db.runAsync('INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)', transactionId, tagId);
  }
}

export async function setTransactionTags(transactionId: string, tagIds: string[]): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited tags');
    await writeTransactionTags(db, transactionId, tagIds);
  });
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
  // Optional split. Only valid for expenses paid for by you and shared with one to ten friends.
  split?: SplitSpec;
  // Set when a friend paid for you. Counts as your expense; your wallet is not debited.
  paidByFriendId?: string | null;
  // Tags of the payment. On edit, leave undefined to keep the current tags.
  tagIds?: string[];
  // Foreign payment: amountMinor is ignored and recomputed from fx. input.currency stays the account currency.
  fx?: FxInput;
  // Pays a bill (kind 'posted') with this new transaction.
  bill?: { plannedId: string; appliedMinor: number };
}

// The transactions INSERT, shared by createTransaction and postPlanned. Call inside a db transaction.
async function insertTransactionRow(db: SQLite.SQLiteDatabase, tx: Transaction): Promise<void> {
  await db.runAsync(
    `INSERT INTO transactions (id, type, amount_minor, currency, account_id, to_account_id, category_id,
      title, note, occurred_on, occurred_time, personal_minor, paid_by_friend_id, created_at, updated_at,
      orig_amount_minor, orig_currency, fx_rate, fx_rate_on, fx_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    tx.origAmountMinor ?? null,
    tx.origCurrency ?? null,
    tx.fxRate ?? null,
    tx.fxRateOn ?? null,
    tx.fxSource ?? null,
  );
}

export interface FxInput {
  origAmountMinor: number;
  origCurrency: CurrencyCode;
  rate: number; // account-currency units per one origCurrency unit, fetched by the caller
  rateOn: string;
  source: 'reference' | 'manual';
}

// Writes the split header and one share per friend. Call inside a db transaction. Shares must be above zero and
// your share plus the shares must equal the total, or nothing is written.
async function insertSplitRows(
  db: SQLite.SQLiteDatabase,
  transactionId: string,
  totalMinor: number,
  mode: string,
  result: MultiSplitResult,
  now: string,
): Promise<void> {
  const friendsTotal = result.shares.reduce((sum, sh) => sum + sh.shareMinor, 0);
  if (result.shares.length === 0 || result.shares.some((sh) => !(sh.shareMinor > 0))) {
    throw new Error('Every friend in a split needs a share above zero.');
  }
  if (result.yourShareMinor + friendsTotal !== totalMinor) throw new Error('The split does not add up to the total.');
  const headerId = newId('spl');
  await db.runAsync(
    `INSERT INTO splits (id, transaction_id, friend_id, mode, your_share_minor, friend_share_minor, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    headerId,
    transactionId,
    result.shares[0].friendId,
    mode,
    result.yourShareMinor,
    friendsTotal,
    now,
  );
  for (const sh of result.shares) {
    await db.runAsync(
      'INSERT INTO split_shares (id, split_id, friend_id, share_minor, created_at) VALUES (?, ?, ?, ?, ?)',
      newId('shr'),
      headerId,
      sh.friendId,
      sh.shareMinor,
      now,
    );
  }
}

async function assertAccountUsable(db: SQLite.SQLiteDatabase, accountId: string, currency?: string): Promise<void> {
  const acc = await db.getFirstAsync<{ currency: string; archived: number }>(
    'SELECT currency, archived FROM accounts WHERE id = ?',
    accountId,
  );
  if (!acc) throw new Error('That account no longer exists.');
  if (acc.archived === 1) throw new Error('Pick an active account.');
  if (currency && acc.currency !== currency) throw new Error("The account must use the transaction's currency.");
}

// Records a bill payment and closes the bill when nothing remains. Call inside a db transaction.
// tx needs its amounts so the applied amount can be validated in the bill's currency.
async function addBillPayment(
  db: SQLite.SQLiteDatabase,
  bill: Row,
  tx: Transaction,
  appliedMinor: number,
  kind: 'posted' | 'linked',
  now: string,
): Promise<void> {
  const paidRow = await db.getFirstAsync<{ paid: number | null }>(
    'SELECT SUM(applied_minor) AS paid FROM bill_payments WHERE planned_id = ?',
    bill.id,
  );
  const item = {
    type: bill.type as string,
    amountMinor: bill.amount_minor as number,
    currency: bill.currency as string,
    paidMinor: paidRow?.paid ?? 0,
    status: bill.status as string,
  };
  const problem = validatePayment(item, tx, appliedMinor);
  if (problem) throw new Error(problem);
  await db.runAsync(
    'INSERT INTO bill_payments (id, planned_id, transaction_id, applied_minor, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    newId('bpy'),
    bill.id,
    tx.id,
    appliedMinor,
    kind,
    now,
  );
  const remaining = item.amountMinor - item.paidMinor;
  if (afterPayment(remaining, appliedMinor) === 'posted') {
    const last = await db.getFirstAsync<{ d: string | null }>(
      'SELECT MAX(t.occurred_on) AS d FROM bill_payments b JOIN transactions t ON t.id = b.transaction_id WHERE b.planned_id = ?',
      bill.id,
    );
    await db.runAsync(
      "UPDATE planned_items SET status = 'posted', posted_on = ?, link_mode = ?, updated_at = ? WHERE id = ? AND status = 'planned'",
      last?.d ?? tx.occurredOn,
      kind === 'linked' ? bill.link_mode ?? null : null,
      now,
      bill.id,
    );
    const ps = await db.getFirstAsync<Row>('SELECT * FROM planned_splits WHERE planned_id = ?', bill.id);
    await insertNextOccurrence(db, bill, ps ?? null, now);
  } else {
    await db.runAsync('UPDATE planned_items SET updated_at = ? WHERE id = ?', now, bill.id);
  }
}

export async function createTransaction(input: NewTransaction): Promise<Transaction> {
  if (!input.fx && !input.split && (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0)) {
    throw new Error('Enter an amount above zero.');
  }
  if (input.fx) {
    if (input.type === 'transfer') throw new Error('A transfer cannot be in a foreign currency.');
    if (input.split) throw new Error('A foreign payment cannot be split.');
    if (!Number.isInteger(input.fx.origAmountMinor) || input.fx.origAmountMinor <= 0 || !(input.fx.rate > 0)) {
      throw new Error('Enter an amount above zero.');
    }
    if (input.fx.origCurrency === input.currency) throw new Error('Pick a different currency.');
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
  const fx = input.fx;
  const amountMinor = fx ? convertMinor(fx.origAmountMinor, fx.origCurrency, input.currency, fx.rate) : input.amountMinor;
  const personal = input.split ? splitFromSpec(input.split, amountMinor) : null;

  const tx: Transaction = {
    id: txId,
    type: input.type,
    amountMinor,
    currency: input.currency,
    accountId: input.accountId,
    toAccountId: input.type === 'transfer' ? input.toAccountId ?? null : null,
    categoryId: input.categoryId ?? null,
    title: input.title?.trim() ?? '',
    note: input.note?.trim() ?? '',
    occurredOn: input.occurredOn,
    occurredTime: input.occurredTime ?? '00:00',
    personalMinor: personal ? personal.yourShareMinor : amountMinor,
    paidByFriendId: input.paidByFriendId ?? null,
    origAmountMinor: fx ? fx.origAmountMinor : null,
    origCurrency: fx ? fx.origCurrency : null,
    fxRate: fx ? fx.rate : null,
    fxRateOn: fx ? fx.rateOn : null,
    fxSource: fx ? fx.source : null,
    createdAt: now,
    updatedAt: now,
  };

  await db.withTransactionAsync(async () => {
    await assertAccountUsable(db, input.accountId, input.currency);
    await recordBefore('Added payment');
    let bill: Row | null = null;
    if (input.bill) {
      bill = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', input.bill.plannedId);
      if (!bill) throw new Error('This planned item no longer exists.');
      const shared = await db.getFirstAsync<{ id: string }>('SELECT id FROM planned_splits WHERE planned_id = ?', bill.id);
      if (shared || bill.paid_by_friend_id) throw new Error('This bill has friend shares. Pay it from the bill, not by linking.');
    }
    await insertTransactionRow(db, tx);
    if (bill && input.bill) await addBillPayment(db, bill, tx, input.bill.appliedMinor, 'posted', now);
    if (input.tagIds && input.tagIds.length > 0) await writeTransactionTags(db, txId, input.tagIds);

    if (input.split && personal) await insertSplitRows(db, txId, amountMinor, input.split.mode, personal, now);
  });

  return tx;
}

// Deleting a transaction also removes its split and that split's repayments (foreign keys cascade).
export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted payment');
    await reopenPostedFor(db, '?', id);
    await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
  });
}

// Deletes many payments in one undo step. Chunks keep the SQL parameter list small.
export async function deleteTransactions(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore(`Deleted ${ids.length} payments`);
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const marks = chunk.map(() => '?').join(', ');
      await reopenPostedFor(db, marks, ...chunk);
      await db.runAsync(`DELETE FROM transactions WHERE id IN (${marks})`, ...chunk);
    }
  });
}

// Changes the category, account or tags of many payments in one undo step. Amounts and splits are left alone.
// Split expenses with repayments may change account too: repayments keep their own account.
// Category applies only to income and expense rows; an account must share the payment's currency.
export async function bulkUpdateTransactions(
  ids: string[],
  patch: { categoryId?: string | null; accountId?: string; addTagIds?: string[] },
): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore(`Edited ${ids.length} payments`);
    let accountCurrency: string | null = null;
    if (patch.accountId) {
      const acc = await db.getFirstAsync<{ currency: string; archived: number }>('SELECT currency, archived FROM accounts WHERE id = ?', patch.accountId);
      if (!acc) throw new Error('That account no longer exists.');
      if (acc.archived === 1) throw new Error('Pick an active account.');
      accountCurrency = acc.currency;
    }
    let categoryKind: string | null = null;
    if (patch.categoryId) {
      const cat = await db.getFirstAsync<{ kind: string }>('SELECT kind FROM categories WHERE id = ?', patch.categoryId);
      categoryKind = cat?.kind ?? null;
    }
    const now = nowIso();
    for (const id of ids) {
      if (patch.categoryId !== undefined) {
        await db.runAsync(
          "UPDATE transactions SET category_id = ?, updated_at = ? WHERE id = ? AND type != 'transfer' AND (? IS NULL OR type = ?)",
          patch.categoryId,
          now,
          id,
          categoryKind,
          categoryKind,
        );
      }
      if (patch.accountId) {
        await db.runAsync(
          'UPDATE transactions SET account_id = ?, updated_at = ? WHERE id = ? AND currency = ? AND (to_account_id IS NULL OR to_account_id != ?)',
          patch.accountId,
          now,
          id,
          accountCurrency,
          patch.accountId,
        );
      }
      for (const tagId of patch.addTagIds ?? []) {
        await db.runAsync('INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)', id, tagId);
      }
    }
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
  // input.splitId is the id of one friend's share (Split.id). The repayment pays down that share only.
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
    const share = await db.getFirstAsync<{ split_id: string; share_minor: number }>(
      'SELECT split_id, share_minor FROM split_shares WHERE id = ?',
      input.splitId,
    );
    if (!share) throw new Error('This split no longer exists.');
    const expDate = await db.getFirstAsync<{ d: string }>(
      'SELECT t.occurred_on AS d FROM splits s JOIN transactions t ON t.id = s.transaction_id WHERE s.id = ?',
      share.split_id,
    );
    if (expDate && input.occurredOn < expDate.d) throw new Error("The repayment can't be before the expense.");
    if (input.occurredOn > todayIso()) throw new Error("The repayment date can't be in the future.");
    const acc = await db.getFirstAsync<{ currency: string; archived: number }>(
      'SELECT currency, archived FROM accounts WHERE id = ?',
      input.accountId,
    );
    if (!acc) throw new Error('That account no longer exists.');
    if (acc.archived === 1) throw new Error('Pick an active account.');
    const exp = await db.getFirstAsync<{ currency: string }>(
      'SELECT t.currency AS currency FROM splits s JOIN transactions t ON t.id = s.transaction_id WHERE s.id = ?',
      share.split_id,
    );
    if (exp && exp.currency !== acc.currency) throw new Error("The account must use the expense's currency.");
    const paid =
      (await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(amount_minor), 0) AS total FROM repayments WHERE share_id = ?',
        input.splitId,
      ))?.total ?? 0;
    if (input.amountMinor > share.share_minor - paid) throw new Error('That is more than is still owed.');
    await recordBefore('Recorded repayment');
    await db.runAsync(
      `INSERT INTO repayments (id, split_id, share_id, account_id, amount_minor, method, reference, occurred_on, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      repayment.id,
      share.split_id,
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

// Money moving between one of your accounts and a friend. Undoable like every other write.
// paid_back and lent: money leaves the account and the friend owes you more (or you owe them less).
// borrowed: money enters the account and you owe the friend more. None of these is personal spending.
export async function createFriendPayment(input: {
  friendId: string;
  accountId: string;
  amountMinor: number;
  occurredOn: string;
  note?: string;
  direction?: FriendPaymentDirection;
  currency?: string;
}): Promise<FriendPayment> {
  if (!(Number.isInteger(input.amountMinor) && input.amountMinor > 0)) throw new Error('Enter an amount above zero.');
  const direction = input.direction ?? 'paid_back';
  const db = await getDb();
  const payment: FriendPayment = {
    id: newId('fpay'),
    friendId: input.friendId,
    accountId: input.accountId,
    amountMinor: input.amountMinor,
    direction,
    occurredOn: input.occurredOn,
    note: input.note?.trim() ?? '',
    createdAt: nowIso(),
  };
  await db.withTransactionAsync(async () => {
    await assertAccountUsable(db, input.accountId, input.currency);
    await recordBefore(direction === 'lent' ? 'Lent money' : direction === 'borrowed' ? 'Borrowed money' : 'Paid friend back');
    await db.runAsync(
      'INSERT INTO friend_payments (id, friend_id, account_id, amount_minor, direction, occurred_on, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      payment.id,
      payment.friendId,
      payment.accountId,
      payment.amountMinor,
      payment.direction,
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

// ---------- Budgets ----------

type BudgetInput = Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>;
// Archived has its own setter, so an edit leaves it alone.
type BudgetEdit = Omit<BudgetInput, 'archived'>;

function validateBudget(input: BudgetEdit): void {
  if (!input.name.trim()) throw new Error('Give the budget a name.');
  if (!Number.isInteger(input.limitMinor) || input.limitMinor <= 0) throw new Error('Enter a limit above zero.');
  if (input.cadence === 'custom') {
    if (input.customDays === null || !Number.isInteger(input.customDays) || input.customDays <= 0) {
      throw new Error('Enter the number of days for this budget.');
    }
  } else if (input.customDays !== null) {
    throw new Error('Days apply only to custom budgets.');
  }
  if (input.cadence === 'once') {
    if (!input.endOn) throw new Error('A one-off budget needs an end date.');
    if (input.endOn < input.anchorOn) throw new Error('The end date cannot be before the start date.');
  }
  if (input.filterMode === 'all' && input.categories.length > 0) {
    throw new Error('Categories need an include or exclude filter.');
  }
  for (const c of input.categories) {
    if (c.limitMinor !== null && (!Number.isInteger(c.limitMinor) || c.limitMinor <= 0)) {
      throw new Error('Category limits must be above zero.');
    }
  }
}

// Filter 'all' stores no category rows, whatever the input carried.
function budgetCategoryRows(input: BudgetEdit): Budget['categories'] {
  if (input.filterMode === 'all') return [];
  return input.categories.map((c) => ({ categoryId: c.categoryId, limitMinor: c.limitMinor ?? null }));
}

async function writeBudgetCategories(db: SQLite.SQLiteDatabase, budgetId: string, categories: Budget['categories']) {
  for (const c of categories) {
    await db.runAsync(
      'INSERT INTO budget_categories (budget_id, category_id, limit_minor) VALUES (?, ?, ?)',
      budgetId,
      c.categoryId,
      c.limitMinor,
    );
  }
}

export async function createBudget(input: BudgetInput): Promise<Budget> {
  validateBudget(input);
  const db = await getDb();
  const now = nowIso();
  const budget: Budget = {
    ...input,
    id: newId('bud'),
    name: input.name.trim(),
    categories: budgetCategoryRows(input),
    createdAt: now,
    updatedAt: now,
  };
  await db.withTransactionAsync(async () => {
    await recordBefore('Added budget');
    await db.runAsync(
      `INSERT INTO budgets (id, name, cadence, custom_days, anchor_on, end_on, limit_minor, filter_mode,
        pinned, archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      budget.id,
      budget.name,
      budget.cadence,
      budget.customDays,
      budget.anchorOn,
      budget.endOn,
      budget.limitMinor,
      budget.filterMode,
      0,
      budget.archived ? 1 : 0,
      budget.createdAt,
      budget.updatedAt,
    );
    await writeBudgetCategories(db, budget.id, budget.categories);
  });
  return budget;
}

// Replaces the budget's settings and category rows. created_at and archived are kept.
export async function updateBudget(id: string, input: BudgetEdit): Promise<void> {
  validateBudget(input);
  const db = await getDb();
  const categories = budgetCategoryRows(input);
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited budget');
    await db.runAsync('DELETE FROM budget_categories WHERE budget_id = ?', id);
    await db.runAsync(
      `UPDATE budgets SET name = ?, cadence = ?, custom_days = ?, anchor_on = ?, end_on = ?, limit_minor = ?,
        filter_mode = ?, updated_at = ? WHERE id = ?`,
      input.name.trim(),
      input.cadence,
      input.customDays,
      input.anchorOn,
      input.endOn,
      input.limitMinor,
      input.filterMode,
      nowIso(),
      id,
    );
    await writeBudgetCategories(db, id, categories);
  });
}

// Sets or clears (null) the limit of one category row in an 'include' budget.
export async function setBudgetCategoryLimit(budgetId: string, categoryId: string, limitMinor: number | null): Promise<void> {
  if (limitMinor !== null && (!Number.isInteger(limitMinor) || limitMinor <= 0)) {
    throw new Error('Enter a limit above zero.');
  }
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited category limit');
    const result = await db.runAsync(
      'UPDATE budget_categories SET limit_minor = ? WHERE budget_id = ? AND category_id = ?',
      limitMinor,
      budgetId,
      categoryId,
    );
    if (result.changes !== 1) throw new Error('That category is not in this budget.');
    await db.runAsync('UPDATE budgets SET updated_at = ? WHERE id = ?', nowIso(), budgetId);
  });
}

export async function setBudgetArchived(id: string, archived: boolean): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore(archived ? 'Archived budget' : 'Restored budget');
    // Archiving also unpins, so it leaves Home. Restoring never re-pins.
    if (archived) await db.runAsync('UPDATE budgets SET archived = 1, pinned = 0, updated_at = ? WHERE id = ?', nowIso(), id);
    else await db.runAsync('UPDATE budgets SET archived = 0, updated_at = ? WHERE id = ?', nowIso(), id);
  });
}

// Deleting a budget also removes its category rows (foreign keys cascade).
export async function deleteBudget(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted budget');
    await db.runAsync('DELETE FROM budgets WHERE id = ?', id);
  });
}

// Copies a budget's settings and category limits as an unarchived budget named "<name> (copy)".
export async function duplicateBudget(id: string): Promise<Budget> {
  const { budgets } = await loadSnapshot();
  const b = budgets.find((x) => x.id === id);
  if (!b) throw new Error('Budget not found.');
  return createBudget({
    name: `${b.name} (copy)`,
    cadence: b.cadence,
    customDays: b.customDays,
    anchorOn: b.anchorOn,
    endOn: b.endOn,
    limitMinor: b.limitMinor,
    filterMode: b.filterMode,
    categories: b.categories,
    archived: false,
  });
}

// ---------- Planned items ----------
// Planned items stay out of the ledger until posted. postPlanned turns one into a normal transaction,
// copying its split and friend payer. No balance reads planned splits before then.

export interface NewPlanned {
  type: TransactionType;
  amountMinor: number;
  currency: CurrencyCode;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  title?: string;
  note?: string;
  dueOn: string;
  split?: SplitSpec;
  paidByFriendId?: string | null;
  repeatEvery?: PlannedRepeat;
  repeatUntil?: string | null;
  remind?: boolean | null;
  remindDays?: number | null;
}

interface PlannedSplitValues {
  mode: PlannedSplit['mode'];
  yourShareMinor: number;
  shares: { friendId: string; shareMinor: number }[];
}

// Writes the planned split header and one share per friend. Call inside a db transaction.
async function insertPlannedSplitRows(
  db: SQLite.SQLiteDatabase,
  plannedId: string,
  totalMinor: number,
  split: PlannedSplitValues,
  now: string,
): Promise<void> {
  const friendsTotal = split.shares.reduce((sum, sh) => sum + sh.shareMinor, 0);
  if (split.shares.length === 0 || split.shares.some((sh) => !(sh.shareMinor > 0))) {
    throw new Error('Every friend in a split needs a share above zero.');
  }
  if (split.yourShareMinor + friendsTotal !== totalMinor) throw new Error('The split does not add up to the total.');
  const headerId = newId('psp');
  await db.runAsync(
    `INSERT INTO planned_splits (id, planned_id, friend_id, mode, your_share_minor, friend_share_minor, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    headerId,
    plannedId,
    split.shares[0].friendId,
    split.mode,
    split.yourShareMinor,
    friendsTotal,
    now,
  );
  for (const sh of split.shares) {
    await db.runAsync(
      'INSERT INTO planned_split_shares (id, planned_split_id, friend_id, share_minor, created_at) VALUES (?, ?, ?, ?, ?)',
      newId('psh'),
      headerId,
      sh.friendId,
      sh.shareMinor,
      now,
    );
  }
}

async function plannedShares(db: SQLite.SQLiteDatabase, plannedSplitId: string): Promise<{ friendId: string; shareMinor: number }[]> {
  const rows = await db.getAllAsync<{ friend_id: string; share_minor: number }>(
    'SELECT friend_id, share_minor FROM planned_split_shares WHERE planned_split_id = ? ORDER BY created_at, id',
    plannedSplitId,
  );
  return rows.map((r) => ({ friendId: r.friend_id, shareMinor: r.share_minor }));
}

// Checks the item and returns its computed split (or null). Uses the same split rules as normal payments.
function validatePlanned(input: NewPlanned): PlannedSplitValues | null {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error('Enter an amount above zero.');
  if (input.type === 'transfer' && (!input.toAccountId || input.toAccountId === input.accountId)) {
    throw new Error('A transfer needs a different destination account.');
  }
  if (!input.dueOn) throw new Error('Pick a due date.');
  if (input.repeatUntil && input.repeatUntil < input.dueOn) throw new Error('The end date must be on or after the due date.');
  if (input.split && input.type !== 'expense') throw new Error('Only expenses can be split.');
  if (input.paidByFriendId && (input.type !== 'expense' || input.split)) {
    throw new Error('Only a plain expense can be paid by a friend.');
  }
  if (!input.split) return null;
  const result = splitFromSpec(input.split, input.amountMinor);
  return { mode: input.split.mode, yourShareMinor: result.yourShareMinor, shares: result.shares };
}

const dayOfIso = (iso: string): number => Number(iso.slice(8, 10));

// Inserts the next occurrence of a repeating item when the series goes on. A series has one open occurrence,
// so this runs once per post or skip. Call inside a db transaction. Paused and ended series add nothing.
async function insertNextOccurrence(db: SQLite.SQLiteDatabase, row: Row, splitRow: Row | null, now: string): Promise<void> {
  const every = row.repeat_every as PlannedRepeat;
  if (every === 'none' || row.repeat_paused === 1) return;
  const repeatDay: number = row.repeat_day ?? dayOfIso(row.due_on);
  const next = nextOccurrence(row.due_on, every, repeatDay);
  if (row.repeat_until && next > row.repeat_until) return;
  const seriesKey: string = row.series_id ?? row.id;
  const open = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM planned_items WHERE (series_id = ? OR id = ?) AND status = 'planned' AND due_on = ? LIMIT 1",
    seriesKey,
    seriesKey,
    next,
  );
  if (open) return;
  const id = newId('pln');
  await db.runAsync(
    `INSERT INTO planned_items (id, type, amount_minor, currency, account_id, to_account_id, category_id,
      title, note, due_on, status, posted_on, posted_tx_id, created_at, updated_at, paid_by_friend_id,
      repeat_every, repeat_day, repeat_until, repeat_paused, series_id, match_tag_id, remind, remind_days)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned', NULL, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    id,
    row.type,
    row.amount_minor,
    row.currency,
    row.account_id,
    row.to_account_id ?? null,
    row.category_id ?? null,
    row.title ?? '',
    row.note ?? '',
    next,
    now,
    now,
    row.paid_by_friend_id ?? null,
    every,
    repeatDay,
    row.repeat_until ?? null,
    row.series_id ?? row.id,
    row.match_tag_id ?? null,
    row.remind ?? null,
    row.remind_days ?? null,
  );
  if (splitRow) {
    const shares = await plannedShares(db, splitRow.id);
    if (shares.length > 0) {
      await insertPlannedSplitRows(db, id, row.amount_minor, { mode: splitRow.mode, yourShareMinor: splitRow.your_share_minor, shares }, now);
    }
  }
}

export async function createPlanned(input: NewPlanned): Promise<PlannedItem> {
  const split = validatePlanned(input);
  const db = await getDb();
  const now = nowIso();
  const repeats = (input.repeatEvery ?? 'none') !== 'none';
  const id = newId('pln');
  const item: PlannedItem = {
    id,
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    accountId: input.accountId,
    toAccountId: input.type === 'transfer' ? input.toAccountId ?? null : null,
    categoryId: input.categoryId ?? null,
    title: input.title?.trim() ?? '',
    note: input.note?.trim() ?? '',
    dueOn: input.dueOn,
    status: 'planned',
    postedOn: null,
    postedTxId: null,
    paidMinor: 0,
    paymentTxIds: [],
    linkedTxIds: [],
    remind: input.remind ?? null,
    remindDays: input.remindDays ?? null,
    paidByFriendId: input.paidByFriendId ?? null,
    repeatEvery: input.repeatEvery ?? 'none',
    repeatDay: repeats ? dayOfIso(input.dueOn) : null,
    repeatUntil: repeats ? input.repeatUntil ?? null : null,
    repeatPaused: false,
    seriesId: repeats ? id : null,
    matchTagId: null,
    linkMode: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.withTransactionAsync(async () => {
    await recordBefore('Added planned item');
    await db.runAsync(
      `INSERT INTO planned_items (id, type, amount_minor, currency, account_id, to_account_id, category_id,
        title, note, due_on, status, posted_on, posted_tx_id, created_at, updated_at, paid_by_friend_id,
        repeat_every, repeat_day, repeat_until, repeat_paused, series_id, remind, remind_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      item.id,
      item.type,
      item.amountMinor,
      item.currency,
      item.accountId,
      item.toAccountId,
      item.categoryId,
      item.title,
      item.note,
      item.dueOn,
      item.status,
      item.postedOn,
      item.postedTxId,
      item.createdAt,
      item.updatedAt,
      item.paidByFriendId,
      item.repeatEvery,
      item.repeatDay,
      item.repeatUntil,
      item.repeatPaused ? 1 : 0,
      item.seriesId,
      item.remind === null ? null : item.remind ? 1 : 0,
      item.remindDays,
    );
    if (split) await insertPlannedSplitRows(db, item.id, item.amountMinor, split, now);
  });
  return item;
}

// Only a planned (not yet posted or skipped) item can be edited.
export async function updatePlanned(id: string, input: NewPlanned, keepSplit = false): Promise<void> {
  const split = validatePlanned(input);
  const repeats = (input.repeatEvery ?? 'none') !== 'none';
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Edited planned item');
    const cur = await db.getFirstAsync<Row>('SELECT type, currency, repeat_every, repeat_day, due_on FROM planned_items WHERE id = ?', id);
    const paidRow = await db.getFirstAsync<{ paid: number | null }>(
      'SELECT SUM(applied_minor) AS paid FROM bill_payments WHERE planned_id = ?',
      id,
    );
    const paid = paidRow?.paid ?? 0;
    if (cur && paid > 0) {
      if (input.amountMinor <= paid) throw new Error('The bill amount must stay above what is already paid.');
      if (input.type !== cur.type || input.currency !== cur.currency) {
        throw new Error('Unlink the payments before changing the type or currency.');
      }
    }
    // An omitted category or note is kept as it is. A transfer never carries a category.
    const setCategory = input.type === 'transfer' || input.categoryId !== undefined;
    const setNote = input.note !== undefined;
    const result = await db.runAsync(
      `UPDATE planned_items SET type = ?, amount_minor = ?, currency = ?, account_id = ?, to_account_id = ?,
        category_id = CASE WHEN ? THEN ? ELSE category_id END, title = ?,
        note = CASE WHEN ? THEN ? ELSE note END, due_on = ?, updated_at = ?, paid_by_friend_id = ?,
        repeat_every = ?, repeat_day = ?, repeat_until = ?, remind = ?, remind_days = ?
       WHERE id = ? AND status = 'planned'`,
      input.type,
      input.amountMinor,
      input.currency,
      input.accountId,
      input.type === 'transfer' ? input.toAccountId ?? null : null,
      setCategory ? 1 : 0,
      input.type === 'transfer' ? null : input.categoryId ?? null,
      input.title?.trim() ?? '',
      setNote ? 1 : 0,
      input.note?.trim() ?? '',
      input.dueOn,
      nowIso(),
      input.paidByFriendId ?? null,
      repeats ? input.repeatEvery ?? 'none' : 'none',
      repeats
        ? cur && cur.repeat_day != null && cur.repeat_every === input.repeatEvery && cur.due_on === input.dueOn
          ? cur.repeat_day
          : dayOfIso(input.dueOn)
        : null,
      repeats ? input.repeatUntil ?? null : null,
      input.remind == null ? null : input.remind ? 1 : 0,
      input.remindDays ?? null,
      id,
    );
    if (result.changes !== 1) throw new Error('Only planned items can be edited.');
    // The split is replaced as a whole, since the amount may have changed. Changing type drops it.
    if (!keepSplit) {
      await db.runAsync('DELETE FROM planned_splits WHERE planned_id = ?', id);
      if (split) await insertPlannedSplitRows(db, id, input.amountMinor, split, nowIso());
    }
  });
}

export async function skipPlanned(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Skipped planned item');
    const now = nowIso();
    const result = await db.runAsync(
      "UPDATE planned_items SET status = 'skipped', updated_at = ? WHERE id = ? AND status = 'planned'",
      now,
      id,
    );
    if (result.changes !== 1) throw new Error('Already posted or skipped.');
    const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', id);
    if (!row) throw new Error('This planned item no longer exists.');
    const ps = await db.getFirstAsync<Row>('SELECT * FROM planned_splits WHERE planned_id = ?', id);
    await insertNextOccurrence(db, row, ps ?? null, now);
  });
}

// Pause and resume keep the open occurrence. Stop turns it into a one-off and ends the series.
export async function pausePlanned(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Paused repeat');
    const result = await db.runAsync(
      "UPDATE planned_items SET repeat_paused = 1, updated_at = ? WHERE id = ? AND status = 'planned' AND repeat_every != 'none' AND repeat_paused = 0",
      nowIso(),
      id,
    );
    if (result.changes !== 1) throw new Error('Only a repeating item can be paused.');
  });
}

export async function resumePlanned(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Resumed repeat');
    const row = await db.getFirstAsync<Row>(
      "SELECT * FROM planned_items WHERE id = ? AND status = 'planned' AND repeat_paused = 1",
      id,
    );
    if (!row) throw new Error('Only a paused item can be resumed.');
    const every = row.repeat_every as PlannedRepeat;
    if (every === 'none') throw new Error('Only a repeating item can be resumed.');
    // Lands on the first occurrence on or after today, never past the end date.
    const due = rollForwardWithin(
      row.due_on,
      every,
      row.repeat_day ?? dayOfIso(row.due_on),
      todayIso(),
      row.repeat_until ?? null,
    );
    const result = await db.runAsync(
      'UPDATE planned_items SET repeat_paused = 0, due_on = ?, updated_at = ? WHERE id = ?',
      due,
      nowIso(),
      id,
    );
    if (result.changes !== 1) throw new Error('Only a paused item can be resumed.');
  });
}

export async function stopRepeat(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Stopped repeat');
    // Paused is cleared too, so the item lands in Upcoming as a one-off.
    const result = await db.runAsync(
      "UPDATE planned_items SET repeat_every = 'none', repeat_paused = 0, updated_at = ? WHERE id = ? AND status = 'planned' AND repeat_every != 'none'",
      nowIso(),
      id,
    );
    if (result.changes !== 1) throw new Error('Only a repeating item can be stopped.');
  });
}

export async function deletePlanned(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Deleted planned item');
    await db.runAsync('DELETE FROM planned_items WHERE id = ?', id);
  });
}

// Posts a planned item as a real transaction dated postedOn. The status flip is the first write and is
// checked, so an item can post only once. Any throw rolls back the whole change.
export async function postPlanned(
  id: string,
  postedOn: string,
  occurredTime = '00:00',
  fx?: FxInput,
): Promise<Transaction> {
  const db = await getDb();
  let posted: Transaction | undefined;
  await db.withTransactionAsync(async () => {
    await recordBefore('Posted planned item');
    const now = nowIso();
    const result = await db.runAsync(
      "UPDATE planned_items SET status = 'posted', posted_on = ?, link_mode = NULL, updated_at = ? WHERE id = ? AND status = 'planned'",
      postedOn,
      now,
      id,
    );
    if (result.changes !== 1) throw new Error('Already posted or skipped.');

    const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', id);
    if (!row) throw new Error('This planned item no longer exists.');
    const ps = await db.getFirstAsync<Row>('SELECT * FROM planned_splits WHERE planned_id = ?', id);
    const paidRow = await db.getFirstAsync<{ paid: number | null }>(
      'SELECT SUM(applied_minor) AS paid FROM bill_payments WHERE planned_id = ?',
      id,
    );
    const paid = paidRow?.paid ?? 0;
    const remaining = row.amount_minor - paid;
    if (remaining <= 0) throw new Error('Nothing is left to pay on this bill.');
    // Defensive checks. Any throw rolls the whole post back.
    if (ps && (row.type !== 'expense' || ps.your_share_minor + ps.friend_share_minor !== row.amount_minor)) {
      throw new Error('This planned split no longer matches its amount.');
    }
    if (ps && row.paid_by_friend_id) throw new Error('A planned item cannot be split and paid by a friend.');
    if ((ps || row.paid_by_friend_id) && paid > 0) {
      throw new Error('This bill has friend shares and is partly paid. Unlink the payments first.');
    }

    const acc = await db.getFirstAsync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', row.account_id);
    if (!acc) throw new Error('That account no longer exists.');
    const foreign = acc.currency !== row.currency;
    let amountMinor: number = remaining;
    let txCurrency: string = row.currency;
    let fxFields: Pick<Transaction, 'origAmountMinor' | 'origCurrency' | 'fxRate' | 'fxRateOn' | 'fxSource'> = {};
    if (foreign) {
      if (!fx) throw new Error('Enter the exchange rate for this foreign bill.');
      if (row.type === 'transfer') throw new Error('A transfer cannot be in a foreign currency.');
      if (ps) throw new Error('A foreign bill cannot be split.');
      if (fx.origCurrency !== row.currency || !(fx.rate > 0)) throw new Error('The exchange rate does not match this bill.');
      amountMinor = convertMinor(remaining, row.currency, acc.currency, fx.rate);
      txCurrency = acc.currency;
      fxFields = { origAmountMinor: remaining, origCurrency: row.currency, fxRate: fx.rate, fxRateOn: fx.rateOn, fxSource: fx.source };
    }

    const tx: Transaction = {
      id: newId('txn'),
      type: row.type,
      amountMinor,
      currency: txCurrency as CurrencyCode,
      accountId: row.account_id,
      toAccountId: row.to_account_id ?? null,
      categoryId: row.category_id ?? null,
      title: row.title ?? '',
      note: row.note ?? '',
      occurredOn: postedOn,
      occurredTime,
      personalMinor: ps ? ps.your_share_minor : amountMinor,
      paidByFriendId: row.type === 'expense' ? row.paid_by_friend_id ?? null : null,
      ...fxFields,
      createdAt: now,
      updatedAt: now,
    };
    await insertTransactionRow(db, tx);
    if (ps) {
      const shares = await plannedShares(db, ps.id);
      // An old split whose friend share was zero has no share row and nothing to post.
      if (shares.length > 0) {
        await insertSplitRows(db, tx.id, row.amount_minor, ps.mode, { yourShareMinor: ps.your_share_minor, shares }, now);
      }
    }
    const problem = validatePayment(
      { type: row.type as string, amountMinor: row.amount_minor as number, currency: row.currency as string, paidMinor: paid, status: 'planned' },
      tx,
      remaining,
    );
    if (problem) throw new Error(problem);
    await db.runAsync(
      "INSERT INTO bill_payments (id, planned_id, transaction_id, applied_minor, kind, created_at) VALUES (?, ?, ?, ?, 'posted', ?)",
      newId('bpy'),
      id,
      tx.id,
      remaining,
      now,
    );
    // The next occurrence is dated from this item's due date, not the posted date.
    await insertNextOccurrence(db, row, ps ?? null, now);
    posted = tx;
  });
  if (!posted) throw new Error('Could not post this planned item.');
  return posted;
}

// ---------- Bill links ----------
// A planned bill can be linked to a transaction that already exists. Linking never inserts or changes a
// transaction and never copies the planned split: it only marks the bill as paid by that transaction.
// A bill is either linked or posted (postPlanned creates a transaction), never both.

// Links txId to the bill for appliedMinor (default: what fits). Must run inside a db transaction. Throws unless the
// bill is still planned, the transaction exists and fits the bill, and no other bill already uses it. The
// transaction itself is never changed. The bill closes when nothing remains.
async function applyLink(
  db: SQLite.SQLiteDatabase,
  plannedId: string,
  txId: string,
  mode: 'auto' | 'manual',
  appliedMinor?: number,
): Promise<void> {
  const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', plannedId);
  if (!row) throw new Error('This planned item no longer exists.');
  if (row.status !== 'planned') throw new Error('Already posted or skipped.');
  const txRow = await db.getFirstAsync<Row>('SELECT * FROM transactions WHERE id = ?', txId);
  if (!txRow) throw new Error('This transaction no longer exists.');
  const hasSplit = await db.getFirstAsync<{ id: string }>('SELECT id FROM planned_splits WHERE planned_id = ?', plannedId);
  if (hasSplit || row.paid_by_friend_id) {
    throw new Error('This bill has friend shares. Pay it from the bill, not by linking.');
  }
  const taken = await db.getFirstAsync<{ id: string }>('SELECT id FROM bill_payments WHERE transaction_id = ?', txId);
  if (taken) throw new Error('This transaction is already linked to a bill.');
  const tx = toTransaction(txRow);
  const paidRow = await db.getFirstAsync<{ paid: number | null }>(
    'SELECT SUM(applied_minor) AS paid FROM bill_payments WHERE planned_id = ?',
    plannedId,
  );
  const progress = billProgress({ amountMinor: row.amount_minor, status: 'planned', paidMinor: paidRow?.paid ?? 0 });
  const fits = amountInCurrency(tx, row.currency);
  if (fits === null) throw new Error("The transaction must be in the bill's currency.");
  const applied = appliedMinor ?? Math.min(progress.remainingMinor, fits);
  // addBillPayment validates, inserts the payment and closes the bill when nothing remains.
  await db.runAsync("UPDATE planned_items SET link_mode = ? WHERE id = ? AND status = 'planned'", mode, plannedId);
  await addBillPayment(db, { ...row, link_mode: mode }, tx, applied, 'linked', nowIso());
}

export async function linkPlanned(
  plannedId: string,
  txId: string,
  mode: 'auto' | 'manual' = 'manual',
  appliedMinor?: number,
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Linked bill');
    await applyLink(db, plannedId, txId, mode, appliedMinor);
  });
}

// Removes one linked payment. The transaction is left exactly as it was. A bill that was closed goes back to planned.
export async function removeBillPayment(paymentId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Removed bill payment');
    const pay = await db.getFirstAsync<Row>('SELECT * FROM bill_payments WHERE id = ?', paymentId);
    if (!pay) throw new Error('This payment no longer exists.');
    if (pay.kind !== 'linked') throw new Error('Only a linked payment can be removed. Delete the transaction instead.');
    await db.runAsync('DELETE FROM bill_payments WHERE id = ?', paymentId);
    const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', pay.planned_id);
    if (row && row.status === 'posted') await reopenPlanned(db, row, 'manual');
  });
}

// Undoes every link of a bill. The item goes back to planned and the transactions are left exactly as they were.
// The item keeps link_mode 'manual' so auto-linking leaves it alone from now on. A series' next occurrence, added
// when the bill closed, is removed again if it is still untouched, so only one occurrence stays open.
export async function unlinkPlanned(plannedId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Unlinked bill');
    const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', plannedId);
    if (!row) throw new Error('This planned item no longer exists.');
    const count = await db.getFirstAsync<{ n: number; total: number }>(
      "SELECT COUNT(*) AS n, (SELECT COUNT(*) FROM bill_payments WHERE planned_id = ?) AS total FROM bill_payments WHERE planned_id = ? AND kind = 'linked'",
      plannedId,
      plannedId,
    );
    if (row.status === 'posted' && (count?.total ?? 0) === 0) {
      await reopenPlanned(db, row, null);
      return;
    }
    if (!count || count.n === 0) throw new Error('This bill is not linked.');
    await db.runAsync("DELETE FROM bill_payments WHERE planned_id = ? AND kind = 'linked'", plannedId);
    if (row.status === 'posted') await reopenPlanned(db, row, 'manual');
    else await db.runAsync("UPDATE planned_items SET link_mode = 'manual', updated_at = ? WHERE id = ?", nowIso(), plannedId);
  });
}

// Removes one linked payment from a bill; a posted bill goes back to planned.
export async function removeBillPaymentByTx(plannedId: string, transactionId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Unlinked payment');
    const row = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', plannedId);
    if (!row) throw new Error('This planned item no longer exists.');
    const del = await db.runAsync("DELETE FROM bill_payments WHERE planned_id = ? AND transaction_id = ? AND kind = 'linked'", plannedId, transactionId);
    if (del.changes === 0) throw new Error('Only a linked payment can be unlinked. Delete the transaction instead.');
    if (del.changes === 1 && row.status === 'posted') await reopenPlanned(db, row, 'manual');
  });
}

// Puts a posted bill back to planned. A series' untouched next occurrence is removed again so only one stays open.
async function reopenPlanned(db: SQLite.SQLiteDatabase, row: Row, linkMode: 'manual' | null): Promise<void> {
  const every = row.repeat_every as PlannedRepeat;
  if (every !== 'none') {
    const series: string = row.series_id ?? row.id;
    const next = nextOccurrence(row.due_on, every, row.repeat_day ?? dayOfIso(row.due_on));
    await db.runAsync(
      "DELETE FROM planned_items WHERE (series_id = ? OR id = ?) AND id != ? AND status = 'planned' AND due_on = ? AND NOT EXISTS (SELECT 1 FROM bill_payments WHERE planned_id = planned_items.id) AND updated_at = created_at",
      series,
      series,
      row.id,
      next,
    );
  }
  await db.runAsync(
    "UPDATE planned_items SET status = 'planned', posted_on = NULL, link_mode = ?, updated_at = ? WHERE id = ? AND status = 'posted'",
    linkMode,
    nowIso(),
    row.id,
  );
}

// Must run before the transactions are deleted: the cascade removes their bill_payments rows.
async function reopenPostedFor(db: SQLite.SQLiteDatabase, where: string, ...params: string[]): Promise<void> {
  const rows = await db.getAllAsync<Row>(
    `SELECT DISTINCT p.* FROM planned_items p JOIN bill_payments b ON b.planned_id = p.id
     WHERE p.status = 'posted' AND b.transaction_id IN (${where})`,
    ...params,
  );
  for (const row of rows) await reopenPlanned(db, row, null);
}

// The tag a linked transaction must carry (an extra matching rule), or null for none.
export async function setPlannedMatchTag(plannedId: string, tagId: string | null): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore('Changed bill match tag');
    const result = await db.runAsync(
      "UPDATE planned_items SET match_tag_id = ?, updated_at = ? WHERE id = ? AND status = 'planned'",
      tagId,
      nowIso(),
      plannedId,
    );
    if (result.changes !== 1) throw new Error('Only planned items can be changed.');
  });
}

// Links every unambiguous match and returns how many were made. Items already linked or unlinked by the user
// (link_mode set) are skipped. Ties are left for the user. No undo step is recorded: it is derived from the data,
// and Unlink reverses any link.
export async function runAutoLinks(): Promise<number> {
  const db = await getDb();
  // Repair bills left posted without a transaction (idempotent, no undo step).
  await db.withTransactionAsync(async () => {
    const orphans = await db.getAllAsync<Row>(
      "SELECT * FROM planned_items WHERE status = 'posted' AND NOT EXISTS (SELECT 1 FROM bill_payments WHERE planned_id = planned_items.id)",
    );
    for (const row of orphans) await reopenPlanned(db, row, null);
  });
  const plannedRows = await db.getAllAsync<Row>(
    `${PLANNED_SELECT} WHERE p.status = 'planned' AND p.link_mode IS NULL AND p.paid_by_friend_id IS NULL
      AND p.id NOT IN (SELECT planned_id FROM planned_splits)`,
  );
  if (plannedRows.length === 0) return 0;
  const items = plannedRows.map(toPlanned);
  const dues = items.map((p) => p.dueOn).sort();
  const from = addDaysIso(dues[0], -15);
  const to = addDaysIso(dues[dues.length - 1], 15);
  const txs = (
    await db.getAllAsync<Row>('SELECT * FROM transactions WHERE occurred_on >= ? AND occurred_on <= ?', from, to)
  ).map(toTransaction);
  if (txs.length === 0) return 0;
  const linkedRows = await db.getAllAsync<{ transaction_id: string }>('SELECT transaction_id FROM bill_payments');
  const linked = new Set(linkedRows.map((r) => r.transaction_id));
  const tagRows = await db.getAllAsync<{ transaction_id: string; tag_id: string }>(
    'SELECT transaction_id, tag_id FROM transaction_tags',
  );
  const tagsByTx = new Map<string, string[]>();
  for (const r of tagRows) {
    const list = tagsByTx.get(r.transaction_id);
    if (list) list.push(r.tag_id);
    else tagsByTx.set(r.transaction_id, [r.tag_id]);
  }
  const links = autoLinks(items, txs, tagsByTx, linked);
  if (links.length === 0) return 0;
  let made = 0;
  await db.withTransactionAsync(async () => {
    for (const l of links) {
      await db.execAsync('SAVEPOINT auto_link');
      try {
        await applyLink(db, l.plannedId, l.txId, 'auto');
        await db.execAsync('RELEASE SAVEPOINT auto_link');
        made += 1;
      } catch {
        await db.execAsync('ROLLBACK TO SAVEPOINT auto_link');
        await db.execAsync('RELEASE SAVEPOINT auto_link');
      }
    }
  });
  return made;
}

// Edits a payment. Its split keeps the same header row, and a friend who stays in the split keeps the same share row,
// so repayments stay attached. A friend with repayments cannot be removed and cannot end up owing less than they repaid.
export async function updateTransaction(id: string, input: NewTransaction): Promise<void> {
  if (input.fx) {
    if (input.type === 'transfer') throw new Error('A transfer cannot be in a foreign currency.');
    if (input.split) throw new Error('A foreign payment cannot be split.');
    if (!Number.isInteger(input.fx.origAmountMinor) || input.fx.origAmountMinor <= 0) throw new Error('Enter an amount above zero.');
    if (input.fx.origCurrency === input.currency) throw new Error('Pick a different currency.');
  }
  if (!input.fx && !input.split && (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0)) {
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

  await db.withTransactionAsync(async () => {
    // A foreign payment keeps its stored rate unless the foreign currency changes; only then the input's rate is used.
    const stored = await db.getFirstAsync<Row>('SELECT * FROM transactions WHERE id = ?', id);
    let amountMinor = input.amountMinor;
    let fxCols: (string | number | null)[] = [null, null, null, null, null];
    if (input.fx) {
      const sameForeign = stored && stored.orig_currency === input.fx.origCurrency && stored.currency === input.currency && stored.fx_rate > 0;
      const rate: number = sameForeign ? stored.fx_rate : input.fx.rate;
      if (!(rate > 0)) throw new Error('Enter an exchange rate.');
      amountMinor = convertMinor(input.fx.origAmountMinor, input.fx.origCurrency, input.currency, rate);
      fxCols = sameForeign
        ? [input.fx.origAmountMinor, input.fx.origCurrency, rate, stored.fx_rate_on ?? null, stored.fx_source ?? null]
        : [input.fx.origAmountMinor, input.fx.origCurrency, rate, input.fx.rateOn, input.fx.source];
    }
    const personal = input.split ? splitFromSpec(input.split, amountMinor) : null;
    const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM splits WHERE transaction_id = ?', id);
    const oldShares = existing
      ? await db.getAllAsync<{ id: string; friend_id: string }>('SELECT id, friend_id FROM split_shares WHERE split_id = ?', existing.id)
      : [];
    const repaidByShare = new Map<string, number>();
    if (existing) {
      const rows = await db.getAllAsync<{ share: string; total: number }>(
        'SELECT COALESCE(share_id, split_id) AS share, SUM(amount_minor) AS total FROM repayments WHERE split_id = ? GROUP BY share',
        existing.id,
      );
      for (const r of rows) repaidByShare.set(r.share, r.total);
    }
    const repaid = [...repaidByShare.values()].reduce((sum, n) => sum + n, 0);
    if (existing && !personal && repaid > 0) {
      throw new Error('This split already has repayments. Undo them before removing the split.');
    }
    if (existing && personal) {
      for (const old of oldShares) {
        const paid = repaidByShare.get(old.id) ?? 0;
        if (paid === 0) continue;
        const next = personal.shares.find((sh) => sh.friendId === old.friend_id);
        if (!next) throw new Error('Undo the repayments before taking a friend out of the split.');
        if (next.shareMinor < paid) throw new Error('A friend has already repaid more than this new share.');
      }
    }
    if (existing && personal && repaid > 0) {
      const old = await db.getFirstAsync<{ currency: string }>('SELECT currency FROM transactions WHERE id = ?', id);
      if (old && input.currency !== old.currency) throw new Error('Undo the repayments before changing the currency.');
      const first = await db.getFirstAsync<{ d: string | null }>('SELECT MIN(occurred_on) AS d FROM repayments WHERE split_id = ?', existing.id);
      if (first?.d && input.occurredOn > first.d) throw new Error('Undo the repayments before moving the date past a repayment.');
    }

    await assertAccountUsable(db, input.accountId, input.currency);
    await recordBefore('Edited payment');
    const pay = await db.getFirstAsync<Row>('SELECT * FROM bill_payments WHERE transaction_id = ?', id);
    if (pay) {
      const bill = await db.getFirstAsync<Row>('SELECT * FROM planned_items WHERE id = ?', pay.planned_id);
      const others = await db.getFirstAsync<{ paid: number | null }>(
        'SELECT SUM(applied_minor) AS paid FROM bill_payments WHERE planned_id = ? AND id != ?',
        pay.planned_id,
        pay.id,
      );
      const next = {
        type: input.type,
        amountMinor,
        currency: input.currency,
        origAmountMinor: input.fx ? input.fx.origAmountMinor : null,
        origCurrency: input.fx ? input.fx.origCurrency : null,
      };
      const problem = bill
        ? validatePayment(
            { type: bill.type, amountMinor: bill.amount_minor, currency: bill.currency, paidMinor: others?.paid ?? 0, status: 'planned' },
            next,
            pay.applied_minor,
          )
        : null;
      if (problem) throw new Error('Unlink it from the bill first.');
    }
    await db.runAsync(
      `UPDATE transactions SET type = ?, amount_minor = ?, currency = ?, account_id = ?, to_account_id = ?,
        category_id = ?, title = ?, note = ?, occurred_on = ?, occurred_time = ?, personal_minor = ?,
        paid_by_friend_id = ?, updated_at = ?,
        orig_amount_minor = ?, orig_currency = ?, fx_rate = ?, fx_rate_on = ?, fx_source = ? WHERE id = ?`,
      input.type,
      amountMinor,
      input.currency,
      input.accountId,
      input.type === 'transfer' ? input.toAccountId ?? null : null,
      input.categoryId ?? null,
      input.title?.trim() ?? '',
      input.note?.trim() ?? '',
      input.occurredOn,
      input.occurredTime ?? '00:00',
      personal ? personal.yourShareMinor : amountMinor,
      input.paidByFriendId ?? null,
      nowIso(),
      ...fxCols,
      id,
    );
    if (input.tagIds) await writeTransactionTags(db, id, input.tagIds);
    if (existing && personal && input.split) {
      const friendsTotal = personal.shares.reduce((sum, sh) => sum + sh.shareMinor, 0);
      if (personal.shares.some((sh) => !(sh.shareMinor > 0)) || personal.yourShareMinor + friendsTotal !== amountMinor) {
        throw new Error('The split does not add up to the total.');
      }
      await db.runAsync(
        'UPDATE splits SET friend_id = ?, mode = ?, your_share_minor = ?, friend_share_minor = ? WHERE id = ?',
        personal.shares[0].friendId,
        input.split.mode,
        personal.yourShareMinor,
        friendsTotal,
        existing.id,
      );
      const keep = new Set(personal.shares.map((sh) => sh.friendId));
      for (const old of oldShares) {
        if (!keep.has(old.friend_id)) await db.runAsync('DELETE FROM split_shares WHERE id = ?', old.id);
      }
      for (const sh of personal.shares) {
        const old = oldShares.find((o) => o.friend_id === sh.friendId);
        if (old) await db.runAsync('UPDATE split_shares SET share_minor = ? WHERE id = ?', sh.shareMinor, old.id);
        else {
          await db.runAsync(
            'INSERT INTO split_shares (id, split_id, friend_id, share_minor, created_at) VALUES (?, ?, ?, ?, ?)',
            newId('shr'),
            existing.id,
            sh.friendId,
            sh.shareMinor,
            nowIso(),
          );
        }
      }
    } else if (existing && !personal) {
      await db.runAsync('DELETE FROM splits WHERE id = ?', existing.id);
    } else if (!existing && personal && input.split) {
      await insertSplitRows(db, id, amountMinor, input.split.mode, personal, nowIso());
    }
  });
}

// ---------- CSV import ----------

// Existing payments in the shape the duplicate check needs.
export async function loadExistingForImport(): Promise<ExistingTx[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    `SELECT t.occurred_on, t.type, t.amount_minor, t.title, t.import_key, a.name AS account_name, b.name AS to_name
     FROM transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN accounts b ON b.id = t.to_account_id`,
  );
  return rows.map((r) => ({
    occurredOn: r.occurred_on,
    type: r.type,
    amountMinor: r.amount_minor,
    title: r.title,
    accountName: r.account_name,
    toAccountName: r.to_name ?? '',
    importKey: r.import_key ?? null,
  }));
}

// Adds all rows (no splits) and any tags the owner chose to create, as one undo step. Returns how many were added.
export async function importTransactions(rows: ReadyRow[], currency: CurrencyCode): Promise<number> {
  if (rows.length === 0) return 0;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await recordBefore(`Import ${rows.length} transactions`);
    const now = nowIso();
    const created = new Map<string, string>(); // lower-case tag name -> id
    for (const r of rows) {
      const tagIds = [...r.tagIds];
      for (const name of r.newTagNames) {
        const k = name.trim().toLowerCase();
        let id = created.get(k) ?? (await db.getFirstAsync<{ id: string }>('SELECT id FROM tags WHERE name = ?', name.trim()))?.id;
        if (!id) {
          id = newId('tag');
          await db.runAsync('INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)', id, name.trim(), now);
        }
        created.set(k, id);
        tagIds.push(id);
      }
      const id = newId('txn');
      await db.runAsync(
        `INSERT INTO transactions (id, type, amount_minor, currency, account_id, to_account_id, category_id,
          title, note, occurred_on, occurred_time, personal_minor, paid_by_friend_id, created_at, updated_at, import_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, NULL, ?, ?, ?)`,
        id, r.type, r.amountMinor, currency, r.accountId, r.toAccountId, r.categoryId,
        r.title, r.date, r.time, r.amountMinor, now, now, r.key,
      );
      await writeTransactionTags(db, id, tagIds);
    }
  });
  return rows.length;
}
