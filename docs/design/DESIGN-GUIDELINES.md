# Munim design guidelines — "Ink & Lime"

Source of truth for the app's visual direction. Derived from two local reference screenshots (kept untracked in `reference/UI-refs/`). When a screen disagrees with this file, change the screen.

**What this defines is a design language — layout, typography, shape, components, motion — not a fixed palette.** Colors stay user-controlled through the existing Material You / accent-color picker and light/dark themes. Every component must read colors from the app's theme tokens and never hard-code hex values. "Ink & Lime" (section 2) is one stored palette preset, not the default.

## 1. Character

A precise, quiet **financial instrument**, not a friendly illustration-led app.

- **Dark first.** Near-black canvas, flat dark surfaces, one neon lime accent used sparingly.
- **Numbers are the hero.** Amounts are large, monospaced, tabular. Everything else steps back.
- **Dense but calm.** Small uppercase labels, thin dividers, generous vertical rhythm, no decoration.
- **Flat.** No drop shadows, no gradients on surfaces, no stock illustrations. Depth comes from 3 surface tones and 1px borders.
- **Accent = meaning.** Lime means *active, positive, primary action*. If everything is lime, nothing is.

## 2. Color tokens (the "Ink & Lime" preset)

These are the sampled reference values. They are an optional preset, not an override of the user's theme. Components should use *roles* (canvas, surface, accent, textSecondary, negative, ...) resolved from whichever theme is active.

| Token | Hex | Use |
|---|---|---|
| `canvas` | `#15171A` | Screen background, app bar |
| `surface` | `#202227` | Cards, list groups, bottom nav |
| `surfaceRaised` | `#24262C` | Rows inside a card, inputs, pressed cards |
| `chip` | `#2B2E34` | Tags, key press state, segmented-control track |
| `divider` | `#202326` | 1px lines between sections (on canvas) |
| `border` | `#2B2E34` | 1px outline on cards when on `surface` |
| `accent` | `#DDF769` | Primary button, active tab, positive amounts, key highlights |
| `accentOn` | `#15171A` | Text/icons on top of accent |
| `accentMuted` | `#464D34` | Toggle-on track, subtle accent fills |
| `accentTint` | `#33372E` | Positive chip background |
| `textPrimary` | `#F4F4F5` | Titles, amounts, row titles |
| `textSecondary` | `#8A8D94` | Section labels, captions, inactive icons |
| `textTertiary` | `#5C5F66` | Disabled, progress-bar track, placeholder |
| `negative` | `#FF6B5E` | Expense deltas, over-budget, destructive |
| `warning` | `#E8B04B` | Upcoming/overdue |

Rules
- Expenses are **white** in lists; only *income/positive deltas* get lime, and only *negative deltas/over-budget* get red. Don't color every expense red.
- Max one lime filled element per screen region (one primary button, one active tab).
- The same structure and component rules apply in light mode and with any accent color; only the role values change.

## 3. Typography

| Role | Font | Size / weight |
|---|---|---|
| Hero amount | Mono (JetBrains Mono) | 40–56 / 500 |
| Amount in rows & cards | Mono | 15–20 / 500, tabular |
| Screen/page title | Inter | 20 / 600 |
| Row title | Inter | 15–16 / 500 |
| Body / caption | Inter | 13 / 400, `textSecondary` |
| **Section label** | Inter or Mono | 12 / 500, UPPERCASE, letter-spacing +1.2, `textSecondary` |
| Tag / meta | Mono | 10–11, UPPERCASE, letter-spacing +0.6 |

- Currency symbol is smaller and lighter than the digits in hero amounts (e.g. `$` at 60% size). Decimals may be dimmed.
- Inter is the UI face. JetBrains Mono should be added to `assets/fonts/` (the bundled Inconsolata is a stopgap).

## 4. Shape, spacing, borders

- Spacing scale: 4 · 8 · 12 · 16 · 20 · 24 · 32. Screen horizontal padding **20**.
- Radius (Material 3 Expressive direction, current): cards and hero containers **24–28**, option tiles **24**, list tiles **16**, dialogs and sheets **28**, buttons/chips/selectors **full pill**, nav pill **28+**, FAB **20**. (The earlier 12/10/8 values from the first reference pass are superseded.)
- Surfaces are tonal fills from the active color scheme (secondaryContainer / surfaceVariant blends); avoid outlines unless needed for contrast.
- Borders: 1px `border` on cards. No shadows anywhere except the floating nav pill (very soft, 0.25 opacity black).
- Cards that group rows: one rounded container, rows separated by 1px `divider`, no per-row card.

## 5. Components

- **App bar:** left = small accent glyph + title (20/600); right = 1–2 ghost icon buttons (22px, `textSecondary`). 1px bottom divider. No elevation.
- **Section header:** uppercase label left, optional text action right (`+ Add` in lime, `View all ›` in `textSecondary`).
- **Hero block:** uppercase label → huge mono amount → small delta chip (`accentTint` bg, lime mono text, trend arrow).
- **Account cards:** `surface`, uppercase 10px label top-left, icon top-right, mono amount bottom. Horizontally scrollable, last card clipped to signal scroll.
- **List row (transaction):** title (Inter 15) + mono UPPERCASE tag below (`chip` bg, 4px radius) on the left; mono amount on the right. Income rows get a lime dot on the left edge and a lime amount. Date group headers are uppercase `textSecondary`.
- **Primary button:** full-width, `accent` fill, `accentOn` text 15/600, trailing arrow, radius 10, height 52. Secondary: `surfaceRaised` fill, white text. Ghost: text only.
- **Toggle:** off = `chip` track, grey knob; on = `accentMuted` track, lime knob.
- **Progress bar (budgets):** 4px, track `textTertiary`, fill light grey normally, **lime** for the focused/near-limit item, **red** "$X over budget" caption when exceeded.
- **Period selector:** `surfaceRaised` pill with chevron (e.g. "October 2024 ⌄").
- **Charts:** thin strokes (10–12px); accent for the main segment, white and grey for the rest; legend = small dot + mono UPPERCASE label + percent.
- **Keypad (amount entry):** 3×4 grid of flat cells with 1px dividers, large Inter digits, pressed cell = `chip`. Huge mono amount above, primary button pinned below.
- **Bottom navigation:** inactive = icon only in `textSecondary`; active shows its label in lime with a 2px lime underline. Munim keeps the **floating pill** (user decision), restyled: `surface` fill, 1px `border`, lime active label/underline, no indicator blob.
- **Icons:** outlined, 1.5px stroke, 22px.

## 6. Motion

Short and functional: 150–220 ms ease-out. One count-up on hero amounts. Page transitions: fade-through, no elastic curves (remove the elastic onboarding transition). Haptics on primary actions.

## 7. Onboarding direction

No illustrations. Black canvas, one idea per screen, top progress bar (2 segments), lime primary button pinned to the bottom.

1. **Welcome:** large `Munim` wordmark, one-line promise in `textSecondary`, a small animated mono number ticking up as the only visual. Button: `Get started →`.
2. **Budget setup:** label `MONTHLY BUDGET`, hero mono amount with the keypad below, start-date row as a `surfaceRaised` selector (`STARTS · Dec 1 ⌄`), `Continue →`.
3. *(hidden until cloud is enabled)* Sign-in in the same style.
4. Finish lands directly on Overview.

## 8. Screen map

| Munim page | Pattern |
|---|---|
| Home | Net-worth hero + 7-day trend line, horizontal account cards, recent list |
| Transactions | Filter row, date groups, tag rows |
| Budgets / Budget page | Total hero, per-category bars, top merchants |
| Goals / Loans | Cards + progress, same hero/label pattern |
| Friends (splits) | Ledger rows with lime/red balances |
| More / Settings | Grouped cards with uppercase section labels, chevrons, toggles |
| Add transaction | From/to selector rows, huge amount, keypad, bottom primary button |

## 9. Implementation plan

1. **Palette:** the default palette is set in the app's theme. The Ink & Lime values can be offered later as a selectable preset in appearance settings.
2. **Design-language foundation (current phase):** type system (Inter + a mono face for amounts, uppercase section labels), radii/spacing scale, flat surfaces with 1px borders, and the shared widgets below — all colored through theme roles.
3. **Shared widgets:** section label, tag chip, hero amount, primary button, card group, mono amount text; then migrate screens to them.
4. **Chrome:** app bar, floating pill nav, page transitions.
5. **Onboarding** rebuilt per section 7.
6. **Screens in order:** Home → Transactions → Add transaction → Budgets → More/Settings → Friends → rest.
7. Verify every phase on an Android device or emulator before moving on.

## 10. Do / Don't

- Do use mono for every currency amount; don't mix proportional digits into amounts.
- Do keep one lime element per region; don't tint whole cards lime.
- Do use uppercase labels for sections; don't use bold title-case headers inside screens.
- Do separate with 1px lines and tone; don't use shadows, gradients or illustrations.
