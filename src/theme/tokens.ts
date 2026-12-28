// Design tokens from docs/design/DESIGN-DIRECTION.md. Keep values in sync with that file.
export const colors = {
  canvas: '#000000',
  surface: '#111113',
  control: '#1C1C1E',
  selected: '#2C2C2E',
  hairline: '#26262A',
  handle: '#3A3A3C',
  lightSurface: '#FFFFFF',
  lightMuted: '#F2F2F4',
  lightText: '#6B6B70',
  textPrimary: '#FFFFFF',
  textSecondary: '#8E8E93',
  textOnLight: '#000000',
  accentAi: '#7C5CFF',
  glow: '#3B2A8A',
  moneyIn: '#4ADE80',
  moneyOut: '#FF5A5F',
} as const;

export const space = {
  screen: 20,
  tap: 44,
} as const;

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export const currencies: { code: CurrencyCode; symbol: string }[] = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
];

export function currencySymbol(code: CurrencyCode): string {
  return currencies.find((c) => c.code === code)?.symbol ?? code;
}

export function ordinal(day: number): string {
  if (day % 10 === 1 && day !== 11) return `${day}st`;
  if (day % 10 === 2 && day !== 12) return `${day}nd`;
  if (day % 10 === 3 && day !== 13) return `${day}rd`;
  return `${day}th`;
}
