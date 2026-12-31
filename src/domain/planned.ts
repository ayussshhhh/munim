import { billProgress } from './billPayments';
import type { CurrencyCode, PlannedItem, PostOn } from './types';

// Pure rules for planned (scheduled) items. Nothing here touches the ledger until an item is posted.

// Totals for the Home tiles. Only expenses count (money going out), and only items in `currency` are summed.
// Expenses in other currencies are counted in otherCurrencyCount and never added to the total.
// Paused series are left out.
export function sumPlanned(
  items: PlannedItem[],
  currency: CurrencyCode,
): { totalMinor: number; count: number; otherCurrencyCount: number } {
  let totalMinor = 0;
  let count = 0;
  let otherCurrencyCount = 0;
  for (const p of items) {
    if (p.repeatPaused) continue;
    if (p.type !== 'expense') continue;
    if (p.currency !== currency) {
      otherCurrencyCount += 1;
      continue;
    }
    totalMinor += billProgress(p).remainingMinor;
    count += 1;
  }
  return { totalMinor, count, otherCurrencyCount };
}

export function isOverdue(p: PlannedItem, todayIso: string): boolean {
  return p.status === 'planned' && p.dueOn < todayIso;
}

// Splits still-planned items into overdue ones and ones due within the horizon (today through today + horizonDays).
// Both lists are sorted by due date, earliest first.
export function upcomingSplit(
  items: PlannedItem[],
  todayIso: string,
  horizonDays: number,
): { overdue: PlannedItem[]; upcoming: PlannedItem[] } {
  const last = addDaysUtc(todayIso, horizonDays);
  const overdue: PlannedItem[] = [];
  const upcoming: PlannedItem[] = [];
  for (const p of items) {
    if (p.status !== 'planned' || p.repeatPaused) continue;
    if (isOverdue(p, todayIso)) overdue.push(p);
    else if (p.dueOn >= todayIso && p.dueOn <= last) upcoming.push(p);
  }
  const byDue = (a: PlannedItem, b: PlannedItem) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0);
  overdue.sort(byDue);
  upcoming.sort(byDue);
  return { overdue, upcoming };
}

// Calendar arithmetic in UTC so the device time zone never shifts a day.
function addDaysUtc(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const MS_PER_DAY = 86400000;

// Whole days from today to the due date. Positive when still ahead, negative when overdue.
export function daysUntil(dueOn: string, today: string): number {
  const [y, m, d] = dueOn.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / MS_PER_DAY;
}

export function dueLabel(dueOn: string, today: string): string {
  const n = daysUntil(dueOn, today);
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n > 1) return `Due in ${n} days`;
  if (n === -1) return '1 day overdue';
  return `${-n} days overdue`;
}

export type PlannedFilter = 'all' | 'out' | 'in';

export function filterPlanned(items: PlannedItem[], f: PlannedFilter): PlannedItem[] {
  if (f === 'out') return items.filter((p) => p.type === 'expense');
  if (f === 'in') return items.filter((p) => p.type === 'income');
  return items;
}

// Totals in one currency. Transfers count as items but add no money. Other currencies are only counted.
// Paused series are left out.
export function plannedTotals(
  items: PlannedItem[],
  currency: CurrencyCode,
): { outMinor: number; inMinor: number; count: number; otherCurrencyCount: number } {
  let outMinor = 0;
  let inMinor = 0;
  let count = 0;
  let otherCurrencyCount = 0;
  for (const p of items) {
    if (p.repeatPaused) continue;
    if (p.currency !== currency) {
      otherCurrencyCount += 1;
      continue;
    }
    count += 1;
    const left = billProgress(p).remainingMinor;
    if (p.type === 'expense') outMinor += left;
    else if (p.type === 'income') inMinor += left;
  }
  return { outMinor, inMinor, count, otherCurrencyCount };
}

// The date a planned item is posted with. 'due' never posts in the future: it uses the earlier of due date and today.
export function postDateFor(p: PlannedItem, postOn: PostOn, today: string): string {
  if (postOn === 'due') return p.dueOn < today ? p.dueOn : today;
  return today;
}

// Recurrence. Every step is computed from repeatDay, so a short month does not shift the series for good.
// Days are clamped to the length of the target month (for example 31 becomes 28 or 29 in February).
function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function isoFromPartsUtc(year: number, monthIndex: number, day: number): string {
  const date = new Date(Date.UTC(year, monthIndex, day));
  const yy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

// The occurrence that follows dueOn. Weekly adds 7 days. Monthly and yearly land on repeatDay, clamped.
export function nextOccurrence(dueOn: string, every: 'weekly' | 'monthly' | 'yearly', repeatDay: number): string {
  const [y, m] = dueOn.split('-').map(Number);
  if (every === 'weekly') return addDaysUtc(dueOn, 7);
  if (every === 'monthly') {
    const year = m === 12 ? y + 1 : y;
    const monthIndex = m % 12; // m is 1-based, so this is the next month's 0-based index
    return isoFromPartsUtc(year, monthIndex, Math.min(repeatDay, daysInMonthUtc(year, monthIndex)));
  }
  const year = y + 1;
  const monthIndex = m - 1;
  return isoFromPartsUtc(year, monthIndex, Math.min(repeatDay, daysInMonthUtc(year, monthIndex)));
}

// The first occurrence on or after today, stepping forward from dueOn. Used when a paused series resumes.
export function rollForward(dueOn: string, every: 'weekly' | 'monthly' | 'yearly', repeatDay: number, today: string): string {
  let due = dueOn;
  while (due < today) due = nextOccurrence(due, every, repeatDay);
  return due;
}

// Like rollForward, but never steps past until. If every remaining occurrence is in the past, this stays on
// the last one on or before until.
export function rollForwardWithin(
  dueOn: string,
  every: 'weekly' | 'monthly' | 'yearly',
  repeatDay: number,
  today: string,
  until: string | null,
): string {
  let due = dueOn;
  while (due < today) {
    const next = nextOccurrence(due, every, repeatDay);
    if (until && next > until) break;
    due = next;
  }
  return due;
}

// What a calendar day holds. Ghost days are projected repeats that have no item yet.
export type DayMarks = { upcoming: PlannedItem[]; overdue: PlannedItem[]; posted: PlannedItem[]; ghost: PlannedItem[] };

// Marks for every day of the month (YYYY-MM) that has something, keyed by YYYY-MM-DD.
// Pending items are overdue before today and upcoming from today. Posted items sit on their posted date.
// Repeating, unpaused pending items are projected forward with nextOccurrence, up to their end date.
export function calendarMarks(items: PlannedItem[], month: string, todayIso: string): Record<string, DayMarks> {
  const out: Record<string, DayMarks> = {};
  const at = (iso: string): DayMarks => (out[iso] ??= { upcoming: [], overdue: [], posted: [], ghost: [] });
  const inMonth = (iso: string) => iso.slice(0, 7) === month;
  for (const p of items) {
    if (p.status === 'posted' && p.postedOn) {
      if (inMonth(p.postedOn)) at(p.postedOn).posted.push(p);
    } else if (p.status === 'planned') {
      if (inMonth(p.dueOn)) at(p.dueOn)[isOverdue(p, todayIso) ? 'overdue' : 'upcoming'].push(p);
      if (p.repeatEvery !== 'none' && !p.repeatPaused) {
        const day = p.repeatDay ?? Number(p.dueOn.slice(8, 10));
        let due = p.dueOn;
        for (let n = 0; n < 400; n++) {
          due = nextOccurrence(due, p.repeatEvery, day);
          if (p.repeatUntil && due > p.repeatUntil) break;
          if (due.slice(0, 7) > month) break;
          if (inMonth(due)) at(due).ghost.push(p);
        }
      }
    }
  }
  return out;
}

// Item counts for one month (YYYY-MM), built from calendarMarks so they always agree with the grid.
// Projected repeats and skipped items are left out. cleared is the paid count; total is upcoming + overdue + paid.
export function monthStatusTotals(
  items: PlannedItem[],
  month: string,
  todayIso: string,
): { upcoming: number; overdue: number; paid: number; cleared: number; total: number; partlyPaid: number } {
  let partlyPaid = 0;
  let upcoming = 0;
  let overdue = 0;
  let paid = 0;
  for (const mk of Object.values(calendarMarks(items, month, todayIso))) {
    upcoming += mk.upcoming.length;
    overdue += mk.overdue.length;
    for (const p of [...mk.upcoming, ...mk.overdue]) if (billProgress(p).state === 'partly_paid') partlyPaid += 1;
    paid += mk.posted.length;
  }
  return { upcoming, overdue, paid, cleared: paid, total: upcoming + overdue + paid, partlyPaid };
}
