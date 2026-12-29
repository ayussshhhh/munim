import { toIsoDate } from './ledger';

// Local-time date helpers. Dates are YYYY-MM-DD strings throughout the app.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

export function monthStartIso(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function dayLabel(iso: string, today: string): string {
  if (iso === today) return 'Today';
  if (iso === addDaysIso(today, -1)) return 'Yesterday';
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

// Last day of the month that contains `iso`, as YYYY-MM-DD.
export function monthEndIso(iso: string): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

// First day of the month, `months` months before the month that contains `iso`.
export function monthStartBefore(iso: string, months: number): string {
  const [y, m] = iso.slice(0, 7).split('-').map(Number);
  const d = new Date(y, m - 1 - months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
