<div align="center">

<img src="assets/icon/Master/munim-logo-face.png" alt="Munim" width="112" />

# Munim

### Personal finance, unified from first principles · *मुनीम*

A calm, local-first personal finance application built with React Native and Expo—bringing together expenses, cards, investments, insurance, upcoming subscriptions, payment apps, and friend splits in one private, automated workspace.

<p>
  <img src="https://img.shields.io/badge/Platform-Android%20(iOS%20%26%20Web%20planned)-163C36?style=for-the-badge" alt="Platform Android" />
  <img src="https://img.shields.io/badge/Stack-React%20Native%20%26%20Expo-5B3FD9?style=for-the-badge" alt="React Native and Expo" />
  <img src="https://img.shields.io/badge/Privacy-Offline%20First-202020?style=for-the-badge" alt="Offline First" />
  <img src="https://img.shields.io/badge/Version-v0.2.0-343434?style=for-the-badge" alt="Version 0.2.0" />
</p>

<p>
  <a href="https://github.com/ayussshhhh/munim/releases/latest"><strong>Download Android App (v0.2.0)</strong></a>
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

Your financial life is usually scattered across half a dozen disconnected apps:

- **Expense &amp; card trackers** log daily spends, while ignoring investments, insurance renewals, and upcoming subscriptions.
- **Payment apps &amp; split tools** track who owes whom, while leaving your real budgets, net worth, and recurring outflows fragmented.
- **Cloud-first finance platforms** lock your most sensitive data behind forced sign-ins, ads, and rigid workflows.

**Munim** unifies everything finance into one protected, local-first application—designed from first principles so every rupee you spend, invest, insure, subscribe to, or split stays coherent and under your control.

---

## Everything in One Place

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>💳 Expenses, Cards &amp; Multi-Currency</h3>
      <p>Track everyday spending, credit card usage, and payouts across payment apps and currencies with FX support—in seconds, with zero clutter.</p>
    </td>
    <td width="50%" valign="top">
      <h3>📈 Investments &amp; Grow Holdings</h3>
      <p>Track holdings and all kinds of investments alongside daily cashflow and budgets so your full financial picture lives in one place.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ Budgets, Upcoming Bills &amp; Plan</h3>
      <p>Set category budgets and stay ahead of insurance renewals, subscriptions, and upcoming bills on a dedicated plan calendar.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🤝 Friend, Family &amp; Group Splits</h3>
      <p>Split any paid expense cleanly with individuals or groups. Your personal share counts as spending; receivables stay separate.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ AI Assistant, Voice &amp; CSV Import</h3>
      <p>Ask topic-aware questions with Munim AI, parse expenses by voice, import bank CSVs, and keep full local backups—all off-cloud by default.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🔒 App Lock &amp; First-Principles UI</h3>
      <p>Protected by on-device app lock, paired with a modern dark-first interface engineered for instant scannability and zero noise.</p>
    </td>
  </tr>
</table>

---

## First-Principles Architecture

Munim is structured around a clean separation between **what you own/commit** and **what you only fronted**, so your visual hierarchy and numbers stay honest at every level:

```mermaid
flowchart LR
    U["🏦 Unified Inputs\nExpenses · Cards · Investments\nInsurance · Subscriptions · Payment Apps"] --> C["⚙️ Local-First Core\nAutomated Rules & Split Accounting"]
    C --> P["👤 Personal Net & Cashflow\nTrue Spending · Budgets · Portfolio"]
    C --> S["🤝 Friend Receivables\nTracked Separately · Never Distorts Spend"]
    P --> V["✨ Modern Visual Hierarchy\nProtected · Fast · On-Device"]
    S --> V
```

| Principle | How Munim enforces it | Why it matters |
| --- | --- | --- |
| **Single Source of Truth** | Cards, subscriptions, insurance, investments, and splits share one model | No reconciling five different apps to know where you stand. |
| **Honest Accounting** | Friend shares and repayments never inflate personal spend or income | Budgets, card totals, and net worth stay mathematically accurate. |
| **Protected by Design** | Business logic is isolated from UI and runs locally on-device | Fast, private, and ready to scale across Android, iOS, and Web. |

---

## Where It's Heading

- **Automated Workflows &amp; Sharing:** Smarter automation for recurring bills, payment apps, and structured expense/split sharing.
- **Deeper Investment &amp; Insurance Insights:** Richer portfolio analytics and renewal forecasting across asset classes.
- **Android Polish &amp; v0.1.1+:** Iterating rapidly on the core Android build and modern design system.
- **Web &amp; iOS:** Expanding the same local-first engine and interface to Web and iOS after the Android release settles.

---

<div align="center">
  <sub>Built with care by Ayush Singhania · <a href="docs/PRD.md">Product Spec</a> · <a href="docs/design/DESIGN-GUIDELINES.md">Design Guidelines</a></sub>
</div>
