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

// Most friends one expense can be split with.
export const MAX_SPLIT_FRIENDS = 10;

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

// ---------- Several friends on one expense ----------

export interface MultiSplitInput {
  totalMinor: number;
  mode: SplitMode;
  // equal: weights are ignored; everyone pays the same.
  // shares: weights are share counts (yourWeight is your own count).
  // percent: weights are percentages of the total for each friend; yourWeight is ignored and you keep the rest.
  // unequal: each friend weight is the exact amount in minor units that friend owes; you keep the rest.
  yourWeight: number;
  friends: { friendId: string; weight: number }[];
}

export interface MultiSplitResult {
  yourShareMinor: number;
  shares: { friendId: string; shareMinor: number }[];
}

// Your share plus one share per friend, always adding up to totalMinor exactly. Each friend's share is rounded
// down, and every leftover minor unit stays with you, so no friend pays more than their exact share.
export function computeMultiSplit(input: MultiSplitInput): MultiSplitResult {
  const total = input.totalMinor;
  if (!Number.isInteger(total) || total <= 0) throw new SplitError('The amount must be greater than zero.');
  if (input.friends.length === 0) throw new SplitError('Pick at least one friend.');
  if (input.friends.length > MAX_SPLIT_FRIENDS) throw new SplitError(`A split can include up to ${MAX_SPLIT_FRIENDS} friends.`);
  const ids = new Set(input.friends.map((f) => f.friendId));
  if (ids.size !== input.friends.length) throw new SplitError('Each friend can appear only once.');

  let amounts: number[];
  switch (input.mode) {
    case 'equal': {
      const each = Math.floor(total / (input.friends.length + 1));
      amounts = input.friends.map(() => each);
      break;
    }
    case 'shares': {
      if (!Number.isFinite(input.yourWeight) || input.friends.some((f) => !Number.isFinite(f.weight))) throw new SplitError('Enter valid share numbers.');
      if (input.yourWeight < 0 || input.friends.some((f) => f.weight < 0)) throw new SplitError('Shares cannot be negative.');
      const sum = input.yourWeight + input.friends.reduce((s, f) => s + f.weight, 0);
      if (sum <= 0) throw new SplitError('Enter shares for at least one person.');
      amounts = input.friends.map((f) => Math.floor((total * f.weight) / sum));
      break;
    }
    case 'percent': {
      if (input.friends.some((f) => !Number.isFinite(f.weight))) throw new SplitError('Enter valid percentages.');
      if (input.friends.some((f) => f.weight < 0)) throw new SplitError('Percentages cannot be negative.');
      const pct = input.friends.reduce((s, f) => s + f.weight, 0);
      if (pct > 100) throw new SplitError('The friend percentages add up to more than 100.');
      amounts = input.friends.map((f) => Math.floor((total * f.weight) / 100));
      break;
    }
    case 'unequal': {
      if (input.friends.some((f) => !Number.isInteger(f.weight) || f.weight < 0)) {
        throw new SplitError('Each friend amount must be a whole number of minor units, zero or more.');
      }
      amounts = input.friends.map((f) => f.weight);
      break;
    }
  }

  // A friend with nothing to pay is not part of the split.
  if (amounts.some((a) => a <= 0)) throw new SplitError('Every friend in a split needs a share above zero.');
  const friendsTotal = amounts.reduce((s, a) => s + a, 0);
  if (friendsTotal > total) throw new SplitError('The friend amounts add up to more than the total.');
  return {
    yourShareMinor: total - friendsTotal,
    shares: input.friends.map((f, i) => ({ friendId: f.friendId, shareMinor: amounts[i] })),
  };
}

// What the screens pass in: one friend in the old shape, or several friends in the new one.
export type SplitSpec =
  | ({ friendId: string } & Omit<SplitInput, 'totalMinor'>)
  | { mode: SplitMode; yourWeight?: number; friends: { friendId: string; weight: number }[] };

// Turns either shape into a multi-friend input. A single friend gives exactly the same shares as computeSplit.
export function toMultiInput(spec: SplitSpec, totalMinor: number): MultiSplitInput {
  if ('friends' in spec) {
    return { totalMinor, mode: spec.mode, yourWeight: spec.yourWeight ?? 0, friends: spec.friends };
  }
  switch (spec.mode) {
    case 'unequal':
      return { totalMinor, mode: 'unequal', yourWeight: 0, friends: [{ friendId: spec.friendId, weight: spec.friendPartMinor ?? -1 }] };
    case 'shares':
      return { totalMinor, mode: 'shares', yourWeight: spec.yourShares ?? 0, friends: [{ friendId: spec.friendId, weight: spec.friendShares ?? 0 }] };
    case 'percent':
      return { totalMinor, mode: 'percent', yourWeight: 0, friends: [{ friendId: spec.friendId, weight: spec.friendPercent ?? -1 }] };
    default:
      return { totalMinor, mode: 'equal', yourWeight: 0, friends: [{ friendId: spec.friendId, weight: 0 }] };
  }
}

export function splitFromSpec(spec: SplitSpec, totalMinor: number): MultiSplitResult {
  return computeMultiSplit(toMultiInput(spec, totalMinor));
}
