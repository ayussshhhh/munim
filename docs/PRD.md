# Munim — Product Requirements Document (PRD)

Last updated: 2026-12-28
Scope: **what Munim must do** (features, rules, data meaning). Screen layout, navigation, and visual styling are defined separately and may change without changing this document.

---

## 1. Vision & USP

**Munim** is a local-first personal expense manager that also handles shared expenses with friends, in one ledger.

Core USP:
1. **One ledger for personal finance and friend splits.** Daily spending, budgets, accounts, and shared bills with friends live in the same database.
2. **Correct split accounting.** A split separates your true personal expense from what a friend owes you. Repayments are wallet movements, so income and spending totals stay accurate.
3. **Local-first and private.** All core features work offline on the device. Cloud sync and sign-in are optional and off by default.
4. **Complete expense manager baseline.** Munim covers the full feature set users expect from a budget tracker (accounts, budgets, goals, recurring bills, analytics, backup), so the split feature is an addition, not a trade-off.

---

## 2. Platforms & Stack

| Platform | Status | Notes |
| :--- | :--- | :--- |
| **Android** | Active (first release target) | Primary build and test target. |
| **iOS** | Planned | Same codebase; enabled after Android is stable. |
| **Web** | Planned | Same codebase, responsive layout; enabled after Android is stable. |

- **Stack:** React Native with Expo, TypeScript, and Expo SQLite for local storage.
- **Single codebase** for all platforms. Platform-specific code is allowed only where a feature needs it (for example, biometrics or notifications), and must not change the business rules in this PRD.
- **Business logic** (accounting, splits, budgets, balances) must be pure TypeScript with no UI imports, so it can be tested on its own.

---

## 3. Glossary

| Term | Meaning |
| :--- | :--- |
| **Account / Wallet** | A place money is held (cash, bank, card, savings). Has a currency and a balance. |
| **Transaction** | Any recorded money movement: expense, income, or transfer. |
| **Transfer** | Money moved between two of your own accounts. Not income and not spending. |
| **Category** | A label for spending or income (food, rent, salary). Can be custom, with an icon. |
| **Friend** | A person you split expenses with. Stored locally. |
| **Split** | A shared expense where you paid and others owe part of it. |
| **Personal share** | The part of a split that is your own expense. |
| **Receivable** | The part of a split a friend owes you. |
| **Repayment** | A friend paying back part of a receivable. A wallet movement. |
| **Advance** | Money you give a friend up front for a shared cost. A wallet movement. |
| **Budget** | A spending limit over a period, optionally per category. |
| **Goal** | A target amount towards a saving or purchase objective. |
| **Loan / Debt / Credit** | Money you borrowed (debt) or lent out (credit), tracked until settled. |

---

## 4. Feature Scope

### 4.1 Onboarding, Security & Profile
- First-run onboarding that sets the name, default currency, and first account.
- Biometric / device lock for the app.
- Profile page (opened from the top-left of Home) with access to all settings and More options. A profile picture can be set here later.
- Optional Google sign-in (roadmap, see §8). When enabled, the Google account photo is used as the profile picture.

### 4.2 Accounts, Wallets & Currencies
- Multiple accounts with balances, type, and currency.
- One primary (default) account.
- Transfers between accounts, including across currencies.
- Multi-currency display: the original amount and the converted amount to the selected account are both shown. Exchange rates are kept up to date.
- Switching the selected account or currency on Home converts all totals.
- Account details page with that account's transactions and balance history.

### 4.3 Transactions
- Create, edit, delete, search, and filter transactions. Filters cover date range, category, account, amount, and type.
- Transaction types:
  - **Expense** and **Income**.
  - **Transfer** between own accounts.
  - **Upcoming** (planned future payment, can be marked paid).
  - **Subscription** and **Repeating** (recurring, with a schedule).
  - **Borrowed** (debt) and **Lent** (credit), which can be marked settled or collected.
- Categories: default set plus custom categories with icons. Each category is marked as expense or income by default.
- Custom titles: when a title matches a previous transaction, its category is suggested or set automatically.
- Multi-select: long-press to select several transactions, then edit or delete them together.
- Transaction history per account and per category.

### 4.4 Friend Splits & Repayments (core differentiator)
- **Friends:** create and manage local friend profiles. Friends are not required to have the app.
- **Quick split:** from any expense, choose friends and split the amount.
- **Split modes:**
  - **Equally:** the total is divided evenly among the participants. Remainder cents go to the first participants.
  - **Unequally:** the user enters each participant's exact amount. The amounts must add up to the total.
  - **Shares / ratio:** each participant has a number of shares. Each one's amount is total × shares ÷ sum of shares.
  - **Percent:** each participant has a percentage, which must add up to 100.
- **One friend or several per paid expense.** The expense is recorded once, and each friend's share is a separate receivable tracked against that friend.
- **Accounting invariant:** a paid **₹100** expense with a **₹50** personal share records:
  - a **₹50 personal expense**, and
  - a **₹50 receivable** owed by the friend.
- **Repayments and advances** are wallet movements, never personal income and never personal spending.
- **Lifecycle rules:**
  - A repayment goes into the account you pick, in the expense's currency. A friend may pay into a different account than the one the expense was paid from, and the expense still counts as yours. A repayment can be partial or undone.
  - Deleting a split expense deletes its related advances and repayments.
  - Undo repayments before removing a split, removing a split, removing a friend who has repaid, or moving the expense date past a repayment.
  - Editing a split keeps repayment dates and balances. Changing the currency after a repayment is blocked.
- **Balances:** per friend and total, showing what each friend owes you and what you owe them.
- **Settle-up:** record a repayment by cash or by a bank transfer or UPI payment reference (the payment itself happens outside Munim).
- **Friend timeline:** a chat-style history of expenses, repayments, and advances with each friend.

### 4.5 Budgets
- Budgets over a period: monthly, weekly, daily, or a custom date range (for example, a one-time trip).
- Each budget can have category limits, and tracks spending against them.
- Transactions can be added to specific budgets, so a budget can focus on certain categories.
- Pinned budgets appear on Home.
- Past budgets are kept for history and comparison.

### 4.6 Goals, Objectives & Debts
- **Goals:** spending or saving targets with progress. Transactions can be linked to a goal.
- **Loans and debts:** track money borrowed and lent, with settled and outstanding amounts.
- **Upcoming and overdue:** a list of planned payments and collections due soon or overdue.

### 4.7 Home Dashboard
- **Header:** profile button (top-left, opens More), notifications button (top-right).
- **Net worth card:** a fixed dark card at the top of Home showing the total balance for the selected account and currency, with an add-transaction button.
- **Customizable sections:** the user can show, hide, and reorder sections, including:
  - wallet switcher and wallet list,
  - pinned budgets,
  - upcoming and overdue,
  - spending summary and graphs,
  - pie chart by category,
  - activity heatmap,
  - goals and debts,
  - recent transactions.
- Pull-to-refresh runs a sync (when cloud is enabled) and recalculates totals.

### 4.8 Analytics & Insights
- Spending and income totals per period, and cash-flow summaries.
- Category breakdown (pie chart) and trend graphs over time.
- Daily activity heatmap.
- Net-worth history.
- Spending insights: highest category, change against the previous period.

### 4.9 Notifications & Reminders
- Notifications for budget limits, upcoming and overdue transactions, due dates, and friend repayments.
- A notifications page lists sent notifications.
- A notifications settings page controls each type.

### 4.10 Settings, Preferences & Customization
- Language, default currency, date and number formats.
- Theme: light, dark, and a **pure black** dark mode (default). Accent colour is user-selectable, and can follow the system where supported.
- Customizable bottom navigation: the user can choose which shortcuts appear.
- Home layout options (see §4.7).

### 4.11 Backup, Import & Export
- **Full backup and restore** of the database. Preserves accounts, transactions, friends, and split relationships.
- **CSV import and export** for tabular transaction data. Does not preserve friend or split links (by design).
- **Google Sheets import** (roadmap).

### 4.12 Automation (roadmap)
- Create a transaction from a link with pre-filled fields (app links).
- Automatic transaction import from bank SMS or email. Deferred because it needs careful privacy design.

---

## 5. Accounting Invariants

These rules apply to every change to transaction, split, budget, or balance logic.

1. Money moves are recorded once and never double counted.
2. A split's personal share is an expense. The friend's part is a receivable, not an expense.
3. Advances and repayments are wallet movements. They never change income or spending totals.
4. Transfers between own accounts do not change income, spending, or net worth.
5. Net worth = sum of account balances, converted to the selected currency at the current rate.
6. Money values use the account's currency precision (two decimals for most currencies).
7. Rounding of split amounts follows §4.4. Totals must match the original amount exactly.

---

## 6. Data Entities (conceptual)

- Account, Transaction (with type), Category, Budget, Goal, Debt (loan or credit), Friend, Split, Repayment, Advance, Notification, Settings.

Physical storage and schema design are decided in the architecture document, not here.

---

## 7. Non-Goals (for now)

- No mandatory cloud account or server.
- No payment processing inside the app. Settle-up records the payment; the payment happens outside Munim.
- No investment portfolio tracking (only a placeholder).
- No public release or store listing until the Android feature set is stable.

---

## 8. Roadmap

- Google sign-in and optional cloud sync (requires Munim's own backend and credentials).
- Profile picture: upload, and use the Google photo when signed in.
- iOS and Web enabled.
- Google Sheets import.
- Automatic transaction import (SMS or email), with privacy design.
- Weekly review and payday allowance workflows.
- Investment tracking and portfolio analytics.
- Public release: final package ID, store metadata, and translation review.
