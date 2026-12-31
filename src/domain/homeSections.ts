import type { HomeSection, HomeSectionKey } from './types';

// Pure rules for the order and visibility of Home sections. No UI or storage imports.

export const DEFAULT_HOME_SECTIONS: HomeSection[] = [
  { key: 'netWorth', visible: true },
  { key: 'month', visible: true },
  { key: 'budgets', visible: true },
  { key: 'accounts', visible: true },
  { key: 'upcoming', visible: true },
  { key: 'owed', visible: true },
  { key: 'recent', visible: false },
];

const KNOWN_KEYS: HomeSectionKey[] = DEFAULT_HOME_SECTIONS.map((s) => s.key);

function defaultCopy(): HomeSection[] {
  return DEFAULT_HOME_SECTIONS.map((s) => ({ ...s }));
}

// Keeps known keys (first occurrence only), defaults a bad visible flag to true, and inserts missing keys after their default predecessor.
export function normaliseHomeSections(raw: unknown): HomeSection[] {
  if (!Array.isArray(raw)) return defaultCopy();
  const out: HomeSection[] = [];
  const seen = new Set<HomeSectionKey>();
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { key, visible } = item as { key?: unknown; visible?: unknown };
    if (typeof key !== 'string' || !KNOWN_KEYS.includes(key as HomeSectionKey)) continue;
    const known = key as HomeSectionKey;
    if (seen.has(known)) continue;
    seen.add(known);
    out.push({ key: known, visible: typeof visible === 'boolean' ? visible : true });
  }
  // A missing key goes right after its predecessor in the default order (or first).
  DEFAULT_HOME_SECTIONS.forEach((s, idx) => {
    if (seen.has(s.key)) return;
    let at = 0;
    for (let k = idx - 1; k >= 0; k--) {
      const p = out.findIndex((o) => o.key === DEFAULT_HOME_SECTIONS[k].key);
      if (p >= 0) {
        at = p + 1;
        break;
      }
    }
    out.splice(at, 0, { ...s });
    seen.add(s.key);
  });
  // netWorth is always first.
  const nw = out.findIndex((o) => o.key === 'netWorth');
  if (nw > 0) out.unshift(...out.splice(nw, 1));
  return out;
}

export function parseHomeSections(json: string | null | undefined): HomeSection[] {
  if (!json) return defaultCopy();
  try {
    return normaliseHomeSections(JSON.parse(json));
  } catch {
    return defaultCopy();
  }
}

// Swaps a section with its neighbour. At either end the order stays the same.
export function moveHomeSection(list: HomeSection[], key: HomeSectionKey, dir: -1 | 1): HomeSection[] {
  const next = list.map((s) => ({ ...s }));
  const i = next.findIndex((s) => s.key === key);
  const j = i + dir;
  if (key === 'netWorth' || (i >= 0 && next[j]?.key === 'netWorth')) return next;
  if (i < 0 || j < 0 || j >= next.length) return next;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function toggleHomeSection(list: HomeSection[], key: HomeSectionKey): HomeSection[] {
  return list.map((s) => (s.key === key ? { ...s, visible: !s.visible } : { ...s }));
}

// Moves a section to a target index. netWorth stays first and nothing can be dropped above it.
export function moveHomeSectionTo(list: HomeSection[], key: HomeSectionKey, toIndex: number): HomeSection[] {
  const next = list.map((s) => ({ ...s }));
  const i = next.findIndex((s) => s.key === key);
  if (i < 0 || key === 'netWorth') return next;
  const to = Math.max(1, Math.min(next.length - 1, toIndex));
  const [item] = next.splice(i, 1);
  next.splice(to, 0, item);
  return next;
}
