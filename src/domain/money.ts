import type { CurrencyCode } from './types';

// Currency precision and display rules. Two decimals for most currencies, none for JPY.
export const CURRENCY_INFO: Record<
  CurrencyCode,
  { symbol: string; name: string; decimals: number; grouping: 'indian' | 'western' }
> = {
  INR: { symbol: '₹', name: 'Indian rupee', decimals: 2, grouping: 'indian' },
  USD: { symbol: '$', name: 'US dollar', decimals: 2, grouping: 'western' },
  EUR: { symbol: '€', name: 'Euro', decimals: 2, grouping: 'western' },
  GBP: { symbol: '£', name: 'Pound sterling', decimals: 2, grouping: 'western' },
  JPY: { symbol: '¥', name: 'Japanese yen', decimals: 0, grouping: 'western' },
  AUD: { symbol: 'A$', name: 'Australian dollar', decimals: 2, grouping: 'western' },
};

export const CURRENCY_CODES = Object.keys(CURRENCY_INFO) as CurrencyCode[];

export function decimalsOf(code: CurrencyCode): number {
  return CURRENCY_INFO[code].decimals;
}

// Converts a decimal amount typed by the user into minor units. Rounds half away from zero.
export function toMinor(amount: number, code: CurrencyCode): number {
  const factor = 10 ** decimalsOf(code);
  return Math.round(amount * factor);
}

export function fromMinor(minor: number, code: CurrencyCode): number {
  return minor / 10 ** decimalsOf(code);
}

// Parses user input such as "1234.5" or "1,234". Returns null when it is not a valid amount.
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/,/g, '').trim();
  if (cleaned === '' || cleaned === '.') return null;
  if (!/^\d*(\.\d*)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function groupWestern(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Indian grouping: the last three digits, then groups of two (1,23,45,678).
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

export interface MoneyParts {
  negative: boolean;
  symbol: string;
  whole: string;
  fraction: string; // empty when the currency has no decimals
}

// Splits a minor-unit amount into display parts so the UI can dim the decimals and shrink the symbol.
export function moneyParts(minor: number, code: CurrencyCode): MoneyParts {
  const info = CURRENCY_INFO[code];
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const decimals = info.decimals;
  const digits = decimals > 0 ? String(abs).padStart(decimals + 1, '0') : String(abs);
  const wholeDigits = decimals > 0 ? digits.slice(0, -decimals) : digits;
  const fraction = decimals > 0 ? digits.slice(-decimals) : '';
  const whole = info.grouping === 'indian' ? groupIndian(wholeDigits) : groupWestern(wholeDigits);
  return { negative, symbol: info.symbol, whole, fraction };
}

// Plain string form, for places that cannot style parts (sentences, CSV).
export function formatMoney(minor: number, code: CurrencyCode): string {
  const p = moneyParts(minor, code);
  return `${p.negative ? '-' : ''}${p.symbol}${p.whole}${p.fraction ? '.' + p.fraction : ''}`;
}
