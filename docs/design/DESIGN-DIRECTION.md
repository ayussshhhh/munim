# Munim — Design Direction

Source of truth for how Munim looks and moves. Based on the approved reference screens (dark wallet, AI chat, and activity). When a screen disagrees with this file, change the screen. This file describes the look only; it does not change any product rules in [docs/PRD.md](../PRD.md).

## 1. Character

- **Black-first.** The canvas is pure black. Content sits on near-black cards, with hairline borders instead of shadows.
- **Quiet and high-contrast.** White type on black, grey for secondary text. Colour appears only for meaning (money in, money out) and for the AI accent.
- **Large numbers, small chrome.** Amounts are the hero. Controls are small, round, and thin-lined.
- **Floating controls.** The navigation is a compact floating pill, not a full-width bar.

## 2. Colour

| Token | Hex | Use |
| :--- | :--- | :--- |
| `bg.canvas` | `#000000` | App background, hero card |
| `bg.surface` | `#111113` | Cards and list rows |
| `bg.control` | `#1C1C1E` | Icon buttons, chips, nav pill |
| `bg.selected` | `#2C2C2E` | Selected nav item, pressed states |
| `border.hairline` | `#26262A` | 1px card and divider borders |
| `text.primary` | `#FFFFFF` | Titles, amounts |
| `text.secondary` | `#8E8E93` | Labels, dates, metadata |
| `text.onLight` | `#000000` | Text on white surfaces (light mode) |
| `accent.ai` | `#7C5CFF` | AI glow, AI button, focus rings |
| `accent.glow` | `#3B2A8A` | Second stop of AI gradients |
| `money.in` | `#4ADE80` | Income and repayments received |
| `money.out` | `#FF5A5F` | Expenses and repayments made |

Rules:
- Surfaces and text use only the tokens above. Do not hard-code other greys.
- Light mode, if enabled later, is a white canvas with black hero cards. Keep the same tokens with inverted surfaces.
- The accent colour (section 2 of the Settings) can change `accent.ai` later. Black stays fixed.

## 3. Typography

- **Family:** Inter. Use the system font until Inter is bundled.
- **Hero amount:** 56 px, weight 500, tight tracking. Currency symbol at 60% size and `text.secondary`.
- **Screen title:** 17 px, weight 600, centred.
- **Section title:** 22 px, weight 500 (for example "Today", "Yesterday").
- **Card title:** 16 px, weight 500.
- **Body and rows:** 15 px, weight 400.
- **Caption and metadata:** 13 px, weight 400, `text.secondary`.
- Sentence case everywhere. No uppercase labels except tiny tags.

## 4. Shape & spacing

- **Spacing grid:** 4 px. Screen side padding 20 px.
- **Radius:** hero card 32 px; list cards 24–28 px; icon buttons and pills fully round.
- **Borders:** 1 px `border.hairline` on surfaces. No drop shadows on dark screens.
- **Minimum tap target:** 44 px.

## 5. Icons

- Thin line icons, 1.5 px stroke, 22 px in the nav and 20 px elsewhere.
- Icons sit inside round `bg.control` buttons, 44 px.
- Category and merchant icons are placed in a 40 px circle with a dark fill.

## 6. Components

- **Net worth card:** black, 32 px radius. Label, hero amount, then a row of two round controls: transfer (arrows) and add (+). Below it, an optional text link.
- **Account chip:** pill with a currency code and a chevron.
- **Transaction row:** 40 px icon circle, title and metadata on the left, amount on the right. Money out is `money.out`; money in is `money.in`.
- **Activity summary card:** black card with a title, a total, and a small image or illustration on the right.
- **Suggestion / subscription card:** 28 px radius, label, big figure, and a toggle at the bottom.
- **Bottom sheet:** white or black sheet with a 36 px grab handle at the top.
- **Floating nav:** black pill, about 60 px tall, four icons (Home, Activity, Profile, More). The selected item sits on a `bg.selected` circle. A round chevron button sits to the right to scroll or collapse.
- **AI button:** circular, `accent.ai` gradient. A purple glow fades up from the top of the AI screen.
- **Empty state:** centred grey icon and one line of text. No illustrations until content exists.

## 7. Motion

- Default duration 200–300 ms. Easing: ease-out for entrances, ease-in for exits.
- Selection changes scale the selected circle from 0.9 to 1.0.
- Scroll-driven headers collapse smoothly; the page must not jump or jitter. Animations run on the UI thread.
- The AI glow pulses slowly (about 3 s cycle) while thinking. Nothing else loops.

## 8. Screens (visual order)

1. **Home:** profile (top-left), bell (top-right), net worth card, transaction list on the lower panel, floating nav.
2. **Activity:** period title and search (top-right), summary card, filter chip, day groups with counts on the right.
3. **Assistant:** purple glow at the top, prompt cards for suggestions, input card at the bottom.

## 9. Do / Don't

- Do keep amounts large and the chrome small.
- Do use hairline borders instead of shadows.
- Don't add gradients to surfaces, except the AI glow.
- Don't use more than one accent at a time.
- Don't put text on the purple glow.
