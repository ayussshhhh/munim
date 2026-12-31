import type { PlannedStatus } from './types';

type TxAmounts = { amountMinor: number; currency: string; origAmountMinor?: number | null; origCurrency?: string | null };

export function amountInCurrency(tx: TxAmounts, cur: string): number | null {
  if (tx.currency === cur) return tx.amountMinor;
  if (tx.origCurrency === cur && tx.origAmountMinor != null) return tx.origAmountMinor;
  return null;
}

export function billProgress(item: { amountMinor: number; status: PlannedStatus; paidMinor: number }): {
  paidMinor: number;
  remainingMinor: number;
  state: 'open' | 'partly_paid' | 'paid' | 'skipped';
} {
  if (item.status === 'posted') return { paidMinor: item.paidMinor, remainingMinor: 0, state: 'paid' };
  if (item.status === 'skipped') return { paidMinor: item.paidMinor, remainingMinor: 0, state: 'skipped' };
  const remainingMinor = Math.max(0, item.amountMinor - item.paidMinor);
  const state = item.paidMinor > 0 && remainingMinor > 0 ? 'partly_paid' : 'open';
  return { paidMinor: item.paidMinor, remainingMinor, state };
}

export function validatePayment(
  item: { type: string; amountMinor: number; currency: string; paidMinor: number; status: string },
  tx: { type: string } & TxAmounts,
  appliedMinor: number,
): string | null {
  if (item.status !== 'planned') return 'This bill is closed.';
  if (tx.type !== item.type) return 'This transaction is not the same type as the bill.';
  if (!Number.isInteger(appliedMinor) || appliedMinor <= 0) return 'Enter an amount greater than zero.';
  if (appliedMinor > item.amountMinor - item.paidMinor) return 'More than the amount left on this bill.';
  const available = amountInCurrency(tx, item.currency);
  if (available === null) return "This transaction is not in the bill's currency.";
  if (appliedMinor > available) return 'More than this transaction amount.';
  return null;
}

export function afterPayment(remainingMinor: number, appliedMinor: number): 'planned' | 'posted' {
  return appliedMinor >= remainingMinor ? 'posted' : 'planned';
}
