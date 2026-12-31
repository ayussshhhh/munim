import type { CurrencyCode, TransactionType } from './types';
import { toMinor } from './money';

// Pure CSV import: parse, check each row, find duplicates, and resolve names to ids. No I/O.

// Quoted fields may hold commas, quotes ("") and newlines. A leading BOM and CRLF line ends are handled.
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// YYYY-MM-DD, or day-first DD/MM/YYYY and DD-MM-YYYY. Returns null when it is not a real date.
export function parseDate(text: string): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  let hit = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else {
    hit = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
    if (!hit) return null;
    [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// "1,234.50", "(500)", "-500", "₹ 500". Returns the signed number, or null.
export function parseMoney(text: string): number | null {
  let t = text.trim();
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1);
  }
  t = t.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (t.startsWith('-')) {
    neg = !neg;
    t = t.slice(1);
  }
  if (!/^\d*(\.\d+)?$/.test(t) || t === '') return null;
  const v = Number(t);
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}

function parseTime(text: string): string {
  const hit = /^(\d{1,2}):(\d{2})/.exec(text.trim());
  if (!hit || Number(hit[1]) > 23 || Number(hit[2]) > 59) return '00:00';
  return `${hit[1].padStart(2, '0')}:${hit[2]}`;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export interface ParsedRow {
  line: number; // 1-based line in the file, header is line 1
  date: string;
  time: string;
  type: TransactionType;
  title: string;
  category: string;
  account: string;
  toAccount: string;
  amountMinor: number;
  tags: string[];
}

export interface RowError {
  line: number;
  message: string;
}

const ALIASES: Record<string, string> = {
  date: 'date', time: 'time', type: 'type', title: 'title', description: 'title', narration: 'title', payee: 'title',
  category: 'category', account: 'account', wallet: 'account', to_account: 'to_account', amount: 'amount',
  currency: 'currency', tags: 'tags', tag: 'tags',
};

// Reads a table of cells. Rows with a zero amount or a different currency are rejected with a reason.
export function parseTransactionsCsv(
  cells: string[][],
  currency: CurrencyCode,
): { rows: ParsedRow[]; errors: RowError[]; fatal: string | null } {
  if (cells.length === 0) return { rows: [], errors: [], fatal: 'The file is empty.' };
  const index = new Map<string, number>();
  cells[0].forEach((h, i) => {
    const key = ALIASES[h.trim().toLowerCase().replace(/[\s-]+/g, '_')];
    if (key && !index.has(key)) index.set(key, i);
  });
  for (const need of ['date', 'amount', 'account']) {
    if (!index.has(need)) return { rows: [], errors: [], fatal: `Missing a "${need}" column.` };
  }
  const get = (r: string[], k: string) => (index.has(k) ? (r[index.get(k)!] ?? '').trim() : '');
  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];
  for (let i = 1; i < cells.length; i++) {
    const r = cells[i];
    const line = i + 1;
    const date = parseDate(get(r, 'date'));
    if (!date) {
      errors.push({ line, message: 'Unreadable date.' });
      continue;
    }
    const money = parseMoney(get(r, 'amount'));
    if (money === null) {
      errors.push({ line, message: 'Unreadable amount.' });
      continue;
    }
    if (money === 0) {
      errors.push({ line, message: 'Amount is zero.' });
      continue;
    }
    const cur = get(r, 'currency').toUpperCase();
    if (cur && cur !== currency) {
      errors.push({ line, message: `Currency ${cur} does not match ${currency}.` });
      continue;
    }
    const rawType = norm(get(r, 'type'));
    let type: TransactionType;
    if (rawType === 'expense' || rawType === 'debit') type = 'expense';
    else if (rawType === 'income' || rawType === 'credit') type = 'income';
    else if (rawType === 'transfer') type = 'transfer';
    else if (rawType === '') type = money < 0 ? 'expense' : 'income';
    else {
      errors.push({ line, message: `Unknown type "${rawType}".` });
      continue;
    }
    const account = get(r, 'account');
    const toAccount = get(r, 'to_account');
    if (!account) {
      errors.push({ line, message: 'No account.' });
      continue;
    }
    if (type === 'transfer' && (!toAccount || norm(toAccount) === norm(account))) {
      errors.push({ line, message: 'A transfer needs a different destination account.' });
      continue;
    }
    rows.push({
      line,
      date,
      time: parseTime(get(r, 'time')),
      type,
      title: get(r, 'title'),
      category: type === 'transfer' ? '' : get(r, 'category'),
      account,
      toAccount: type === 'transfer' ? toAccount : '',
      amountMinor: toMinor(Math.abs(money), currency),
      tags: get(r, 'tags').split(/[;|]/).map((t) => t.trim()).filter(Boolean),
    });
  }
  return { rows, errors, fatal: null };
}

// What identifies a payment for duplicate checks. Time and tags are left out so a re-export still matches.
export function importKey(f: { date: string; type: string; amountMinor: number; title: string; account: string; toAccount?: string }): string {
  return [f.date, f.type, f.amountMinor, norm(f.title), norm(f.account), norm(f.toAccount ?? '')].join('|');
}

export interface ExistingTx {
  occurredOn: string;
  type: string;
  amountMinor: number;
  title: string;
  accountName: string;
  toAccountName: string;
  importKey: string | null;
}

// How many times each key already exists. A stored import key that no longer matches the row (edited after import)
// counts as well, so editing an imported payment does not let the same line be imported again.
export function existingKeyCounts(existing: ExistingTx[]): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const t of existing) {
    const own = importKey({ date: t.occurredOn, type: t.type, amountMinor: t.amountMinor, title: t.title, account: t.accountName, toAccount: t.toAccountName });
    add(own);
    if (t.importKey && t.importKey !== own) add(t.importKey);
  }
  return counts;
}

// A file row is a duplicate only as many times as it already exists: 2 existing copies skip the first 2 file copies.
export function splitDuplicates(rows: ParsedRow[], existing: Map<string, number>): { fresh: ParsedRow[]; duplicates: ParsedRow[] } {
  const left = new Map(existing);
  const fresh: ParsedRow[] = [];
  const duplicates: ParsedRow[] = [];
  for (const r of rows) {
    const k = importKey(r);
    const n = left.get(k) ?? 0;
    if (n > 0) {
      left.set(k, n - 1);
      duplicates.push(r);
    } else fresh.push(r);
  }
  return { fresh, duplicates };
}

export interface NamedItem {
  id: string;
  name: string;
}

// Distinct names (first spelling kept) that match nothing in `known`, case-insensitively.
export function unknownNames(names: string[], known: NamedItem[]): string[] {
  const have = new Set(known.map((k) => norm(k.name)));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const k = norm(n);
    if (!k || have.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

// A choice for one unknown name. 'none' leaves it empty (categories), 'drop' skips it (tags), 'skip' skips the row (accounts).
export type Mapping = Record<string, { id: string } | { create: true } | 'none' | 'drop' | 'skip'>;

export interface ReadyRow {
  line: number;
  date: string;
  time: string;
  type: TransactionType;
  title: string;
  amountMinor: number;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  tagIds: string[];
  newTagNames: string[]; // tags to create (only when the owner chose to)
  key: string;
}

// Turns parsed rows into rows with ids. Rows whose account is mapped to 'skip' (or unmapped) are returned in `skipped`.
export function resolveRows(
  rows: ParsedRow[],
  known: { accounts: NamedItem[]; categories: NamedItem[]; tags: NamedItem[] },
  maps: { accounts: Mapping; categories: Mapping; tags: Mapping },
): { ready: ReadyRow[]; skipped: ParsedRow[] } {
  const lookup = (items: NamedItem[], name: string) => items.find((i) => norm(i.name) === norm(name))?.id ?? null;
  const mapped = (m: Mapping, name: string) => {
    const hit = Object.entries(m).find(([k]) => norm(k) === norm(name));
    return hit ? hit[1] : undefined;
  };
  const account = (name: string): string | null => {
    const direct = lookup(known.accounts, name);
    if (direct) return direct;
    const m = mapped(maps.accounts, name);
    return m && typeof m === 'object' && 'id' in m ? m.id : null;
  };
  const ready: ReadyRow[] = [];
  const skipped: ParsedRow[] = [];
  for (const r of rows) {
    const accountId = account(r.account);
    const toAccountId = r.type === 'transfer' ? account(r.toAccount) : null;
    if (!accountId || (r.type === 'transfer' && (!toAccountId || toAccountId === accountId))) {
      skipped.push(r);
      continue;
    }
    let categoryId: string | null = null;
    if (r.category) {
      categoryId = lookup(known.categories, r.category);
      if (!categoryId) {
        const m = mapped(maps.categories, r.category);
        categoryId = m && typeof m === 'object' && 'id' in m ? m.id : null;
      }
    }
    const tagIds: string[] = [];
    const newTagNames: string[] = [];
    for (const t of r.tags) {
      const id = lookup(known.tags, t);
      if (id) {
        tagIds.push(id);
        continue;
      }
      const m = mapped(maps.tags, t);
      if (m && typeof m === 'object' && 'id' in m) tagIds.push(m.id);
      else if (m && typeof m === 'object' && 'create' in m) newTagNames.push(t);
    }
    ready.push({
      line: r.line,
      date: r.date,
      time: r.time,
      type: r.type,
      title: r.title,
      amountMinor: r.amountMinor,
      accountId,
      toAccountId,
      categoryId,
      tagIds,
      newTagNames,
      key: importKey(r),
    });
  }
  return { ready, skipped };
}
