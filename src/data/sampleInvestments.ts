// Made-up holdings for the Grow tab preview. None of these are real companies or prices.
// Shown only when the user asks for sample data, until real investments can be added.

export type Sector = 'Technology' | 'Financials' | 'Healthcare' | 'Consumer' | 'Energy' | 'Industrials';
export type CapSize = 'Large' | 'Mid' | 'Small';
export type AssetType = 'Equity' | 'Mutual fund' | 'ETF';

export interface SampleHolding {
  ticker: string;
  name: string;
  sector: Sector;
  cap: CapSize;
  assetType: AssetType;
  valueMinor: number; // in the app currency's minor units
  dayChangePct: number;
}

// Values are in whole units times 100 (minor units for a two-decimal currency).
export const SAMPLE_HOLDINGS: SampleHolding[] = [
  { ticker: 'NOVA', name: 'Nova Systems', sector: 'Technology', assetType: 'Equity', cap: 'Large', valueMinor: 9_250_000, dayChangePct: 2.4 },
  { ticker: 'ARCA', name: 'Arca Software', sector: 'Technology', assetType: 'Equity', cap: 'Mid', valueMinor: 4_120_000, dayChangePct: -0.8 },
  { ticker: 'VELO', name: 'Velo Capital', sector: 'Financials', assetType: 'Equity', cap: 'Large', valueMinor: 6_480_000, dayChangePct: 1.1 },
  { ticker: 'KIRO', name: 'Kiro Bank', sector: 'Financials', assetType: 'Equity', cap: 'Mid', valueMinor: 3_050_000, dayChangePct: -1.6 },
  { ticker: 'SOLI', name: 'Soli Health', sector: 'Healthcare', assetType: 'Equity', cap: 'Large', valueMinor: 5_380_000, dayChangePct: 0.6 },
  { ticker: 'TERA', name: 'Tera Labs', sector: 'Healthcare', assetType: 'Equity', cap: 'Small', valueMinor: 1_240_000, dayChangePct: 3.9 },
  { ticker: 'BRIX', name: 'Brix Foods', sector: 'Consumer', assetType: 'Equity', cap: 'Mid', valueMinor: 2_870_000, dayChangePct: -2.2 },
  { ticker: 'MOLT', name: 'Molt Retail', sector: 'Consumer', assetType: 'Equity', cap: 'Small', valueMinor: 980_000, dayChangePct: 0.3 },
  { ticker: 'PYRA', name: 'Pyra Energy', sector: 'Energy', assetType: 'ETF', cap: 'Large', valueMinor: 4_690_000, dayChangePct: -1.2 },
  { ticker: 'ZENO', name: 'Zeno Power', sector: 'Energy', assetType: 'ETF', cap: 'Small', valueMinor: 1_150_000, dayChangePct: 4.7 },
  { ticker: 'LUMO', name: 'Lumo Works', sector: 'Industrials', assetType: 'Mutual fund', cap: 'Mid', valueMinor: 2_340_000, dayChangePct: 1.8 },
  { ticker: 'HELI', name: 'Heli Freight', sector: 'Industrials', assetType: 'ETF', cap: 'Small', valueMinor: 760_000, dayChangePct: -0.4 },
];

// The shape the helpers below need. Sample holdings and uploaded holdings both fit it.
export interface ValuedHolding {
  valueMinor: number;
  dayChangePct: number | null;
}

export function sampleTotal(holdings: ValuedHolding[]): number {
  return holdings.reduce((s, h) => s + h.valueMinor, 0);
}

// Value-weighted change for the whole portfolio, in percent. A missing day change counts as 0.
export function sampleDayChange(holdings: ValuedHolding[]): number {
  const total = sampleTotal(holdings);
  if (total === 0) return 0;
  return holdings.reduce((s, h) => s + (h.valueMinor / total) * (h.dayChangePct ?? 0), 0);
}

// Share of the portfolio value for each group, largest first.
export function shareBy<T extends ValuedHolding, K extends string>(
  holdings: T[],
  key: (h: T) => K,
): { key: K; minor: number; pct: number }[] {
  const total = sampleTotal(holdings);
  const map = new Map<K, number>();
  for (const h of holdings) map.set(key(h), (map.get(key(h)) ?? 0) + h.valueMinor);
  return [...map.entries()]
    .map(([k, minor]) => ({ key: k, minor, pct: total ? (minor / total) * 100 : 0 }))
    .sort((a, b) => b.minor - a.minor);
}
