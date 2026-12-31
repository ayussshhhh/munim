import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { getSettings, saveSettings } from './repository';

// The only module (with holdingsFile.ts) that touches the file system and the document picker for backups and CSV.

const MAX_BYTES = 50 * 1024 * 1024;

// Lets the owner pick the save folder and remembers it. Returns null when cancelled.
export async function chooseFolder(): Promise<Directory | null> {
  try {
    const current = (await getSettings()).backupDir;
    const dir = await Directory.pickDirectoryAsync(current || undefined);
    await saveSettings({ backupDir: dir.uri });
    return dir;
  } catch {
    return null;
  }
}

// Writes a text file into the remembered folder, asking for a folder first if none works. Returns the file name,
// or null when the owner cancelled the folder pick.
export async function saveTextFile(name: string, mime: string, content: string): Promise<string | null> {
  const remembered = (await getSettings()).backupDir;
  let dir: Directory | null = null;
  if (remembered) {
    try {
      dir = new Directory(remembered);
      const file = dir.createFile(name, mime);
      await file.write(content);
      return name;
    } catch {
      dir = null; // folder gone or permission lost: pick again
    }
  }
  dir = await chooseFolder();
  if (!dir) return null;
  const file = dir.createFile(name, mime);
  await file.write(content);
  return name;
}

// Opens the system picker (any type, since Android mislabels CSV) and reads the file as text. Null when cancelled.
export async function pickTextFile(): Promise<{ name: string; text: string } | { error: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (asset.size !== undefined && asset.size > MAX_BYTES) return { error: 'This file is too large.' };
  try {
    return { name: asset.name, text: await new File(asset.uri).text() };
  } catch {
    return { error: "Couldn't read this file." };
  }
}

// Writes into the app's private documents folder (used for the safety copy before a restore).
export async function savePrivateFile(name: string, content: string): Promise<void> {
  const file = new File(Paths.document, name);
  file.create({ overwrite: true });
  await file.write(content);
}

export function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
