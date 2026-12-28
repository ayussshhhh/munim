import type { SplitMode } from './types';

// Split rules from PRD §4.4. One friend per paid expense: the split is between you and that friend.
// Every rule returns integer minor units that add up to the total exactly. Remainders go to you,
// the first participant, so the friend never pays a fraction of a unit more than their share.

export interface SplitInput {
  mode: SplitMode;
  totalMinor: number;
  friendPartMinor?: number; // unequal: the exact amount the friend owes
  yourShares?: number; // shares: your number of shares
  friendShares?: number; // shares: the friend's number of shares
  friendPercent?: number; // percent: the friend's percentage (0 to 100)
}

export interface SplitResult {
  yourShareMinor: number;
  friendShareMinor: number;
}

export class SplitError extends Error {}

export function computeSplit(input: SplitInput): SplitResult {
  const total = input.totalMinor;
  if (!Number.isInteger(total) || total <= 0) {
    throw new SplitError('The amount must be greater than zero.');
  }

  let friend: number;
  switch (input.mode) {
    case 'equal': {
      // Half to the friend, rounded down. You take the remainder cent.
      friend = Math.floor(total / 2);
      break;
    }
    case 'unequal': {
      const part = input.friendPartMinor;
      if (part === undefined || !Number.isInteger(part) || part < 0 || part > total) {
        throw new SplitError('The friend amount must be between zero and the total.');
      }
      friend = part;
      break;
    }
    case 'shares': {
      const ys = input.yourShares ?? 0;
      const fs = input.friendShares ?? 0;
      if (ys < 0 || fs < 0 || ys + fs === 0) {
        throw new SplitError('Enter shares for both sides.');
      }
      friend = Math.floor((total * fs) / (ys + fs));
      break;
    }
    case 'percent': {
      const pct = input.friendPercent;
      if (pct === undefined || pct < 0 || pct > 100) {
        throw new SplitError('The friend percentage must be between 0 and 100.');
      }
      friend = Math.floor((total * pct) / 100);
      break;
    }
  }

  return { yourShareMinor: total - friend, friendShareMinor: friend };
}
