# Munim design language

The single place to start from. It records the idea, the rules, every decision made so far, what is still open, and where each file lives. Update it whenever a decision changes. The earlier notes in `docs/design/` (guidelines and direction) are still valid and linked below.

## 1. The idea

Munim is a local-first personal finance app with friend splits. It should feel like a precise, quiet financial instrument: numbers are the hero, the chrome steps back, and the one bright accent means "active, positive, or the main action".

- **Home is about the whole picture.** The net worth is the first thing you see, written as a sentence with the number inline, followed by the actions you use most.
- **Transactions are one flow.** Accounts and payments live under one segmented control. A row opens its own full screen, so there is never a split layout to read.
- **Grow and People are the second and third layer.** Investments and import/export sit on one page. Splits live inside People, because both are about other people's money.
- **Settings are complete.** Theme, currency, security, data, and the AI key (locked until one is set) all live there.

## 2. Principles

1. **Tokens only.** Every color, size, radius, and space comes from a named token (see `prototype/tokens.css`). No raw hex in screens.
2. **One accent.** Lime (`--accent`) marks positive amounts, the active tab, and one primary action per region. If everything is lime, nothing is.
3. **Flat by default.** Rows are separated by 1px dividers. Cards and pills are used only for grouping a metric block, not around list rows.
4. **Glass only on floating things.** The nav pill, the round arrow above it, and the net worth sheet edge. Text sits on near-solid backing. Glass works on Android through backdrop blur with a translucent fill.
5. **Motion stops at rest.** No spinners, shimmer, pulsing, or count-up numbers. Changed figures dissolve over 200 ms. Things that change place travel to their destination.
6. **8-point grid.** Spacing values are 8, 16, 24, 32 (4 only for icon gaps). Every screen uses one 24 px horizontal inset.
7. **Five page templates only.** List, Detail, Form, Settings, Metrics. A new screen picks one.
8. **Money is never a float.** Amounts are shown in mono with tabular figures; the currency symbol and decimals are smaller and dimmed. Storage rules live in `docs/PRD.md`.

## 3. Tokens (summary, full values in `prototype/tokens.css`)

| Role | Dark | Black (AMOLED) | Light |
|---|---|---|---|
| Canvas | #15171A | #000000 | #F5F5F2 |
| Surface | #202227 | #0E0F12 | #FFFFFF |
| Raised | #24262C | #16181C | #F0F0EC |
| Accent (lime) | #DDF769 | #DDF769 | #3E5A00 |
| Text | #F4F4F5 | #F4F4F5 | #15171A |
| Text secondary | #8A8D94 | #8A8D94 | #67675F |
| Negative | #FF6B5E | #FF6B5E | #C2412D |

- **Type scale (size / line):** micro 11/16, caption 13/18, label 14/20, body 15/22, row 16/22, title 20/26, heading 24/30, figure 32/38, display 48/52 (net worth only).
- **Fonts:** Inter for words, JetBrains Mono for every amount. Neither is bundled yet; both fall back to system fonts.
- **Radius:** 8, 12, 16, 24, sheet 32, pill.
- **Spacing:** 4 (icon gaps only), 8, 16, 24 (screen inset), 32, 40, 48 (touch target).

## 4. Components

- **Title bar (PageBar):** optional back arrow, title, optional subline, one primary action on the right.
- **Headline:** one sentence with the figure inline, for example "Your net worth is $2,650.32, up 14.5% since last month." A period chip (30D / 60D / 90D / 1Y) sits on its own row beneath it.
- **Actions row:** three equal 48 px pills (Add, Send, Scan) with 8 px gaps.
- **Section label:** uppercase, 11 px, 1.2 px tracking, secondary color. Used on lists and settings groups. Kept after review.
- **Divider row:** 64 px minimum, 1 px divider between rows, mono amounts on the right.
- **Account card:** surface, radius 16, 168 px wide, horizontal scroll on the 24 px inset.
- **Net worth sheet:** solid canvas panel, 32 px bottom radius, 1 px bottom border. Slides down over Home. Closes with the arrow, the grab handle, or an upward drag.
- **Floating nav:** four icon-only items (Home, Transactions, Grow, People). A glass lens slides 300 ms to the tapped item and retargets if tapped mid-slide. The selected icon turns lime. Labels are not shown.
- **Segmented control:** pill track, indicator slides 240 ms.
- **Score badge:** O (owes you), I (in progress), E (even), used in People.
- **Locked action:** dimmed button with a lock icon, plus one caption that appears when tapped.

## 5. Screens (current prototype, `prototype/index.html`)

1. **Onboarding:** three slides, then a goal grid (2 columns, Next enables at 3 picks). Reached from Settings > Replay intro.
2. **Home:** headline, actions, Accounts cards, Recent divider list with "See all". The round arrow above the nav opens the net worth sheet.
3. **Net worth sheet:** figure, delta, period chips, lime line chart with a scrub tooltip, account breakdown.
4. **Transactions:** Accounts / Payments control, search, filter chips, sticky day groups, long-press multi-select, full-screen detail with Settle for splits.
5. **Add transaction:** Expense / Income control, large mono amount, number pad with a + and − calculator row, category, title, date, wallet, sticky Save.
6. **Grow:** portfolio total with delta, holdings with draw-in sparklines, goal rows, import/export block.
7. **People:** People | Splits control. Splits shows lime and red totals and a ledger with Settle. People shows the O / I / E legend, contacts, a permission sheet, and a person detail with a locked reminder.
8. **Settings:** Appearance (Light / Dark / Black), Currency (USD, EUR, GBP, INR, JPY, AUD; INR uses Indian digit grouping), Notifications, Security, Data, Integrations (AI key, locked until set), Language, Replay intro.

Earlier single-file drafts are archived in `versions/`.

## 6. Backend entities implied by the screens

These are a starting point for the schema. Confirm them against `docs/PRD.md` before building.

- **Account:** id, name, type (bank, card, cash, investment), currency, last4, opening balance. Balance is derived from transactions, not stored.
- **Transaction:** id, account id, direction (in or out), amount in minor units, currency, category id, title, note, date, split flag.
- **Category:** id, name, icon, parent id.
- **Person (contact):** id, name, initials, optional device contact reference, score (O / I / E, derived).
- **Split / settlement:** id, person id, transaction id, amount owed or owing, status (open or settled), settled date.
- **Goal:** id, name, target, saved, due date.
- **Holding:** id, name, symbol, quantity, cost basis, value history.
- **Net worth snapshot:** date, value. Used for the sheet chart.
- **Currency:** code, symbol, decimal places, grouping style.
- **Settings:** theme, accent, currency, PIN and biometric flags, notification flags, AI provider and a reference to its key (never the key itself).

## 7. Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-27 | Ink & Lime palette, dark first | Matches the guideline; lime reserved for meaning |
| 2026-12-28 | Five page templates | Keeps screens consistent |
| 2026-12-28 | Net worth sheet drops from the top, solid canvas panel | Matches the approved reference layout |
| 2026-12-28 | Four nav items, icon-only, with a sliding glass lens | Labels overflowed the pill |
| 2026-12-28 | Splits moved inside People | Both are about other people's money |
| 2026-12-28 | Wide side-by-side Transactions panel removed | Hard to follow; one flow instead |
| 2026-12-28 | Uppercase section labels kept | Approved after review |
| 2026-12-28 | Three themes: Light, Dark, Black (AMOLED) | Black gives a true AMOLED option |
| 2026-12-28 | Android glass uses blur with a translucent fill | Android is the active target |
| 2026-12-28 | Currency picker includes INR with Indian grouping | Requested |
| 2026-12-28 | Glass allowed on floating surfaces only | Keeps the flat rule for lists and figures |

## 8. Open questions

- Should a pure-black theme also replace the default dark theme on first launch? (Currently Dark is default.)
- Confirm the currency list: is AUD needed, or should more currencies be added?
- Should the app store the first sample accounts in the onboarding, or start empty?

## 9. Where things live

- `design/prototype/index.html`: the editable prototype. Copy approved OpenDesign output here.
- `design/prototype/tokens.css`: the token source that code will mirror.
- `design/versions/`: dated snapshots, plus `od-history/` with every OpenDesign version from the first round.
- `design/references/`: the reference screenshots the design was built from (numbered as received; not yet catalogued).
- `design/feedback/FEEDBACK-LOG.md`: each review round, what was asked, what changed.
- `assets/brand/`: logo files (`munim-app-icon.svg`, `munim-mark.svg`, `munim-mark-light.svg`).
- `docs/PRD.md`: product scope and accounting rules. Read before any backend work.
- `docs/design/DESIGN-GUIDELINES.md` and `DESIGN-DIRECTION.md`: earlier design notes.
- `AGENTS.md`: project rules for every AI agent working in this repo.

## 10. How to continue

1. Generate or refine in OpenDesign.
2. Copy the approved `index.html` to `design/prototype/index.html`.
3. Save a dated copy in `design/versions/`.
4. Add a feedback entry in `design/feedback/FEEDBACK-LOG.md`.
5. Update the decisions log and the screen list above.
6. Only then start code or backend work, using this file and `prototype/tokens.css` as the reference.
