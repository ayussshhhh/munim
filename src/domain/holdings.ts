// Pure helpers for holdings imported from a spreadsheet. No UI and no file or spreadsheet library imports.

export interface Holding {
  id: string;
  name: string;
  symbol: string;
  assetType: 'Equity' | 'Mutual fund' | 'ETF' | 'Other';
  sector: string;
  cap: 'Large' | 'Mid' | 'Small' | 'Unknown';
  quantity: number | null;
  investedMinor: number | null;
  valueMinor: number;
  dayChangePct: number | null;
  currency: string;
}

// A parsed row before the caller adds an id. currency is '' here; the repository sets the app currency on save.
export type ParsedHolding = Omit<Holding, 'id'>;

export interface HoldingsParse {
  rows: ParsedHolding[];
  skipped: { rowNumber: number; reason: string }[];
  error: string | null;
}

const HEADER_SCAN_ROWS = 20;

const ALIASES = {
  name: ['name', 'instrument', 'stock name', 'scheme name', 'security'],
  value: ['current value', 'cur. val', 'market value', 'present value', 'value'],
  symbol: ['symbol', 'ticker', 'code', 'isin'],
  quantity: ['quantity', 'qty', 'units', 'qty.'],
  price: ['ltp', 'current price', 'nav', 'price'],
  invested: ['invested', 'invested value', 'buy value', 'cost'],
  assetType: ['type', 'asset type', 'category'],
  sector: ['sector'],
  cap: ['market cap', 'cap'],
  dayChange: ['day change %', 'day chg %', '1d %'],
} as const;

type Field = keyof typeof ALIASES;
type Columns = Partial<Record<Field, number>>;

export const holdingsTotal = (holdings: Pick<Holding, 'valueMinor'>[]): number =>
  holdings.reduce((sum, h) => sum + h.valueMinor, 0);

// Trims, collapses spaces and lowercases, so header matching ignores case and extra spaces.
const norm = (cell: unknown): string => String(cell ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Removes the currency marks, a trailing %, spaces and commas. "Rs. 1,23,456.5" becomes "123456.5".
function cleanText(cell: string): string {
  return cell.trim().replace(/%\s*$/, '').replace(/₹|rs\.?|inr/gi, '').replace(/[\s,]/g, '');
}

// Reads an optional sign: "(x)" and a leading "-" both mean negative. Returns null if what is left is not a plain number.
function splitSign(text: string): { neg: boolean; digits: string } | null {
  let s = text;
  let neg = false;
  const wrapped = /^\((.*)\)$/.exec(s);
  if (wrapped) {
    neg = true;
    s = wrapped[1];
  }
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1);
  }
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? { neg, digits: s } : null;
}

// "1234.5" becomes 123450. The fraction is padded or truncated to two digits; no float multiplication.
function decimalToMinor(digits: string): number {
  const [whole, frac = ''] = digits.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

export function parseAmountText(cell: unknown): number | null {
  let text: string;
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell) || Math.abs(cell) >= 1e15) return null;
    text = (cell < 0 ? '-' : '') + Math.abs(cell).toFixed(6);
  } else if (typeof cell === 'string') {
    text = cleanText(cell);
  } else {
    return null;
  }
  const parts = splitSign(text);
  if (!parts) return null;
  const minor = decimalToMinor(parts.digits);
  return parts.neg ? -minor : minor;
}

// Plain number (quantity, day change). Same cleanup as amounts, but no minor-unit conversion.
function parseNumber(cell: unknown): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  if (typeof cell !== 'string') return null;
  const parts = splitSign(cleanText(cell));
  if (!parts) return null;
  const n = Number(parts.digits);
  return parts.neg ? -n : n;
}

// A cell that is a number but displays as a percent (for example 0.015 shown as "1.5%") becomes "1.5%" so the
// percent points are kept. Other cells, and cells whose display text is missing, pass through unchanged.
export function mergePercentCells(raw: unknown[][], text: unknown[][]): unknown[][] {
  return raw.map((row, r) =>
    row.map((value, c) => {
      const shown = text[r]?.[c];
      if (typeof value === 'number' && Number.isFinite(value) && typeof shown === 'string' && shown.trim().endsWith('%')) {
        return String(Number((value * 100).toFixed(6))) + '%';
      }
      return value;
    }),
  );
}

function findColumns(row: unknown[]): Columns {
  const cols: Columns = {};
  row.forEach((cell, i) => {
    const h = norm(cell);
    if (!h) return;
    for (const field of Object.keys(ALIASES) as Field[]) {
      if (cols[field] === undefined && (ALIASES[field] as readonly string[]).includes(h)) cols[field] = i;
    }
  });
  return cols;
}

function findHeader(cells: unknown[][]): { index: number; cols: Columns } | null {
  for (let i = 0; i < Math.min(HEADER_SCAN_ROWS, cells.length); i++) {
    const cols = findColumns(cells[i] ?? []);
    const hasValue = cols.value !== undefined || (cols.quantity !== undefined && cols.price !== undefined);
    if (cols.name !== undefined && hasValue) return { index: i, cols };
  }
  return null;
}

function assetTypeOf(text: string): Holding['assetType'] {
  const t = text.toLowerCase();
  if (t.includes('mutual')) return 'Mutual fund';
  if (t.includes('etf')) return 'ETF';
  if (t.includes('equity') || t.includes('stock')) return 'Equity';
  return 'Other';
}

function capOf(text: string): Holding['cap'] {
  const t = text.toLowerCase();
  if (t.includes('large')) return 'Large';
  if (t.includes('mid')) return 'Mid';
  if (t.includes('small')) return 'Small';
  return 'Unknown';
}

// Turns the first sheet's cells into holdings. _fileName is accepted for the caller's convenience and not used yet.
export function parseHoldingsGrid(cells: unknown[][], _fileName: string): HoldingsParse {
  const header = findHeader(cells);
  if (!header) {
    return {
      rows: [],
      skipped: [],
      error: "No header row found. The sheet needs a 'Name' column and a 'Current Value' column.",
    };
  }
  const { cols } = header;
  const cell = (row: unknown[], f: Field): unknown => {
    const i = cols[f];
    return i === undefined ? undefined : row[i];
  };
  const rows: ParsedHolding[] = [];
  const skipped: HoldingsParse['skipped'] = [];

  for (let i = header.index + 1; i < cells.length; i++) {
    const row = cells[i] ?? [];
    const rowNumber = i + 1;
    if (row.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    const name = String(cell(row, 'name') ?? '').trim();
    if (/^total/i.test(name)) continue;
    if (!name) {
      skipped.push({ rowNumber, reason: `Row ${rowNumber}: name is missing.` });
      continue;
    }
    const quantity = parseNumber(cell(row, 'quantity'));
    const price = parseAmountText(cell(row, 'price'));
    let valueMinor = parseAmountText(cell(row, 'value'));
    if (valueMinor === null && quantity !== null && price !== null) valueMinor = Math.round(quantity * price);
    if (valueMinor === null) {
      skipped.push({ rowNumber, reason: `Row ${rowNumber}: value is not a number.` });
      continue;
    }
    if (valueMinor < 0) {
      skipped.push({ rowNumber, reason: `Row ${rowNumber}: value is negative.` });
      continue;
    }
    rows.push({
      name,
      symbol: String(cell(row, 'symbol') ?? '').trim(),
      assetType: assetTypeOf(String(cell(row, 'assetType') ?? '')),
      sector: String(cell(row, 'sector') ?? '').trim() || 'Unclassified',
      cap: capOf(String(cell(row, 'cap') ?? '')),
      quantity,
      investedMinor: parseAmountText(cell(row, 'invested')),
      valueMinor,
      dayChangePct: parseNumber(cell(row, 'dayChange')),
      currency: '',
    });
  }

  if (rows.length === 0) return { rows, skipped, error: 'No holdings found in this sheet.' };
  return { rows, skipped, error: null };
}
