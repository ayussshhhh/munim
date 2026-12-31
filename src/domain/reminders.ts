import { billProgress } from './billPayments';
import { addDaysIso } from './dates';
import { formatMoney } from './money';
import type { PlannedItem } from './types';

// Which planned items get a reminder, on which day, and what it says. Pure: the platform code that schedules the
// notifications lives in src/data/notifications.ts.

export const REMINDER_HOUR = 9; // local time the reminder fires
export const MAX_REMINDERS = 50; // the system keeps a limited number of pending notifications
export const MAX_REMINDER_DAYS = 30;

export interface ReminderPlan {
  plannedId: string;
  fireOn: string; // YYYY-MM-DD, local date
  hour: number;
  title: string;
  body: string;
}

export interface ReminderOptions {
  enabled: boolean;
  daysBefore: number; // 0 = on the due date
  today: string; // YYYY-MM-DD
  nowMinutes: number; // minutes since local midnight, so a reminder whose time has passed today is skipped
}

function whenText(daysBefore: number): string {
  if (daysBefore <= 0) return 'today';
  if (daysBefore === 1) return 'tomorrow';
  return `in ${daysBefore} days`;
}

function titleFor(p: PlannedItem): string {
  const name = p.title.trim() || (p.type === 'income' ? 'Income' : p.type === 'transfer' ? 'Transfer' : 'Payment');
  return p.type === 'income' ? `${name} expected` : `${name} due`;
}

// One reminder per planned item that is still open. Items already past their reminder day, paused repeats, and
// anything beyond the pending limit are left out. Sorted by the day they fire.
export function planReminders(items: PlannedItem[], opts: ReminderOptions): ReminderPlan[] {
  const plans: ReminderPlan[] = [];
  for (const p of items) {
    if (p.status !== 'planned' || p.repeatPaused) continue;
    if (!(p.remind ?? opts.enabled)) continue;
    const days = Math.min(MAX_REMINDER_DAYS, Math.max(0, Math.floor(p.remindDays ?? opts.daysBefore)));
    const { remainingMinor, paidMinor } = billProgress(p);
    const amountText =
      paidMinor > 0 && remainingMinor > 0
        ? `${formatMoney(remainingMinor, p.currency)} left of ${formatMoney(p.amountMinor, p.currency)}`
        : formatMoney(p.amountMinor, p.currency);
    const fireOn = addDaysIso(p.dueOn, -days);
    if (fireOn < opts.today) continue;
    if (fireOn === opts.today && opts.nowMinutes >= REMINDER_HOUR * 60) continue;
    plans.push({
      plannedId: p.id,
      fireOn,
      hour: REMINDER_HOUR,
      title: `${titleFor(p)} ${whenText(days)}`,
      body: `${amountText}. Tap Pay to record it, or Skip to leave it out.`,
    });
  }
  plans.sort((a, b) => a.fireOn.localeCompare(b.fireOn) || a.plannedId.localeCompare(b.plannedId));
  return plans.slice(0, MAX_REMINDERS);
}
