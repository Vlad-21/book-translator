import fs from 'fs/promises';
import path from 'path';

const SETTINGS_PATH = path.join(process.env.DATA_DIR ?? './data', 'settings.json');

interface Settings {
  purchasesEnabled: boolean;
}

let settings: Settings = { purchasesEnabled: true };

export async function loadSettings(): Promise<void> {
  try {
    const raw = await fs.readFile(SETTINGS_PATH, 'utf-8');
    settings = JSON.parse(raw) as Settings;
  } catch {
    // File doesn't exist yet — use defaults
  }
}

async function saveSettings(): Promise<void> {
  await fs.mkdir(path.dirname(SETTINGS_PATH), { recursive: true });
  await fs.writeFile(SETTINGS_PATH, JSON.stringify(settings, null, 2));
}

export function arePurchasesEnabled(): boolean {
  return settings.purchasesEnabled;
}

export async function setPurchasesEnabled(value: boolean): Promise<void> {
  settings.purchasesEnabled = value;
  await saveSettings();
}
