import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as XLSX from 'xlsx';
import { mergePercentCells } from '../domain/holdings';

// The only module that touches the document picker, the file system and the spreadsheet library.

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 2000;
const EXTENSIONS = ['.xlsx', '.xls', '.csv'];
const UNREADABLE = "Couldn't read this file. It may be damaged or password-protected.";

export type PickedHoldingsFile = { fileName: string; cells: unknown[][] } | { error: string } | null;

// Opens the system picker and reads the first sheet. Returns null when the user cancels.
export async function pickHoldingsFile(): Promise<PickedHoldingsFile> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'text/comma-separated-values',
      'application/octet-stream',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];

  const lower = asset.name.toLowerCase();
  if (!EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return { error: 'Pick an Excel or CSV file (.xlsx, .xls, .csv).' };
  }
  if (asset.size !== undefined && asset.size > MAX_BYTES) return { error: 'This file is larger than 5 MB.' };

  let bytes: Uint8Array;
  try {
    const file = new File(asset.uri);
    if (typeof file.size === 'number' && file.size > MAX_BYTES) return { error: 'This file is larger than 5 MB.' };
    bytes = await file.bytes();
  } catch {
    return { error: UNREADABLE };
  }

  let cells: unknown[][];
  try {
    const workbook = XLSX.read(bytes, { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) return { error: UNREADABLE };
    cells = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null }) as unknown[][];
    const text = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: null }) as unknown[][];
    cells = mergePercentCells(cells, text);
  } catch {
    return { error: UNREADABLE };
  }
  if (cells.length > MAX_ROWS) return { error: 'This sheet has more than 2,000 rows.' };

  return { fileName: asset.name, cells };
}
