import type { Account, Friend, FriendPayment, Repayment, Split, Transaction } from './types';

// Pure ledger calculations (PRD §5). Everything here works on minor-unit integers.
// v1 keeps every account in one currency, so no exchange conversion happens here.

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
  for (const p of friendPayments) add(p.accountId, -p.amountMinor);
  return balances;
}

// Net worth = sum of account balances (PRD §5.5), in the single v1 currency.
export function netWorth(balances: Map<string, number>): number {
  let total = 0;
  for (const v of balances.values()) total += v;
  return total;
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
    result.set(p.friendId, (result.get(p.friendId) ?? 0) + p.amountMinor);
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
  for (const t of transactions) {
    if (t.type === 'income') addDelta(t.occurredOn, t.amountMinor);
    else if (t.type === 'expense' && !t.paidByFriendId) addDelta(t.occurredOn, -t.amountMinor);
  }
  for (const r of repayments) addDelta(r.occurredOn, r.amountMinor);
  for (const p of friendPayments) addDelta(p.occurredOn, -p.amountMinor);

  const openingTotal = accounts.reduce((sum, a) => sum + a.openingMinor, 0);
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
  let total = accounts.reduce((sum, a) => sum + a.openingMinor, 0);
  for (const t of transactions) {
    if (`${t.occurredOn}T${t.occurredTime}` > atKey) continue;
    if (t.type === 'income') total += t.amountMinor;
    else if (t.type === 'expense' && !t.paidByFriendId) total -= t.amountMinor;
  }
  for (const r of repayments) if (`${r.occurredOn}T00:00` <= atKey) total += r.amountMinor;
  for (const p of friendPayments) if (`${p.occurredOn}T00:00` <= atKey) total -= p.amountMinor;
  return total;
}
