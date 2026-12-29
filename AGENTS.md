# AGENTS.md — Munim Project Rules & Context

Mandatory rules and project context for every AI agent (Codex, Claude, Antigravity/Gemini) working in this repository.
- Product scope, USP & accounting invariants: [docs/PRD.md](docs/PRD.md)
- Visual direction: [docs/design/DESIGN-GUIDELINES.md](docs/design/DESIGN-GUIDELINES.md)

## 1. Project Context

- **App:** Munim — local-first personal expense manager with friend splits. Built from scratch with React Native, Expo, TypeScript, and Expo SQLite.
- **Platforms:** **Android is active** (first release target). **iOS and Web are planned** on the same codebase; do not build, edit, or test iOS/Web-specific code unless explicitly asked.
- **Layout:** `App.tsx` (onboarding flow and root), `index.ts` (entry), `src/theme/tokens.ts` (design tokens), `src/screens/` (Welcome, Setup, Entry, Home), `src/components/` (FloatingNav), `assets/icon/Master/` (app icon source and PNG), `docs/` (PRD and design direction).
- **Commands (run by the user only, see §3):** `npm install`; `npm start` (Expo dev server); `npm run android` (Android). Record test and build commands here when they exist.
- **Cloud:** off by default. Do not add cloud sign-in, sync, or backend credentials unless explicitly asked.

## 2. Strict Scope — Do Only What Was Asked

- Implement **only** the explicit user request.
- Do **not** add unrequested features, refactors, cleanups, renames, abstractions, dependency changes, formatting passes, or doc updates.
- Do **not** update `DEVLOG.md`, `README.md`, or comments unless explicitly asked — **except** for the mandatory blocker/limit handoff in Section 6.
- If you notice an unrelated bug, warning, or improvement, mention it in **one short line** at the end. Do not touch it.
- If the request is ambiguous or blocked, ask **one** focused question before editing instead of guessing.

## 3. No Automatic Checks After Changes

- After completing edits, **stop**.
- Do **not** automatically run tests, type checkers, linters, formatters, builds, or device/emulator commands unless the user **explicitly asks** for that check in the current request.
- The user decides when and what to verify. Simply note what you did not run (one line max) and suggest the command only if useful.
- **Rebuilding and installing the app on a device or emulator always requires explicit user permission first**, even when a native or dependency change seems to require it. Ask before running.

## 4. Model Routing (Token Optimization)

| Tier | GPT / Codex | Claude | Allowed Use |
| :--- | :--- | :--- | :--- |
| **Execution (default)** | **5.6 Luna** | **Haiku** | All code edits, targeted fixes, config/UI updates, boilerplate, focused reads, requested docs |
| **Advisor** | **Soul** | **Sonnet** | Complex understanding, architecture/accounting analysis, root-cause diagnosis, multi-file planning — **advisory only**, not routine edits |
| **Higher tiers** | — | — | **Forbidden** unless the user explicitly approves escalation |

- Keep implementation work on the Execution tier (**5.6 Luna** / **Haiku**).
- Do not spawn subagents unless clearly needed; never inherit a higher-tier model blindly—pin subagents to the lowest sufficient tier above.

## 5. Token & Context Discipline

- Read only the exact files and line ranges needed. Do not scan the whole repo or `reference/`.
- Use targeted patches/edits instead of full-file rewrites.
- Batch independent reads/edits in parallel instead of serial loops.
- Keep final replies short: changed files + brief summary (+ 1-line note of skipped checks or spotted issues). No filler or echoed diffs.

## 6. 5-Hour Usage Limit & Handoff Rules

Never exhaust the 5-hour token limit mid-task — always reserve buffer for small, critical fixes. (Apply based on the user-reported or tool-visible 5-hour quota.)

| Remaining (5-hr window) | Mode | Required Behavior |
| :--- | :--- | :--- |
| **> 50%** | Normal | Rules 2–5 apply as written. |
| **≤ 50% (≥ 50% used)** | **Strict** | Zero wasted tokens: Execution tier only (**5.6 Luna** / **Haiku**) unless explicitly overridden, no subagents, exact line-range reads only, no exploratory searches, ultra-short replies (≤5 lines). |
| **< 30%** | **Critical (Approval Gate)** | Before starting any non-trivial / big task, **stop and ask approval** with: (1) concise plan, (2) rough expected token usage, (3) implementation approach, (4) whether it safely fits in the remaining quota. Act **only** after explicit approval. |
| **Near limit / hit a hurdle** | **Handoff First** | **Before** stopping or continuing further risky calls, update `DEVLOG.md` concisely with current state, exact files touched, blocker/hurdle, unrun checks, and the exact next step so another AI agent can resume immediately. |

- Exception: updating `DEVLOG.md` **is** required (without waiting to be asked) when hitting a hurdle/blocker or nearing the 5-hour limit. Keep the entry short and dated.

## 7. Repository Guardrails

- Never modify `reference/` (local research only, git-ignored). Never mention any external/reference app or author name in code, docs, or commits.
- Never run `git commit`, `git push`, branch/stash/reset operations unless explicitly asked.
- Commits, when asked, have **no co-author or attribution trailers**.
- Never print or commit secrets, API keys, or credentials. Keep any config or credential files git-ignored.
- Follow the accounting invariants and split rules defined in [docs/PRD.md](docs/PRD.md) whenever editing transaction or friend-split logic.
- Keep business logic (accounting, splits, budgets, balances) free of UI imports, so it can be tested on its own.
- Keep at most **5 latest APK builds total** in `apk-builds/` — whenever creating a new build would exceed 5 APKs in `apk-builds/`, delete the oldest build(s) to save disk space.
