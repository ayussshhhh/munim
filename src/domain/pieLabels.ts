// Pure helpers for the donut chart: folding small categories into "Other" and placing outside labels.

export interface PieRow {
  id: string;
  label: string;
  minor: number;
  icon?: string;
}

export interface PieGroup {
  label: string;
  amount: number; // minor units, integer
  frac: number;
  ids: string[];
  other: boolean;
  icon?: string;
}

// Keeps the top categories by amount; the rest, and any slice under minFrac, fold into one "Other".
// Returns at most top + 1 slices. Amounts stay integer minor units.
export function groupSlices(rows: PieRow[], top = 5, minFrac = 0.04): PieGroup[] {
  const live = rows.filter((r) => r.minor > 0).sort((a, b) => b.minor - a.minor);
  const total = live.reduce((s, r) => s + r.minor, 0);
  if (total <= 0) return [];
  const kept: PieRow[] = [];
  const folded: PieRow[] = [];
  live.forEach((r, i) => (i < top && r.minor / total >= minFrac ? kept : folded).push(r));
  const out: PieGroup[] = kept.map((r) => ({
    label: r.label,
    amount: r.minor,
    frac: r.minor / total,
    ids: [r.id],
    other: false,
    icon: r.icon,
  }));
  if (folded.length > 0) {
    const amount = folded.reduce((s, r) => s + r.minor, 0);
    out.push({ label: 'Other', amount, frac: amount / total, ids: folded.map((r) => r.id), other: true });
  }
  return out;
}

export interface PieLabelPos {
  side: 'left' | 'right';
  mid: number; // radians, 0 = 3 o'clock, slices start at 12 o'clock and run clockwise
  labelY: number;
  elbow: { x: number; y: number };
  anchorX: number;
}

// Places one label per slice outside the ring. Per side, labels are pushed apart by at least `gap`.
export function layoutPieLabels(
  slices: { frac: number }[],
  cx: number,
  cy: number,
  r: number,
  height: number,
  gap = 28,
): PieLabelPos[] {
  let angle = -Math.PI / 2;
  const items = slices.map((s, index) => {
    const full = s.frac >= 0.9999;
    const mid = full ? 0 : angle + (s.frac * Math.PI * 2) / 2;
    angle += s.frac * Math.PI * 2;
    return { index, mid, side: (Math.cos(mid) >= 0 ? 'right' : 'left') as 'left' | 'right', y: cy + (r + 12) * Math.sin(mid) };
  });
  for (const side of ['left', 'right'] as const) {
    const g = items.filter((i) => i.side === side).sort((a, b) => a.y - b.y);
    for (let i = 1; i < g.length; i++) g[i].y = Math.max(g[i].y, g[i - 1].y + gap);
    for (let i = g.length - 1; i >= 0; i--) {
      g[i].y = Math.min(g[i].y, height - gap / 2);
      g[i].y = Math.max(g[i].y, 0);
      if (i < g.length - 1) g[i].y = Math.min(g[i].y, g[i + 1].y - gap);
    }
  }
  return items.map((i) => ({
    side: i.side,
    mid: i.mid,
    labelY: i.y,
    elbow: { x: cx + (r + 12) * Math.cos(i.mid), y: cy + (r + 12) * Math.sin(i.mid) },
    anchorX: i.side === 'right' ? cx + (r + 20) : cx - (r + 20),
  }));
}
