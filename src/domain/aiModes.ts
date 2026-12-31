import { monthEndIso, monthStartBefore, monthStartIso } from './dates';

// Topics and time windows for Munim AI. Pure: no UI or storage imports.

export type AiMode = 'guide' | 'everything' | 'spending' | 'bills' | 'budgets' | 'networth' | 'friends' | 'investments';

export type AiWindow = {
  kind: 'this' | 'last' | 'last3' | 'ytd' | 'month';
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  label: string;
};

export interface AiChatState {
  mode: AiMode;
  window: AiWindow;
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

// monthName may be "March" or "March 2026". Without a year, the latest year whose month is not after today's.
export function windowFor(kind: AiWindow['kind'], today: string, monthName?: string): AiWindow {
  if (kind === 'this') return { kind, from: monthStartIso(today), to: today, label: 'this month' };
  if (kind === 'last') {
    const from = monthStartBefore(today, 1);
    return { kind, from, to: monthEndIso(from), label: 'last month' };
  }
  if (kind === 'last3') return { kind, from: monthStartBefore(today, 2), to: today, label: 'the last 3 months' };
  if (kind === 'ytd') return { kind, from: `${today.slice(0, 4)}-01-01`, to: today, label: 'this year so far' };
  const parts = (monthName ?? '').trim().toLowerCase().split(/\s+/);
  const idx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === parts[0] || m.slice(0, 3).toLowerCase() === parts[0]);
  if (idx < 0) return windowFor('this', today);
  const curY = Number(today.slice(0, 4));
  const curM = Number(today.slice(5, 7));
  const given = parts[1] && /^\d{4}$/.test(parts[1]) ? Number(parts[1]) : null;
  const year = given ?? (idx + 1 > curM ? curY - 1 : curY);
  const from = `${year}-${String(idx + 1).padStart(2, '0')}-01`;
  return { kind: 'month', from, to: monthEndIso(from), label: `${MONTH_NAMES[idx]} ${year}` };
}

export function defaultWindow(mode: AiMode, today: string): AiWindow {
  if (mode === 'networth') return windowFor('last3', today);
  if (mode === 'investments') return { kind: 'this', from: today, to: today, label: 'now' };
  return windowFor('this', today);
}

const NAMES_NOTE = ' Payment names are included.';

export const MODES: Record<
  AiMode,
  { label: string; shareLine: (providerLabel: string, names: boolean) => string; placeholder: string; examples: string[] }
> = {
  guide: {
    label: 'Guide',
    shareLine: () => 'Nothing from your data is shared. Answers come from the app guide.',
    placeholder: 'Ask how to use Munim…',
    examples: ['How do I add a payment?', 'How do I split a bill?', 'How do I back up my data?'],
  },
  everything: {
    label: 'Everything',
    shareLine: (p, names) =>
      `Your spending, bills, budgets, net worth, friends and investments will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your money…',
    examples: ['How am I doing this month?', 'What needs my attention?', 'Where is my money going?'],
  },
  spending: {
    label: 'Spending',
    shareLine: (p, names) =>
      `Your spending for the chosen period and the previous period will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your spending…',
    examples: ['What did I spend the most on?', 'How does this month compare to last month?', 'Which category grew most?'],
  },
  bills: {
    label: 'Bills',
    shareLine: (p, names) => `Your upcoming and overdue bills will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your bills…',
    examples: ['What is overdue?', 'What is due in the next 30 days?', 'How much do I owe in bills?'],
  },
  budgets: {
    label: 'Budgets',
    shareLine: (p, names) => `Your budget limits and spending will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your budgets…',
    examples: ['Which budget is closest to its limit?', 'Am I overspending anywhere?', 'How did I do last period?'],
  },
  networth: {
    label: 'Net worth',
    shareLine: (p, names) => `Your account balances and net worth will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your net worth…',
    examples: ['How has my net worth changed?', 'Which account holds the most?', 'What was my net worth 6 months ago?'],
  },
  friends: {
    label: 'Friends',
    shareLine: (p, names) =>
      `What friends owe you and what you owe will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about friend splits…',
    examples: ['Who owes me the most?', 'How much do I owe in total?', 'How many people have a balance?'],
  },
  investments: {
    label: 'Investments',
    shareLine: (p, names) => `Your investment totals will be shared with ${p}.${names ? NAMES_NOTE : ''}`,
    placeholder: 'Ask about your investments…',
    examples: ['What is my total investment value?', 'How is it split by type?', 'What is my largest holding?'],
  },
};
