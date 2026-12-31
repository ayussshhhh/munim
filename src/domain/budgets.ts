import type { Budget, Category, Transaction } from './types';

// Pure budget maths (no UI, no storage). Dates are YYYY-MM-DD strings. Dates are turned into whole
// day numbers with Date.UTC, so the device time zone and DST never shift a day.

const MS_PER_DAY = 86400000;

function parseIso(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m, d];
}

function dayNumber(iso: string): number {
  const [y, m, d] = parseIso(iso);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

function isoFromDayNumber(n: number): string {
  const d = new Date(n * MS_PER_DAY);
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, days: number): string {
  return isoFromDayNumber(dayNumber(iso) + days);
}

// Whole days from `a` to `b` (b minus a). Negative when b is earlier.
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

// YYYY-MM-DD for a day of a month. month0 is 0-based and may overflow into the year (or go negative).
// The day is capped at the last day of that month, so the 31st becomes the 28th/30th where needed.
export function clampDay(year: number, month0: number, day: number): string {
  const y = year + Math.floor(month0 / 12);
  const m0 = ((month0 % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
  const d = Math.min(day, last);
  return `${String(y).padStart(4, '0')}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Anchor year, 0-based anchor month and anchor day.
function anchorParts(b: Budget): [number, number, number] {
  const [y, m, d] = parseIso(b.anchorOn);
  return [y, m - 1, d];
}

// Which period (0, 1, 2, ...) a date falls in. Null before the budget starts (or after a 'once' budget ends).
export function periodIndexOn(b: Budget, date: string): number | null {
  if (date < b.anchorOn) return null;
  if (b.cadence === 'once') return b.endOn !== null && date <= b.endOn ? 0 : null;

  if (b.cadence === 'monthly' || b.cadence === 'yearly') {
    const [ay, am0, ad] = anchorParts(b);
    const [y, m] = parseIso(date);
    const stepMonths = b.cadence === 'monthly' ? 1 : 12;
    let k = b.cadence === 'monthly' ? (y - ay) * 12 + (m - 1 - am0) : y - ay;
    // The anchor day may not exist in this month yet (e.g. the 31st in February), so step back one period.
    if (clampDay(ay, am0 + k * stepMonths, ad) > date) k -= 1;
    return k;
  }

  const d = daysBetween(b.anchorOn, date);
  if (b.cadence === 'custom') return b.customDays ? Math.floor(d / b.customDays) : null;
  if (b.cadence === 'weekly') return Math.floor(d / 7);
  return d; // daily
}

// First and last day (inclusive) of one period. Month and year periods always clamp from the original anchor day.
export function periodBounds(b: Budget, index: number): { start: string; end: string } {
  if (b.cadence === 'once') return { start: b.anchorOn, end: b.endOn ?? b.anchorOn };

  if (b.cadence === 'monthly' || b.cadence === 'yearly') {
    const [ay, am0, ad] = anchorParts(b);
    const stepMonths = b.cadence === 'monthly' ? 1 : 12;
    const first = am0 + index * stepMonths;
    const start = clampDay(ay, first, ad);
    const end = addDays(clampDay(ay, first + stepMonths, ad), -1);
    return { start, end };
  }

  const step = b.cadence === 'custom' ? b.customDays ?? 1 : b.cadence === 'weekly' ? 7 : 1;
  const start = addDays(b.anchorOn, index * step);
  return { start, end: addDays(start, step - 1) };
}

// Does a category count toward this budget? A sub-category matches when its parent is included.
// Uncategorised payments match only the 'exclude' filter.
export function budgetCategoryMatch(b: Budget, categoryId: string | null, categories: Category[]): boolean {
  if (b.filterMode === 'all') return true;
  const included = (id: string) => b.categories.some((c) => c.categoryId === id);
  let match = false;
  if (categoryId) {
    const category = categories.find((c) => c.id === categoryId);
    match = included(categoryId) || (!!category?.parentId && included(category.parentId));
  }
  return b.filterMode === 'include' ? match : !match;
}

// Your spend for a budget inside [start, end]. Only expenses count, and only your personal share.
// byCategory is keyed by category id; uncategorised spend uses the key ''.
export function budgetSpend(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  start: string,
  end: string,
): { spentMinor: number; byCategory: Map<string, number> } {
  let spentMinor = 0;
  const byCategory = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    if (t.occurredOn < start || t.occurredOn > end) continue;
    if (!budgetCategoryMatch(b, t.categoryId, categories)) continue;
    spentMinor += t.personalMinor;
    const key = t.categoryId ?? '';
    byCategory.set(key, (byCategory.get(key) ?? 0) + t.personalMinor);
  }
  return { spentMinor, byCategory };
}

// Limit for a period. An 'include' budget uses the sum of its category limits only when every included
// category has one. Otherwise the budget's own limit applies. Headers and rows both use this.
export function effectiveLimit(b: Budget): number {
  if (b.filterMode === 'include' && b.categories.length > 0 && b.categories.every((c) => c.limitMinor !== null)) {
    return b.categories.reduce((sum, c) => sum + (c.limitMinor ?? 0), 0);
  }
  return b.limitMinor;
}

export interface BudgetPeriodSpend {
  index: number;
  start: string;
  end: string;
  spentMinor: number;
  limitMinor: number;
}

// The current period and up to count-1 earlier ones, newest first. Stops at period 0.
export function budgetHistory(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  todayIso: string,
  count: number,
): BudgetPeriodSpend[] {
  let current = periodIndexOn(b, todayIso);
  // An ended one-off budget still shows its single period.
  if (current === null && b.cadence === 'once' && b.endOn !== null && todayIso > b.endOn) current = 0;
  if (current === null || count <= 0) return [];
  const limitMinor = effectiveLimit(b);
  const oldest = Math.max(0, current - count + 1);
  const rows: BudgetPeriodSpend[] = [];
  for (let index = current; index >= oldest; index--) {
    const { start, end } = periodBounds(b, index);
    const { spentMinor } = budgetSpend(b, transactions, categories, start, end);
    rows.push({ index, start, end, spentMinor, limitMinor });
  }
  return rows;
}

export interface BudgetProgress {
  start: string;
  end: string;
  spentMinor: number;
  limitMinor: number;
  remainingMinor: number; // limit minus spent; negative when overspent
  overspent: boolean;
  spentFraction: number; // 0..1, for the bar fill
  totalDays: number;
  todayFraction: number; // 0..1, where today sits in the period
  daysLeft: number; // today included; 0 once the period has ended
  dailyAllowanceMinor: number;
  pace: 'ok' | 'hot' | 'over';
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

// Progress for the current period of a budget. Null before the budget starts.
// An ended one-off budget still reports its single period, with no days left.
export function budgetProgress(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  today: string,
): BudgetProgress | null {
  let index = periodIndexOn(b, today);
  if (index === null && b.cadence === 'once' && b.endOn !== null && today > b.endOn) index = 0;
  if (index === null) return null;

  const { start, end } = periodBounds(b, index);
  const limitMinor = effectiveLimit(b);
  const { spentMinor } = budgetSpend(b, transactions, categories, start, end);
  const remainingMinor = limitMinor - spentMinor;
  const overspent = spentMinor > limitMinor;
  const spentFraction = limitMinor > 0 ? clamp01(spentMinor / limitMinor) : 0;
  const totalDays = daysBetween(start, end) + 1;
  const todayFraction = clamp01((daysBetween(start, today) + 1) / totalDays);
  const daysLeft = Math.max(0, daysBetween(today, end) + 1);
  const dailyAllowanceMinor = remainingMinor > 0 && daysLeft > 0 ? Math.floor(remainingMinor / daysLeft) : 0;
  const pace = overspent ? 'over' : spentMinor > limitMinor * todayFraction * 1.1 ? 'hot' : 'ok';

  return {
    start,
    end,
    spentMinor,
    limitMinor,
    remainingMinor,
    overspent,
    spentFraction,
    totalDays,
    todayFraction,
    daysLeft,
    dailyAllowanceMinor,
    pace,
  };
}

// Top-level ancestor of a category (follows parentId until none). '' when uncategorised.
export function rollupKey(categoryId: string | null, categories: Category[]): string {
  if (!categoryId) return '';
  let id = categoryId;
  for (let guard = 0; guard <= categories.length; guard++) {
    const parentId = categories.find((c) => c.id === id)?.parentId;
    if (!parentId) return id;
    id = parentId;
  }
  return id;
}

// The row an expense counts toward. An 'include' budget uses the included entry it matched (its own
// category, or its included parent), so rows add up to budgetSpend. Other filters group by top-level category.
function attributionKey(b: Budget, categoryId: string | null, categories: Category[]): string {
  if (b.filterMode !== 'include') return rollupKey(categoryId, categories);
  if (categoryId && b.categories.some((c) => c.categoryId === categoryId)) return categoryId;
  return categories.find((c) => c.id === categoryId)?.parentId ?? '';
}

export interface BudgetCategoryRow {
  key: string; // category id ('' for uncategorised; top-level id for 'all' and 'exclude')
  spentMinor: number;
  limitMinor: number | null;
}

// Spend per category for one period. 'include' gives one row per entry, in order. 'all' and 'exclude'
// give one row per category with spend, largest first. The rows sum to budgetSpend().spentMinor.
export function budgetCategoryRows(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  start: string,
  end: string,
): BudgetCategoryRow[] {
  const totals = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    if (t.occurredOn < start || t.occurredOn > end) continue;
    if (!budgetCategoryMatch(b, t.categoryId, categories)) continue;
    const key = attributionKey(b, t.categoryId, categories);
    totals.set(key, (totals.get(key) ?? 0) + t.personalMinor);
  }
  if (b.filterMode === 'include') {
    return b.categories.map((c) => ({
      key: c.categoryId,
      spentMinor: totals.get(c.categoryId) ?? 0,
      limitMinor: c.limitMinor,
    }));
  }
  return [...totals.entries()]
    .map(([key, spentMinor]) => ({ key, spentMinor, limitMinor: null }))
    .sort((x, y) => y.spentMinor - x.spentMinor);
}

// Expenses in one period that count toward the budget, newest first. When key is set, only those in that row.
export function budgetPeriodTransactions(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  start: string,
  end: string,
  key: string | null,
): Transaction[] {
  return transactions
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.occurredOn >= start &&
        t.occurredOn <= end &&
        budgetCategoryMatch(b, t.categoryId, categories) &&
        (key === null || attributionKey(b, t.categoryId, categories) === key),
    )
    .sort((x, y) => y.occurredOn.localeCompare(x.occurredOn) || y.occurredTime.localeCompare(x.occurredTime));
}

// Average spend per category over up to maxPeriods completed periods. Periods with no spend count as 0.
// Empty when no period has completed yet.
export function budgetCategoryAverages(
  b: Budget,
  transactions: Transaction[],
  categories: Category[],
  today: string,
  maxPeriods = 12,
): Map<string, number> {
  const current = periodIndexOn(b, today);
  // Newest completed period. An ended one-off budget has one completed period (index 0).
  let newest = -1;
  if (current !== null) newest = current - 1;
  else if (b.cadence === 'once' && b.endOn !== null && today > b.endOn) newest = 0;
  if (newest < 0 || maxPeriods <= 0) return new Map();

  const oldest = Math.max(0, newest - maxPeriods + 1);
  const count = newest - oldest + 1;
  const totals = new Map<string, number>();
  for (let index = newest; index >= oldest; index--) {
    const { start, end } = periodBounds(b, index);
    for (const row of budgetCategoryRows(b, transactions, categories, start, end)) {
      totals.set(row.key, (totals.get(row.key) ?? 0) + row.spentMinor);
    }
  }
  const averages = new Map<string, number>();
  for (const [key, sum] of totals) averages.set(key, Math.round(sum / count));
  return averages;
}

export interface BudgetSpan {
  budget: Budget;
  start: string;
  end: string;
}

// Active budgets whose current period overlaps the month (YYYY-MM), soonest end first.
// Only the first two are returned (calendar lanes); overflow counts the rest.
export function budgetSpansInMonth(
  budgets: Budget[],
  month: string,
  today: string,
): { spans: BudgetSpan[]; overflow: number } {
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-31`; // string compare only, so the 31st works for every month
  const all: BudgetSpan[] = [];
  for (const budget of budgets) {
    if (budget.archived) continue;
    const index = periodIndexOn(budget, today);
    if (index === null) continue;
    const { start, end } = periodBounds(budget, index);
    if (end < monthStart || start > monthEnd) continue;
    all.push({ budget, start, end });
  }
  all.sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0));
  return { spans: all.slice(0, 2), overflow: Math.max(0, all.length - 2) };
}
