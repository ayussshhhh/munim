// Domain types. Pure TypeScript: no UI or storage imports (see PRD §2).
// Money is always an integer in the currency's minor units (paise, cents, yen).

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'AUD';

export type TransactionType = 'expense' | 'income' | 'transfer';

export type CategoryKind = 'expense' | 'income';

export type SplitMode = 'equal' | 'unequal' | 'shares' | 'percent';

export type RepaymentMethod = 'cash' | 'bank' | 'upi';

export interface Account {
  id: string;
  name: string;
  currency: CurrencyCode;
  openingMinor: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  parentId: string | null; // set for a sub-category
}

export interface Friend {
  id: string;
  name: string;
  phone: string; // optional, digits with country code, used for WhatsApp reminders
  upiId: string; // optional, used to pay or request money through UPI apps
  createdAt: string;
}

// Money you paid back to a friend from one of your accounts. Reduces what you owe them.
export interface FriendPayment {
  id: string;
  friendId: string;
  accountId: string;
  amountMinor: number;
  occurredOn: string;
  note: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  // Full amount that left or entered the wallet (always positive).
  amountMinor: number;
  currency: CurrencyCode;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  title: string;
  note: string;
  occurredOn: string; // YYYY-MM-DD in local time
  occurredTime: string; // HH:MM in local time
  // Your own expense for this transaction. Equals amountMinor unless it is a split.
  personalMinor: number;
  // Set when a friend paid for this expense. Your wallet was not debited; you owe that friend instead.
  paidByFriendId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Split {
  id: string;
  transactionId: string;
  friendId: string;
  mode: SplitMode;
  yourShareMinor: number;
  friendShareMinor: number; // the receivable: what the friend owes you
  createdAt: string;
}

export interface Repayment {
  id: string;
  splitId: string;
  accountId: string;
  amountMinor: number;
  method: RepaymentMethod;
  reference: string;
  occurredOn: string;
  createdAt: string;
}

export interface Settings {
  name: string;
  currency: CurrencyCode;
  theme: 'light' | 'dark' | 'black';
  onboarded: boolean;
  // 'emoji:🙂' or 'photo:<file uri>'. Empty means initials.
  avatar: string;
  // Whether net worth includes the investment (sample) portfolio value.
  includeInvestments: boolean;
}
