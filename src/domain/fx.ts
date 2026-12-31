import { decimalsOf } from './money';
import type { CurrencyCode } from './types';

export const FX_SOURCE_URL = 'https://api.frankfurter.dev/v2/rates';

// rates = quote units per 1 base unit.
export type RateTable = { base: string; rates: Record<string, number>; rateOn: string };

const HOUR_MS = 3600 * 1000;

// Accepts the Frankfurter v2 shape: an array of { date, base, quote, rate }.
export function parseReferenceRates(json: unknown, base: string): RateTable | null {
  if (!Array.isArray(json)) return null;
  const rates: Record<string, number> = {};
  let rateOn = '';
  for (const row of json) {
    if (!row || typeof row !== 'object') continue;
    const r = row as { date?: unknown; base?: unknown; quote?: unknown; rate?: unknown };
    if (typeof r.quote !== 'string' || typeof r.rate !== 'number') continue;
    if (typeof r.base === 'string' && r.base !== base) continue;
    if (!Number.isFinite(r.rate) || r.rate <= 0) continue;
    rates[r.quote] = r.rate;
    if (typeof r.date === 'string' && r.date > rateOn) rateOn = r.date;
  }
  if (Object.keys(rates).length === 0) return null;
  return { base, rates, rateOn };
}

// Account-currency units per one `from` unit.
export function crossRate(table: RateTable, from: string, to: string): number | null {
  if (from === to) return 1;
  const unit = (c: string): number | null => (c === table.base ? 1 : (table.rates[c] ?? null));
  const f = unit(from);
  const t = unit(to);
  if (f === null || t === null || f <= 0 || t <= 0) return null;
  return t / f;
}

export function convertMinor(amountMinor: number, fromCurrency: string, toCurrency: string, rate: number): number {
  const major = amountMinor / 10 ** decimalsOf(fromCurrency as CurrencyCode);
  const out = major * rate * 10 ** decimalsOf(toCurrency as CurrencyCode);
  const rounded = Math.sign(out) * Math.round(Math.abs(out) + 1e-9);
  return Math.max(1, rounded);
}

function ageMs(fetchedAtIso: string, nowIso: string): number {
  return Date.parse(nowIso) - Date.parse(fetchedAtIso);
}

export function refreshDue(fetchedAtIso: string, nowIso: string): boolean {
  const age = ageMs(fetchedAtIso, nowIso);
  return !Number.isFinite(age) || age > 6 * HOUR_MS;
}

export function isStale(fetchedAtIso: string, nowIso: string): boolean {
  const age = ageMs(fetchedAtIso, nowIso);
  return !Number.isFinite(age) || age > 48 * HOUR_MS;
}
