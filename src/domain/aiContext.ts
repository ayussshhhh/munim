import { categoryBreakdown, monthlyAggregates, type MonthAggregate } from './analysis';
import { MODES, type AiChatState } from './aiModes';
import { billProgress } from './billPayments';
import { budgetHistory, budgetProgress, daysBetween } from './budgets';
import { addDaysIso, monthEndIso, monthStartBefore, monthStartIso } from './dates';
import { holdingsTotal, type Holding } from './holdings';
import { accountBalances, friendBalances, friendTotals, netWorth, netWorthAt, periodTotals } from './ledger';
import { formatMoney } from './money';
import { filterPlanned, isOverdue } from './planned';
import type {
  Account,
  Budget,
  Category,
  Friend,
  FriendPayment,
  PlannedItem,
  Repayment,
  Settings,
  Split,
  Tag,
  Transaction,
  TransactionTag,
} from './types';

// Builds the compact text summary sent to the assistant. Pure: no UI or storage imports.
// 'totals' leaves out every free-text name the owner typed. 'names' adds titles, notes, friend names, tags and holding names.

export type AiDetail = 'totals' | 'names';

export interface AiSnapshot {
  accounts: Account[];
  categories: Category[];
  friends: Friend[];
  transactions: Transaction[];
  splits: Split[];
  repayments: Repayment[];
  friendPayments: FriendPayment[];
  budgets: Budget[];
  planned: PlannedItem[];
  holdings: Holding[];
  tags: Tag[];
  transactionTags: TransactionTag[];
}

export function buildAiContext(
  snap: AiSnapshot,
  settings: Pick<Settings, 'currency' | 'includeInvestments'>,
  detail: AiDetail,
  today: string,
): string {
  const cur = settings.currency;
  const money = (m: number) => formatMoney(m, cur);
  const names = detail === 'names';
  const lines: string[] = [];

  const balances = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments);
  const investTotal = holdingsTotal(snap.holdings);
  const worth = netWorth(balances, snap.accounts) + (settings.includeInvestments ? investTotal : 0);
  lines.push(`Today: ${today}. Currency: ${cur}.`);
  lines.push(`Net worth: ${money(worth)} (investments ${settings.includeInvestments ? 'included' : 'not included'}).`);

  lines.push('Accounts:');
  snap.accounts.forEach((a, i) => {
    lines.push(`- Account ${i + 1}${a.isPrimary ? ' (primary)' : ''}: ${money(balances.get(a.id) ?? a.openingMinor)}`);
  });

  const thisStart = monthStartIso(today);
  const lastStart = monthStartBefore(today, 1);
  const thisTot = periodTotals(snap.transactions, thisStart, monthEndIso(today));
  const lastTot = periodTotals(snap.transactions, lastStart, monthEndIso(lastStart));
  lines.push(`This month: income ${money(thisTot.incomeMinor)}, spend ${money(thisTot.spendingMinor)}.`);
  lines.push(`Last month: income ${money(lastTot.incomeMinor)}, spend ${money(lastTot.spendingMinor)}.`);

  const byCat = new Map<string, number>();
  for (const t of snap.transactions) {
    if (t.type !== 'expense' || t.occurredOn < thisStart || t.occurredOn > monthEndIso(today)) continue;
    const name = snap.categories.find((c) => c.id === t.categoryId)?.name ?? 'Uncategorised';
    byCat.set(name, (byCat.get(name) ?? 0) + t.personalMinor);
  }
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (top.length) {
    lines.push('Top spending categories this month:');
    for (const [name, v] of top) lines.push(`- ${name}: ${money(v)}`);
  }

  const budgetLines: string[] = [];
  snap.budgets
    .filter((b) => !b.archived)
    .forEach((b, i) => {
      const p = budgetProgress(b, snap.transactions, snap.categories, today);
      if (!p) return;
      budgetLines.push(
        `- ${names ? b.name : `Budget ${i + 1}`}: limit ${money(p.limitMinor)}, spent ${money(p.spentMinor)}, remaining ${money(p.remainingMinor)}`,
      );
    });
  if (budgetLines.length) lines.push('Budgets (current period):', ...budgetLines);

  const horizon = addDaysIso(today, 30);
  const due = snap.planned
    .filter((p) => p.status === 'planned' && !p.repeatPaused && p.dueOn <= horizon)
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : 1));
  if (due.length) {
    lines.push('Upcoming payments (next 30 days, overdue included):');
    for (const p of due) {
      const cat = snap.categories.find((c) => c.id === p.categoryId)?.name ?? 'Uncategorised';
      const label = names && p.title ? `${cat} "${p.title}"` : cat;
      lines.push(`- ${label}: ${formatMoney(p.amountMinor, p.currency)} on ${p.dueOn}${p.type === 'income' ? ' (incoming)' : ''}`);
    }
  }

  const fb = friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments);
  const ft = friendTotals(fb);
  lines.push(`Owed to you: ${money(ft.owedToYouMinor)}. You owe: ${money(ft.youOweMinor)}. People with a balance: ${ft.people}.`);
  if (names) {
    for (const f of snap.friends) {
      const v = fb.get(f.id) ?? 0;
      if (v !== 0) lines.push(`- ${f.name}: ${v > 0 ? 'owes you' : 'you owe'} ${money(Math.abs(v))}`);
    }
  }

  if (snap.holdings.length) {
    const byType = new Map<string, number>();
    for (const h of snap.holdings) byType.set(h.assetType, (byType.get(h.assetType) ?? 0) + h.valueMinor);
    lines.push(`Investments total ${money(investTotal)}:`);
    for (const [t, v] of byType) lines.push(`- ${t}: ${money(v)}`);
    if (names) lines.push(`Holdings: ${snap.holdings.map((h) => `${h.name} ${money(h.valueMinor)}`).join('; ')}`);
  }

  if (names) {
    const tagName = new Map(snap.tags.map((t) => [t.id, t.name]));
    const recent = [...snap.transactions]
      .sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : -1))
      .slice(0, 30);
    if (recent.length) {
      lines.push('Recent payments:');
      for (const t of recent) {
        const cat = snap.categories.find((c) => c.id === t.categoryId)?.name ?? 'Uncategorised';
        const tags = snap.transactionTags
          .filter((x) => x.transactionId === t.id)
          .map((x) => tagName.get(x.tagId))
          .filter(Boolean)
          .join(', ');
        const parts = [`${t.occurredOn} ${t.type} ${money(t.amountMinor)} ${cat}`];
        if (t.title) parts.push(`"${t.title}"`);
        if (t.note) parts.push(`note: ${t.note}`);
        if (tags) parts.push(`tags: ${tags}`);
        lines.push(`- ${parts.join(' ')}`);
      }
    }
  }

  return lines.join('\n');
}

export const CHAR_BUDGET = 16000;
export const ROW_CAP = 40;
const NOTE_RESERVE = 200;
const MONTHS_SHOWN = 24;

// Monthly aggregates depend only on the snapshot and the day, so repeat sends reuse them.
const aggCache = new WeakMap<AiSnapshot, { key: string; rows: MonthAggregate[] }>();

function aggregatesFor(snap: AiSnapshot, today: string): MonthAggregate[] {
  const hit = aggCache.get(snap);
  if (hit && hit.key === today) return hit.rows;
  const rows = monthlyAggregates(snap.transactions, snap.categories, today, MONTHS_SHOWN);
  aggCache.set(snap, { key: today, rows });
  return rows;
}

export function buildModeContext(
  snap: AiSnapshot,
  settings: Pick<Settings, 'currency' | 'includeInvestments'>,
  state: AiChatState,
  detail: AiDetail,
  today: string,
): { text: string; meta: { omittedRows: number; monthsOmitted: number } } {
  const cur = settings.currency;
  const money = (m: number) => formatMoney(m, cur);
  const names = detail === 'names';
  const { mode, window: w } = state;
  const meta = { omittedRows: 0, monthsOmitted: 0 };

  const header = `Today: ${today}. Currency: ${cur}. Topic: ${MODES[mode].label}. Period: ${w.label} (${w.from} to ${w.to}).`;
  if (mode === 'guide') return { text: header, meta };

  // Block 2: window totals, comparison and mode sections. Never trimmed.
  const b2: string[] = [];
  const len = daysBetween(w.from, w.to) + 1;
  const prevTo = addDaysIso(w.from, -1);
  const prevFrom = addDaysIso(w.from, -len);
  const cur_ = periodTotals(snap.transactions, w.from, w.to);
  const prev = periodTotals(snap.transactions, prevFrom, prevTo);
  b2.push(
    `Period: in ${money(cur_.incomeMinor)}, out ${money(cur_.spendingMinor)}, net ${money(cur_.incomeMinor - cur_.spendingMinor)}.`,
    `Previous period (${prevFrom} to ${prevTo}): in ${money(prev.incomeMinor)}, out ${money(prev.spendingMinor)}, net ${money(prev.incomeMinor - prev.spendingMinor)}.`,
  );
  const cats = categoryBreakdown(snap.transactions, snap.categories, w.from, w.to);
  if (cats.length) b2.push('Categories (period): ' + cats.map((c) => `${c.name} ${money(c.minor)}`).join('; '));

  if (mode === 'everything') {
    // Compact summaries only, each capped so this block stays small; monthly and row detail below fill what is left.
    const horizon = addDaysIso(today, 30);
    const due = filterPlanned(snap.planned, 'all')
      .filter((p) => p.status === 'planned' && !p.repeatPaused && (isOverdue(p, today) || p.dueOn <= horizon))
      .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0));
    const overdue = due.filter((p) => isOverdue(p, today));
    const overdueTotal = overdue.reduce((s, p) => s + billProgress(p).remainingMinor, 0);
    b2.push(
      due.length
        ? `Bills: ${overdue.length} overdue (${money(overdueTotal)}), ${due.length - overdue.length} more due in the next 30 days.`
        : 'No overdue or upcoming bills.',
    );
    due.slice(0, 12).forEach((p, i) => {
      const label = names && p.title ? `"${p.title}"` : `Bill ${i + 1}`;
      b2.push(
        `- ${label}: ${formatMoney(billProgress(p).remainingMinor, p.currency)} due ${p.dueOn}${isOverdue(p, today) ? ' (overdue)' : ''}${p.type === 'income' ? ' (incoming)' : ''}`,
      );
    });
    if (due.length > 12) b2.push(`+${due.length - 12} more bills left out.`);

    const activeBudgets = snap.budgets.filter((b) => !b.archived);
    let shownBudgets = 0;
    activeBudgets.forEach((b, i) => {
      const p = budgetProgress(b, snap.transactions, snap.categories, today);
      if (!p || shownBudgets >= 10) return;
      shownBudgets += 1;
      if (shownBudgets === 1) b2.push('Budgets (current period):');
      b2.push(`- ${names ? b.name : `Budget ${i + 1}`}: limit ${money(p.limitMinor)}, spent ${money(p.spentMinor)}, remaining ${money(p.remainingMinor)}`);
    });

    const balances = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments);
    b2.push(`Net worth: ${money(netWorth(balances, snap.accounts))} (accounts only).`);
    snap.accounts.slice(0, 10).forEach((a, i) => {
      b2.push(`- ${names ? a.name : `Account ${i + 1}`}${a.isPrimary ? ' (primary)' : ''}: ${money(balances.get(a.id) ?? a.openingMinor)}`);
    });

    const fb = friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments);
    const ft = friendTotals(fb);
    b2.push(`Friends: owed to you ${money(ft.owedToYouMinor)}, you owe ${money(ft.youOweMinor)}, people with a balance ${ft.people}.`);

    if (snap.holdings.length) {
      const byType = new Map<string, number>();
      for (const h of snap.holdings) byType.set(h.assetType, (byType.get(h.assetType) ?? 0) + h.valueMinor);
      b2.push(
        `Investments total ${money(holdingsTotal(snap.holdings))} (${settings.includeInvestments ? 'included' : 'not included'} in net worth): ` +
          [...byType.entries()].map(([t, v]) => `${t} ${money(v)}`).join('; '),
      );
    }
  } else if (mode === 'bills') {
    const horizon = addDaysIso(today, 30);
    const due = filterPlanned(snap.planned, 'all')
      .filter((p) => p.status === 'planned' && !p.repeatPaused && (isOverdue(p, today) || p.dueOn <= horizon))
      .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0));
    b2.push(due.length ? 'Bills (overdue and next 30 days):' : 'No overdue or upcoming bills.');
    due.forEach((p, i) => {
      const left = billProgress(p).remainingMinor;
      const label = names && p.title ? `"${p.title}"` : `Bill ${i + 1}`;
      b2.push(
        `- ${label}: ${formatMoney(left, p.currency)} due ${p.dueOn}${isOverdue(p, today) ? ' (overdue)' : ''}${p.type === 'income' ? ' (incoming)' : ''}`,
      );
    });
  } else if (mode === 'budgets') {
    snap.budgets
      .filter((b) => !b.archived)
      .forEach((b, i) => {
        const label = names ? b.name : `Budget ${i + 1}`;
        const p = budgetProgress(b, snap.transactions, snap.categories, today);
        if (p) b2.push(`- ${label}: limit ${money(p.limitMinor)}, spent ${money(p.spentMinor)}, remaining ${money(p.remainingMinor)} (${p.start} to ${p.end})`);
        const hist = budgetHistory(b, snap.transactions, snap.categories, today, 3);
        if (hist.length > 1) b2.push(`  Last periods: ` + hist.slice(1).map((h) => `${h.start} spent ${money(h.spentMinor)} of ${money(h.limitMinor)}`).join('; '));
      });
  } else if (mode === 'networth') {
    const balances = accountBalances(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments);
    const worth = netWorth(balances, snap.accounts);
    b2.push(`Net worth: ${money(worth)} (accounts only).`);
    snap.accounts.forEach((a, i) => {
      b2.push(`- ${names ? a.name : `Account ${i + 1}`}${a.isPrimary ? ' (primary)' : ''}: ${money(balances.get(a.id) ?? a.openingMinor)}`);
    });
    const pts: string[] = [];
    for (let i = 11; i >= 0; i--) {
      const end = i === 0 ? today : monthEndIso(monthStartBefore(today, i));
      pts.push(`${end.slice(0, 7)} ${money(netWorthAt(snap.accounts, snap.transactions, snap.repayments, snap.friendPayments, `${end}T23:59`))}`);
    }
    b2.push('Net worth at month end: ' + pts.join('; '));
  } else if (mode === 'friends') {
    const fb = friendBalances(snap.friends, snap.splits, snap.repayments, snap.transactions, snap.friendPayments);
    const ft = friendTotals(fb);
    b2.push(`Owed to you: ${money(ft.owedToYouMinor)}. You owe: ${money(ft.youOweMinor)}. People with a balance: ${ft.people}.`);
    let n = 0;
    for (const f of snap.friends) {
      const v = fb.get(f.id) ?? 0;
      if (v === 0) continue;
      n += 1;
      b2.push(`- ${names ? f.name : `Friend ${n}`}: ${v > 0 ? 'owes you' : 'you owe'} ${money(Math.abs(v))}`);
    }
  } else if (mode === 'investments') {
    if (!snap.holdings.length) b2.push('No investments recorded.');
    else {
      const byType = new Map<string, number>();
      for (const h of snap.holdings) byType.set(h.assetType, (byType.get(h.assetType) ?? 0) + h.valueMinor);
      b2.push(`Investments total ${money(holdingsTotal(snap.holdings))} (${settings.includeInvestments ? 'included' : 'not included'} in net worth):`);
      for (const [t, v] of byType) b2.push(`- ${t}: ${money(v)}`);
      if (names) b2.push('Holdings: ' + snap.holdings.map((h) => `${h.name} ${money(h.valueMinor)}`).join('; '));
    }
  }

  const parts: string[] = [header, b2.join('\n')];
  let used = header.length + parts[1].length + 2;
  const limit = CHAR_BUDGET - NOTE_RESERVE;

  // Block 3: monthly aggregates, newest first; oldest are trimmed when over budget.
  const aggs = aggregatesFor(snap, today);
  const monthLines: string[] = [];
  for (const m of aggs) {
    if (m.count === 0) continue;
    const cat = m.byCategory.map((c) => `${c.name} ${money(c.minor)}`).join(';');
    const line = `${m.month}|in ${money(m.inMinor)}|out ${money(m.outMinor)}|n ${m.count}|${cat}`;
    if (used + line.length + 1 > limit) {
      meta.monthsOmitted += 1;
      continue;
    }
    monthLines.push(line);
    used += line.length + 1;
  }
  const windowStartOldest = monthStartBefore(today, MONTHS_SHOWN - 1);
  const older = snap.transactions.filter((t) => t.type === 'expense' && t.occurredOn < windowStartOldest);
  if (monthLines.length) {
    parts.push('Monthly (newest first):\n' + monthLines.join('\n'));
  }
  if (older.length) {
    const oldMonths = new Set(older.map((t) => t.occurredOn.slice(0, 7))).size;
    const line = `Older: ${oldMonths} months, total out ${money(older.reduce((s, t) => s + t.personalMinor, 0))}`;
    if (used + line.length + 1 <= limit) {
      parts.push(line);
      used += line.length + 1;
    }
  }

  // Block 4: biggest expenses in the window; smallest are trimmed first.
  const rows = snap.transactions
    .filter((t) => t.type === 'expense' && t.occurredOn >= w.from && t.occurredOn <= w.to)
    .sort((a, b) => b.personalMinor - a.personalMinor);
  const rowLines: string[] = [];
  let leftTotal = 0;
  rows.forEach((t, i) => {
    const cat = catNameOf(snap.categories, t.categoryId);
    const line = `${t.occurredOn} ${money(t.personalMinor)} ${cat}${names && t.title ? ` "${t.title}"` : ''}`;
    if (i < ROW_CAP && used + line.length + 1 <= limit) {
      rowLines.push(line);
      used += line.length + 1;
    } else {
      meta.omittedRows += 1;
      leftTotal += t.personalMinor;
    }
  });
  if (rowLines.length) parts.push('Largest payments in the period:\n' + rowLines.join('\n'));
  if (meta.omittedRows > 0) parts.push(`+${meta.omittedRows} more rows (total ${money(leftTotal)}) left out.`);

  return { text: parts.join('\n'), meta };
}

function catNameOf(categories: Category[], id: string | null): string {
  return categories.find((c) => c.id === id)?.name ?? 'Uncategorised';
}
