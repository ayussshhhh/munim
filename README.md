<div align="center">

<img src="assets/icon/Master/option-d-coin-character.png" alt="Munim" width="112" />

# Munim

### Personal finance &amp; expense manager · *मुनीम*

A calm, local-first personal finance app built with React Native and Expo to track your money, budgets, and credit card spends—with clean friend and family splits built right into the same place.

<p>
  <img src="https://img.shields.io/badge/Platform-Android%20(iOS%20%26%20Web%20planned)-163C36?style=for-the-badge" alt="Platform Android" />
  <img src="https://img.shields.io/badge/Stack-React%20Native%20%26%20Expo-5B3FD9?style=for-the-badge" alt="React Native and Expo" />
  <img src="https://img.shields.io/badge/Privacy-Offline%20First-202020?style=for-the-badge" alt="Offline First" />
  <img src="https://img.shields.io/badge/Version-v0.1.0-343434?style=for-the-badge" alt="Version 0.1.0" />
</p>

<p>
  <a href="https://github.com/ayussshhhh/munim/releases/latest"><strong>Download Android App (v0.1.0)</strong></a>
  &nbsp;·&nbsp;
  <a href="docs/PRD.md"><strong>Product Spec</strong></a>
  &nbsp;·&nbsp;
  <a href="docs/design/DESIGN-GUIDELINES.md"><strong>Design Guidelines</strong></a>
  &nbsp;·&nbsp;
  <a href="LICENSE"><strong>License (PolyForm Noncommercial 1.0.0)</strong></a>
</p>

</div>

---

## Why Munim?

Managing everyday money usually ends up fragmented across too many tools:

- **Expense trackers** log your spending, but break down the moment you pay for a group dinner or split a bill with family.
- **Split-only apps** track IOUs, while leaving your real monthly budgets and credit card totals out of sync.
- **Cloud-first finance apps** push sign-ins, ads, and subscriptions before you even log your first transaction.

**Munim** brings everything finance into one fast, offline-first app. Track your wallets, budgets, and card spends daily—and split shared expenses with friends and family right where you record them, without distorting your personal numbers.

---

## What You Can Do

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>💸 Track Every Expense &amp; Card Spend</h3>
      <p>Log daily spending, income, and credit card transactions in seconds—stored locally on your device with no forced sign-in.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🤝 Built-In Friend &amp; Family Splits</h3>
      <p>Split any paid expense equally or by custom share. Your personal share counts as spending; what others owe is tracked cleanly alongside it.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📊 Budgets &amp; Activity Feed</h3>
      <p>Set up your spending baseline during onboarding and review your recent activity, balances, and budgets in one structured view.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🎨 Dark-First, Calm Interface</h3>
      <p>Built from the ground up with React Native, Expo, and TypeScript—featuring clean typography, dark surfaces, and focused navigation.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ Private &amp; Offline by Default</h3>
      <p>Cloud sync, sign-in, and backend services are off by default. Your financial records never leave your phone.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🧠 Designed for Clarity</h3>
      <p>Separates personal spending from friend receivables and repayments so your monthly totals and budgets stay honest.</p>
    </td>
  </tr>
</table>

---

## How Munim Keeps Your Numbers Honest

When you pay for a shared expense, Munim separates *what you spent* from *what your friend or family member owes you*, so your budgets and spending insights stay accurate:

```mermaid
flowchart LR
    E["🧾 Paid Expense (₹100)"] --> P["👤 Your Share (₹50) → Personal Expense"]
    E --> F["🤝 Friend Share (₹50) → Receivable"]
    F --> R["💵 Repayment (₹50) → Wallet Movement (Not Income)"]
```

| Concept | How Munim handles it | Why it matters |
| --- | --- | --- |
| **Personal Share** | Recorded as your actual expense | Monthly budgets and card spend totals stay true. |
| **Friend Receivable** | Tracked per friend in the original wallet &amp; currency | Supports partial repayments and undo without altering past months. |
| **Local-First Core** | Business logic kept independent of UI | Easy to test, verify, and expand across Android, iOS, and Web. |

---

## Where It's Heading

- **Investment Analysis:** Track and analyze your investments alongside daily spending and budgets.
- **Structured Sharing &amp; Recording:** Share clean, structured expense and split summaries directly from the app.
- **Android Release &amp; UI Polish:** Iterating on the core Android experience and design system first.
- **Web &amp; iOS:** Expanding the same local-first logic and UI to Web and iOS after the Android release settles.

---

<div align="center">
  <sub>Built with care by Ayush Singhania · <a href="docs/PRD.md">Product Spec</a> · <a href="docs/design/DESIGN-GUIDELINES.md">Design Guidelines</a></sub>
</div>
