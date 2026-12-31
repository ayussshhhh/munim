// Axis helpers for charts. Pure: no UI imports.
import { CURRENCY_INFO, decimalsOf } from './money';
import type { CurrencyCode } from './types';

// Round tick values covering min..max, about `count` intervals. The first tick is <= min and the last is >= max.
export function niceTicks(min: number, max: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (max < min) [min, max] = [max, min];
  if (max === min) {
    if (max === 0) return [0, 1];
    max = min + Math.abs(min) * 0.1 || 1;
  }
  const rough = (max - min) / n;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const frac = rough / pow;
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}

function trim(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

// Short money label from minor units: 12k, 1.2L (Indian grouping), 3.4M (western). Uses the app currency symbol.
export function compactMoney(minor: number, currency: CurrencyCode): string {
  const info = CURRENCY_INFO[currency];
  const abs = Math.abs(minor) / 10 ** decimalsOf(currency);
  const steps: [number, string][] =
    info.grouping === 'indian'
      ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'k']]
      : [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  let body = trim(abs);
  for (const [size, suffix] of steps) {
    if (abs >= size) {
      body = `${trim(abs / size)}${suffix}`;
      break;
    }
  }
  return `${minor < 0 ? '-' : ''}${info.symbol}${body}`;
}
