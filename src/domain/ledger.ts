import type { Account, Friend, FriendPayment, Repayment, Split, Transaction } from './types';

// Pure ledger calculations (PRD §5). Everything here works on minor-unit integers.
// v1 keeps every account in one currency, so no exchange conversion happens here.

// Planned items are excluded until they are posted. A posted item enters the ledger once, as a transaction
// dated on the posting day (PRD §5.1 and §5.5).
// The effect of a friend payment on its account: money out for paid_back and lent, money in for borrowed.
// The friend's balance moves by the opposite amount, so the two always cancel.
export function friendPaymentEffect(p: FriendPayment): number {
  return p.direction === 'borrowed' ? p.amountMinor : -p.amountMinor;
}

// Balance of every account after all movements. Income raises, expenses lower, transfers move money,
// and repayments raise the wallet they were paid into. A split expense still moves the full amount
// out of the wallet (you paid it), so only the friend's part is a receivable.
export function accountBalances(
  accounts: Account[],
  transactions: Transaction[],
  repayments: Repayment[],
  friendPayments: FriendPayment[] = [],
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const a of accounts) balances.set(a.id, a.openingMinor);

  const add = (id: string, delta: number) => {
    balances.set(id, (balances.get(id) ?? 0) + delta);
  };

  for (const t of transactions) {
    if (t.type === 'income') add(t.accountId, t.amountMinor);
    else if (t.type === 'expense') {
      // A friend-paid expense never left your wallet.
      if (!t.paidByFriendId) add(t.accountId, -t.amountMinor);
    }
    else if (t.type === 'transfer') {
      add(t.accountId, -t.amountMinor);
      if (t.toAccountId) add(t.toAccountId, t.amountMinor);
    }
  }
  for (const r of repayments) add(r.accountId, r.amountMinor);
  for (const p of friendPayments) add(p.accountId, friendPaymentEffect(p));
  return balances;
}

// Net worth = sum of account balances (PRD §5.5), in the single v1 currency.
// Pass the accounts to leave out those marked excludeFromTotal. Archived accounts still count.
export function netWorth(balances: Map<string, number>, accounts?: Account[]): number {
  const skip = new Set((accounts ?? []).filter((a) => a.excludeFromTotal).map((a) => a.id));
  let total = 0;
  for (const [id, v] of balances) if (!skip.has(id)) total += v;
  return total;
}

// Ids of the accounts that count toward net worth.
function countedIds(accounts: Account[]): Set<string> {
  return new Set(accounts.filter((a) => !a.excludeFromTotal).map((a) => a.id));
}

// The effect of one transaction on net worth: income and your own expenses move it, and a transfer moves it
// only when it crosses between a counted and an excluded account.
function netWorthEffect(t: Transaction, counted: Set<string>): number {
  if (t.type === 'income') return counted.has(t.accountId) ? t.amountMinor : 0;
  if (t.type === 'expense') return !t.paidByFriendId && counted.has(t.accountId) ? -t.amountMinor : 0;
  const from = counted.has(t.accountId);
  const to = !!t.toAccountId && counted.has(t.toAccountId);
  return from === to ? 0 : to ? t.amountMinor : -t.amountMinor;
}

// Your spending and income for a date range (inclusive, YYYY-MM-DD strings compare correctly).
// Spending counts only your personal share of split expenses. Transfers, repayments and
// receivables never count (PRD §5.2 and §5.3).
export function periodTotals(
  transactions: Transaction[],
  from: string,
  to: string,
): { spendingMinor: number; incomeMinor: number } {
  let spendingMinor = 0;
  let incomeMinor = 0;
  for (const t of transactions) {
    if (t.occurredOn < from || t.occurredOn > to) continue;
    if (t.type === 'expense') spendingMinor += t.personalMinor;
    else if (t.type === 'income') incomeMinor += t.amountMinor;
  }
  return { spendingMinor, incomeMinor };
}

// What each friend owes you. Positive means they owe you; negative means you owe them.
export function friendBalances(
  friends: Friend[],
  splits: Split[],
  repayments: Repayment[],
  transactions: Transaction[] = [],
  friendPayments: FriendPayment[] = [],
): Map<string, number> {
  const result = new Map<string, number>();
  for (const f of friends) result.set(f.id, 0);
  // Friends who paid for you: you owe them the full amount.
  for (const t of transactions) {
    if (t.type === 'expense' && t.paidByFriendId) {
      result.set(t.paidByFriendId, (result.get(t.paidByFriendId) ?? 0) - t.amountMinor);
    }
  }
  // Money you paid back to them reduces what you owe.
  for (const p of friendPayments) {
    result.set(p.friendId, (result.get(p.friendId) ?? 0) - friendPaymentEffect(p));
  }

  const splitById = new Map(splits.map((s) => [s.id, s]));
  for (const s of splits) {
    result.set(s.friendId, (result.get(s.friendId) ?? 0) + s.friendShareMinor);
  }
  for (const r of repayments) {
    const s = splitById.get(r.splitId);
    if (!s) continue;
    result.set(s.friendId, (result.get(s.friendId) ?? 0) - r.amountMinor);
  }
  return result;
}

// Totals from friendBalances: nets per friend first, then sums each side.
export function friendTotals(balances: Map<string, number>): {
  owedToYouMinor: number;
  youOweMinor: number;
  netMinor: number;
  people: number;
} {
  let owedToYouMinor = 0;
  let youOweMinor = 0;
  let people = 0;
  for (const v of balances.values()) {
    if (v > 0) owedToYouMinor += v;
    else if (v < 0) youOweMinor -= v;
    if (v !== 0) people += 1;
  }
  return { owedToYouMinor, youOweMinor, netMinor: owedToYouMinor - youOweMinor, people };
}

// Amount still owed to you on one split: its receivable minus repayments made.
export function outstandingForSplit(split: Split, repayments: Repayment[]): number {
  let paid = 0;
  for (const r of repayments) if (r.splitId === split.id) paid += r.amountMinor;
  return split.friendShareMinor - paid;
}

// Net worth for each day in the window, oldest first. Used by the net worth chart.
// `fromDate` is the first day shown; movements before it are folded into the starting value.
export function netWorthSeries(
  accounts: Account[],
  transactions: Transaction[],
  repayments: Repayment[],
  fromDate: string,
  days: number,
  todayIso: string,
  friendPayments: FriendPayment[] = [],
): { date: string; value: number }[] {
  const deltaByDate = new Map<string, number>();
  const addDelta = (date: string, delta: number) => {
    deltaByDate.set(date, (deltaByDate.get(date) ?? 0) + delta);
  };

  // Only income, expenses and repayments change net worth. Transfers move money between your own accounts.
  const counted = countedIds(accounts);
  for (const t of transactions) addDelta(t.occurredOn, netWorthEffect(t, counted));
  for (const r of repayments) if (counted.has(r.accountId)) addDelta(r.occurredOn, r.amountMinor);
  for (const p of friendPayments) if (counted.has(p.accountId)) addDelta(p.occurredOn, friendPaymentEffect(p));

  const openingTotal = accounts.reduce((sum, a) => sum + (a.excludeFromTotal ? 0 : a.openingMinor), 0);
  let running = openingTotal;
  for (const [date, delta] of deltaByDate) {
    if (date < fromDate) running += delta;
  }

  const series: { date: string; value: number }[] = [];
  const start = new Date(`${fromDate}T00:00:00`);
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = toIsoDate(d);
    if (iso > todayIso) break;
    running += deltaByDate.get(iso) ?? 0;
    series.push({ date: iso, value: running });
  }
  return series;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Net worth at a moment, for the intraday (24 hour) chart. `atKey` is local time as YYYY-MM-DDTHH:MM.
// Payments have a day but no time, so they count from the start of their day.
export function netWorthAt(
  accounts: Account[],
  transactions: Transaction[],
  repayments: Repayment[],
  friendPayments: FriendPayment[],
  atKey: string,
): number {
  const counted = countedIds(accounts);
  let total = accounts.reduce((sum, a) => sum + (a.excludeFromTotal ? 0 : a.openingMinor), 0);
  for (const t of transactions) {
    if (`${t.occurredOn}T${t.occurredTime}` > atKey) continue;
    total += netWorthEffect(t, counted);
  }
  for (const r of repayments) if (counted.has(r.accountId) && `${r.occurredOn}T00:00` <= atKey) total += r.amountMinor;
  for (const p of friendPayments) if (counted.has(p.accountId) && `${p.occurredOn}T00:00` <= atKey) total += friendPaymentEffect(p);
  return total;
}
