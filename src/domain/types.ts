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
  archived: boolean; // hidden from pickers; balance and history are kept
  excludeFromTotal: boolean; // left out of net worth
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
export type FriendPaymentDirection = 'paid_back' | 'lent' | 'borrowed';

export interface FriendPayment {
  id: string;
  friendId: string;
  accountId: string;
  amountMinor: number;
  direction: FriendPaymentDirection;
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
  // Foreign-currency purchase: the amount as charged (origCurrency) and the rate used to get amountMinor.
  origAmountMinor?: number | null;
  origCurrency?: string | null;
  fxRate?: number | null;
  fxRateOn?: string | null;
  fxSource?: 'reference' | 'manual' | null;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  createdAt: string;
}

export interface TransactionTag {
  transactionId: string;
  tagId: string;
}

export type BudgetCadence = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom' | 'once';

export type BudgetFilterMode = 'all' | 'include' | 'exclude';

export interface Budget {
  id: string;
  name: string;
  cadence: BudgetCadence;
  customDays: number | null;
  anchorOn: string; // YYYY-MM-DD, first day of the first period
  endOn: string | null; // YYYY-MM-DD, used by 'once' budgets
  limitMinor: number;
  filterMode: BudgetFilterMode;
  categories: { categoryId: string; limitMinor: number | null }[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PlannedStatus = 'planned' | 'posted' | 'skipped';

export type PlannedRepeat = 'none' | 'weekly' | 'monthly' | 'yearly';

export interface PlannedItem {
  id: string;
  type: TransactionType;
  amountMinor: number;
  currency: CurrencyCode;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  title: string;
  note: string;
  dueOn: string; // YYYY-MM-DD
  status: PlannedStatus;
  postedOn: string | null;
  postedTxId: string | null; // legacy: no longer written after v16 (see bill_payments)
  paidMinor: number; // sum of applied payments, in the bill's currency (default 0)
  paymentTxIds: string[]; // transactions paying this bill (default [])
  linkedTxIds: string[]; // the subset linked (not posted) to this bill
  remind: boolean | null; // null = follow the app default
  remindDays: number | null; // days before due; null = follow the app default
  paidByFriendId: string | null;
  repeatEvery: PlannedRepeat;
  repeatDay: number | null; // day of month the series lands on
  repeatUntil: string | null; // YYYY-MM-DD, optional end of the series
  repeatPaused: boolean;
  seriesId: string | null;
  matchTagId: string | null; // extra rule for bill matching: a linked transaction must carry this tag
  linkMode: 'auto' | 'manual' | null; // set when the item is linked to an existing transaction (or opted out after unlinking)
  createdAt: string;
  updatedAt: string;
}

// One friend's share of a split expense (a row of split_shares). An expense split with three friends gives three
// of these. yourShareMinor is per transaction and is repeated on every share row: never sum it across rows (read
// shares[0] or tx.personalMinor). id is the share id, which repayments point at.
export interface Split {
  id: string;
  headerId: string; // the splits row that owns this share
  transactionId: string;
  friendId: string;
  mode: SplitMode;
  yourShareMinor: number;
  friendShareMinor: number; // the receivable: what the friend owes you
  createdAt: string;
}

// The split a planned item will carry when it is posted. Not read by any balance until then.
export interface PlannedSplit {
  id: string;
  headerId: string;
  plannedId: string;
  friendId: string;
  mode: SplitMode;
  yourShareMinor: number;
  friendShareMinor: number;
  createdAt: string;
}

// A named set of friends (for example "Trip") that can be picked as the split set of an expense.
export interface FriendGroup {
  id: string;
  name: string;
  friendIds: string[];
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

export type HomeSectionKey = 'netWorth' | 'budgets' | 'upcoming' | 'owed' | 'month' | 'accounts' | 'recent';

export interface HomeSection {
  key: HomeSectionKey;
  visible: boolean;
}

// 'today' posts with today's date. 'due' posts with the due date, or today if the due date is later.
export type PostOn = 'today' | 'due';

export interface Settings {
  name: string;
  currency: CurrencyCode;
  theme: 'light' | 'dark' | 'black' | 'system';
  onboarded: boolean;
  // 'emoji:🙂' or 'photo:<file uri>'. Empty means initials.
  avatar: string;
  // Whether net worth includes the investment (sample) portfolio value.
  includeInvestments: boolean;
  homeSections: HomeSection[];
  postOn: PostOn;
  // Name and import time of the uploaded holdings sheet. Both empty when nothing is uploaded.
  holdingsFile: string;
  holdingsImportedAt: string;
  // URI of the folder the owner picked for backups and CSV files. Empty until chosen.
  backupDir: string;
  // Experimental Gemini assistant. The full API key is never part of Settings.
  aiEnabled: boolean;
  aiDetail: 'totals' | 'names';
  aiProvider: 'gemini' | 'anthropic' | 'openai' | 'mistral' | 'groq' | 'openrouter' | 'deepseek' | 'xai' | 'custom';
  aiBaseUrl: string; // custom provider only
  aiModel: string; // chosen model id; empty until picked
  // Last four characters of each saved key, by provider. A missing entry means no key is saved.
  aiKeyLast4: Partial<Record<'gemini' | 'anthropic' | 'openai' | 'mistral' | 'groq' | 'openrouter' | 'deepseek' | 'xai' | 'custom', string>>;
  // Native reminders for planned items, and the biometric app lock. Both are device settings.
  remindersEnabled: boolean;
  reminderDays: number; // days before the due date; 0 means on the day
  appLock: boolean;
}
