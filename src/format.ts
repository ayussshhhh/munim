// Formats a signed amount for display, e.g. -15 with '₹' -> "-₹15.00".
export function formatAmount(amount: number, symbol: string): string {
  const sign = amount < 0 ? '-' : amount > 0 ? '+' : '';
  return `${sign}${symbol}${Math.abs(amount).toFixed(2)}`;
}
