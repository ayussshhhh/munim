import { addDaysIso, monthEndIso, monthStartBefore } from './dates';
import type { Category, Transaction } from './types';

export interface DayTotal {
  date: string; // YYYY-MM-DD
  minor: number;
}

// Your own spending for each day from `from` to `to`, both included. Days with nothing are 0.
// Only expenses count, and only your share (personalMinor), the same rule as the rest of the analysis.
export function dailyTotals(txs: Transaction[], from: string, to: string): DayTotal[] {
  const byDay = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== 'expense') continue;
    if (t.occurredOn < from || t.occurredOn > to) continue;
    byDay.set(t.occurredOn, (byDay.get(t.occurredOn) ?? 0) + t.personalMinor);
  }
  const out: DayTotal[] = [];
  for (let d = from; d <= to; d = addDaysIso(d, 1)) out.push({ date: d, minor: byDay.get(d) ?? 0 });
  return out;
}

// Your spending in one category for each month. `monthStarts` are YYYY-MM-01 dates, in the order wanted back.
// A null categoryId means uncategorised.
export function categoryMonthlyTrend(txs: Transaction[], categoryId: string | null, monthStarts: string[]): number[] {
  return monthStarts.map((from) => {
    const to = monthEndIso(from);
    let sum = 0;
    for (const t of txs) {
      if (t.type !== 'expense') continue;
      if ((t.categoryId ?? null) !== categoryId) continue;
      if (t.occurredOn < from || t.occurredOn > to) continue;
      sum += t.personalMinor;
    }
    return sum;
  });
}

export interface MonthAggregate {
  month: string; // YYYY-MM
  inMinor: number;
  outMinor: number;
  count: number;
  byCategory: { name: string; minor: number }[];
}

function catName(categories: Category[], id: string | null): string {
  return categories.find((c) => c.id === id)?.name ?? 'Uncategorised';
}

// Your spending (personal share) by category for a window, biggest first.
export function categoryBreakdown(
  txs: Transaction[],
  categories: Category[],
  from: string,
  to: string,
): { name: string; minor: number }[] {
  const byCat = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== 'expense' || t.occurredOn < from || t.occurredOn > to) continue;
    const name = catName(categories, t.categoryId);
    byCat.set(name, (byCat.get(name) ?? 0) + t.personalMinor);
  }
  return [...byCat.entries()].map(([name, minor]) => ({ name, minor })).sort((a, b) => b.minor - a.minor);
}

// One entry per month for the last `months` months, newest first. Same rules as periodTotals.
export function monthlyAggregates(
  txs: Transaction[],
  categories: Category[],
  today: string,
  months: number,
): MonthAggregate[] {
  const out: MonthAggregate[] = [];
  const index = new Map<string, MonthAggregate & { cats: Map<string, number> }>();
  for (let i = 0; i < months; i++) {
    const start = monthStartBefore(today, i);
    const entry = { month: start.slice(0, 7), inMinor: 0, outMinor: 0, count: 0, byCategory: [], cats: new Map<string, number>() };
    index.set(entry.month, entry);
    out.push(entry);
  }
  for (const t of txs) {
    const e = index.get(t.occurredOn.slice(0, 7));
    if (!e) continue;
    if (t.type === 'expense') {
      e.outMinor += t.personalMinor;
      e.count += 1;
      const name = catName(categories, t.categoryId);
      e.cats.set(name, (e.cats.get(name) ?? 0) + t.personalMinor);
    } else if (t.type === 'income') {
      e.inMinor += t.amountMinor;
      e.count += 1;
    }
  }
  return out.map(({ cats, ...rest }) => {
    const sorted = [...cats.entries()].map(([name, minor]) => ({ name, minor })).sort((a, b) => b.minor - a.minor);
    const top = sorted.slice(0, 6);
    const other = sorted.slice(6).reduce((s, c) => s + c.minor, 0);
    if (other > 0) top.push({ name: 'Other', minor: other });
    return { ...rest, byCategory: top };
  });
}
