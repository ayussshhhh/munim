// Turns one typed or dictated sentence into payment fields. Pure: no AI, no network, no UI imports.
// Examples: "lunch 250", "250 rupees groceries yesterday", "dinner with Ravi 1200", "salary 60000 income".
import { parseAmount, toMinor } from './money';
import type { CategoryKind, CurrencyCode } from './types';

export interface ParsedEntry {
  type: CategoryKind;
  amountMinor: number;
  title: string;
  dateOffsetDays: number; // 0 for today, -1 for yesterday
  friendName: string | null; // exactly as written in ctx.friendNames
  categoryName: string | null; // exactly as written in ctx.categoryNames
  warnings: string[];
}

export interface EntryContext {
  friendNames: string[];
  categoryNames: { name: string; kind: CategoryKind }[];
  currency: CurrencyCode;
}

const FUTURE_NOTE = 'Future dates go in Upcoming. Date set to today.';
const NO_AMOUNT = 'Say the amount, for example: lunch 250';
const AMOUNT = /\d[\d,]*(?:\.\d+)?/;
// Words that describe the payment rather than name it. They are left out of the title.
const FILLER = new Set([
  'paid', 'pay', 'spent', 'spend', 'for', 'with', 'on', 'at', 'a', 'an', 'the', 'income', 'received',
  'rupees', 'rupee', 'rs', 'inr', 'dollars', 'usd', 'today', 'yesterday', 'tomorrow',
]);

function splitWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[.,!?;:"'()]+|[.,!?;:"'()]+$/g, ''))
    .filter(Boolean);
}

export function parseEntry(text: string, ctx: EntryContext): ParsedEntry | { error: string } {
  const words = splitWords(text);
  const lower = words.map((w) => w.toLowerCase());
  const amountIndex = words.findIndex((w) => AMOUNT.test(w));
  const amount = amountIndex >= 0 ? parseAmount(words[amountIndex].match(AMOUNT)?.[0] ?? '') : null;
  if (amount === null || amount <= 0) return { error: NO_AMOUNT };

  const type: CategoryKind = lower.some((w) => w === 'income' || w === 'received') ? 'income' : 'expense';
  const warnings: string[] = [];
  if (lower.includes('tomorrow')) warnings.push(FUTURE_NOTE); // clamped to today
  const dateOffsetDays = lower.includes('yesterday') ? -1 : 0;

  // Whole-word matching against the lowercased sentence, so "Ravi" does not match "ravioli".
  const padded = ` ${lower.join(' ')} `;
  const has = (phrase: string) => padded.includes(` ${phrase.trim().toLowerCase()} `);
  const friendName = type === 'expense' ? (ctx.friendNames.find((n) => has(n)) ?? null) : null;
  const categoryName = ctx.categoryNames.find((k) => k.kind === type && has(k.name))?.name ?? null;

  const friendWords = new Set((friendName ?? '').toLowerCase().split(/\s+/));
  const title = words
    .filter((w, i) => {
      const key = lower[i];
      return i !== amountIndex && !FILLER.has(key) && !friendWords.has(key);
    })
    .join(' ');

  return {
    type,
    amountMinor: toMinor(amount, ctx.currency),
    title,
    dateOffsetDays,
    friendName,
    categoryName,
    warnings,
  };
}
