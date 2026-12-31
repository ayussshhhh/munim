import { MODES, MONTH_NAMES, windowFor, type AiChatState, type AiMode, type AiWindow } from './aiModes';

// Checks and prepares a typed question before anything is sent. Pure: no UI or storage imports.

const ZERO_WIDTH = /[​-‍⁠﻿⁣]/g;
const MAX_LEN = 500;

const MONEY_WORDS = ['spend', 'spent', 'owe', 'budget', 'balance', 'net worth', 'earned', 'amount', '₹', 'this month', 'last month'];
const HOW_WORDS = ['how do i', 'how to', 'where', 'what is', 'how does'];
const OUT_OF_SCOPE = ['buy stock', 'which stock', 'tax saving', 'should i invest', 'legal advice'];

export function prepareQuestion(
  raw: string,
  mode: AiMode,
  today: string,
): { ok: true; question: string } | { ok: false; reply: string } {
  void today;
  const q = raw.replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN).trim();
  if (!/[\p{L}\p{N}]/u.test(q)) return { ok: false, reply: 'Type a question first.' };
  if ((q.match(/\p{L}/gu) ?? []).length < 2) return { ok: false, reply: 'Can you say a bit more?' };
  const low = q.toLowerCase();
  if (OUT_OF_SCOPE.some((w) => low.includes(w))) {
    return { ok: false, reply: "I can't give investment, tax or legal advice. I can show your numbers." };
  }
  if (mode === 'guide' && MONEY_WORDS.some((w) => low.includes(w)) && !HOW_WORDS.some((w) => low.includes(w))) {
    return { ok: false, reply: 'Pick a topic above, such as Spending, so I can look at your data.' };
  }
  return { ok: true, question: q };
}

export function resolveFollowUp(
  question: string,
  prev: AiChatState,
  today: string,
  latestTxDate?: string,
  oldestTxDate?: string,
): { state: AiChatState; question: string; outOfRange?: string } {
  const low = question.toLowerCase();
  let win: AiWindow = prev.window;
  const monthHit = MONTH_NAMES.map((m) => ({ m, re: new RegExp(
      m === 'May' ? `\\bmay\\s+(\\d{4})\\b|\\b(?:in|for|during|of)\\s+(may)\\b(?:\\s+(\\d{4}))?` : `\\b${m.toLowerCase()}\\b(?:\\s+(\\d{4}))?`,
    ) }))
    .map((x) => ({ m: x.m, hit: low.match(x.re) }))
    .find((x) => x.hit);
  if (monthHit && monthHit.hit) {
    win = windowFor('month', today, (monthHit.hit[1] ?? monthHit.hit[3]) ? `${monthHit.m} ${monthHit.hit[1] ?? monthHit.hit[3]}` : monthHit.m);
  } else if (low.includes('last month')) win = windowFor('last', today);
  else if (low.includes('this month')) win = windowFor('this', today);
  else if (low.includes('last 3 months') || low.includes('quarter')) win = windowFor('last3', today);
  else if (low.includes('this year') || /\bytd\b/.test(low)) win = windowFor('ytd', today);

  const state: AiChatState = { mode: prev.mode, window: win };
  const out: { state: AiChatState; question: string; outOfRange?: string } = {
    state,
    question: `${question} (Topic: ${MODES[state.mode].label}; period: ${win.label}, ${win.from} to ${win.to})`,
  };
  const after = latestTxDate !== undefined && win.from > latestTxDate;
  const before = oldestTxDate !== undefined && win.to < oldestTxDate;
  if ((prev.mode === 'spending' || prev.mode === 'everything') && (after || before)) out.outOfRange = `There are no payments in ${win.label}.`;
  return out;
}

const DELIM = '⁣';
const META_RE = /⁣\[\[m:([a-z]+)\|([a-z0-9]+)\|(\d{4}-\d{2}-\d{2})\|(\d{4}-\d{2}-\d{2})\]\]/;

export function withMeta(text: string, state: AiChatState): string {
  const w = state.window;
  return `${text}${DELIM}[[m:${state.mode}|${w.kind}|${w.from}|${w.to}]]`;
}

export function parseMeta(text: string): AiChatState | null {
  const m = text.match(META_RE);
  if (!m) return null;
  const mode = m[1] as AiMode;
  if (!(mode in MODES)) return null;
  const kind = m[2] as AiWindow['kind'];
  if (!['this', 'last', 'last3', 'ytd', 'month'].includes(kind)) return null;
  const label = kind === 'month' ? windowLabelFor(m[3]) : windowFor(kind, m[4]).label;
  return { mode, window: { kind, from: m[3], to: m[4], label: kind === 'this' && m[3] === m[4] && mode === 'investments' ? 'now' : label } };
}

function windowLabelFor(from: string): string {
  return `${MONTH_NAMES[Number(from.slice(5, 7)) - 1]} ${from.slice(0, 4)}`;
}

export function stripMeta(text: string): string {
  return text.replace(META_RE, '').replace(/\s*\(Topic: [^)]*\)\s*$/, '').trimEnd();
}
