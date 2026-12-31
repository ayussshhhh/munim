import { crossRate, FX_SOURCE_URL, parseReferenceRates, refreshDue, type RateTable } from '../domain/fx';
import { getDb } from './db';
import { getSettings } from './repository';

// Device-only cache of reference exchange rates. Only the currency code is sent; nothing personal leaves the device.

const TIMEOUT_MS = 15000;

export async function loadRateTable(): Promise<RateTable | null> {
  const base = (await getSettings()).currency;
  const db = await getDb();
  const rows = await db.getAllAsync<{ quote: string; rate: number; rate_on: string }>(
    'SELECT quote, rate, rate_on FROM fx_rates WHERE base = ?',
    base,
  );
  if (rows.length === 0) return null;
  const rates: Record<string, number> = {};
  let rateOn = '';
  for (const r of rows) {
    rates[r.quote] = r.rate;
    if (r.rate_on > rateOn) rateOn = r.rate_on;
  }
  return { base, rates, rateOn };
}

export async function getRateStatus(): Promise<{ fetchedAt: string | null; rateOn: string | null }> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ fetched_at: string | null; rate_on: string | null }>(
    'SELECT MAX(fetched_at) AS fetched_at, MAX(rate_on) AS rate_on FROM fx_rates',
  );
  return { fetchedAt: row?.fetched_at ?? null, rateOn: row?.rate_on ?? null };
}

export async function refreshRatesIfDue(force = false): Promise<void> {
  try {
    const now = new Date().toISOString();
    if (!force) {
      const { fetchedAt } = await getRateStatus();
      if (fetchedAt && !refreshDue(fetchedAt, now)) return;
    }
    const base = (await getSettings()).currency;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let json: unknown;
    try {
      const res = await fetch(`${FX_SOURCE_URL}?base=${encodeURIComponent(base)}`, { signal: ctrl.signal });
      if (!res.ok) return;
      json = await res.json();
    } finally {
      clearTimeout(timer);
    }
    const table = parseReferenceRates(json, base);
    if (!table) return;
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM fx_rates WHERE base = ?', base);
      for (const [quote, rate] of Object.entries(table.rates)) {
        await db.runAsync(
          'INSERT INTO fx_rates (base, quote, rate, rate_on, fetched_at) VALUES (?, ?, ?, ?, ?)',
          base,
          quote,
          rate,
          table.rateOn,
          now,
        );
      }
    });
  } catch {
    // Keep the old cache; the caller falls back to a manual rate.
  }
}

export async function ensureFreshRate(
  from: string,
  to: string,
): Promise<{ rate: number; rateOn: string; source: 'reference' } | null> {
  await refreshRatesIfDue(false);
  const table = await loadRateTable();
  if (!table) return null;
  const rate = crossRate(table, from, to);
  if (rate === null) return null;
  return { rate, rateOn: table.rateOn, source: 'reference' };
}
