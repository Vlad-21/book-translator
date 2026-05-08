import fs from 'fs/promises';
import path from 'path';

const LOG_FILE = path.resolve(process.env.DATA_DIR ?? './data', 'logs', 'app.log');
const MAX_LINES = 5000;

function timestamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

async function write(level: 'INFO' | 'ERROR', message: string): Promise<void> {
  const line = `[${timestamp()}] [${level}] ${message}\n`;
  process.stdout.write(line);
  try {
    await fs.mkdir(path.dirname(LOG_FILE), { recursive: true });
    await fs.appendFile(LOG_FILE, line, 'utf-8');
  } catch {
    // never crash the app due to logging failure
  }
}

export const logger = {
  info: (msg: string) => write('INFO', msg),
  error: (msg: string) => write('ERROR', msg),
};

export async function getLastLogLines(n = 100): Promise<string> {
  try {
    const content = await fs.readFile(LOG_FILE, 'utf-8');
    const lines = content.trimEnd().split('\n');
    return lines.slice(-n).join('\n');
  } catch {
    return 'Лог-файл порожній або відсутній.';
  }
}

export async function rotateLogs(): Promise<void> {
  try {
    const content = await fs.readFile(LOG_FILE, 'utf-8');
    const lines = content.trimEnd().split('\n');
    if (lines.length > MAX_LINES) {
      await fs.writeFile(LOG_FILE, lines.slice(-MAX_LINES).join('\n') + '\n', 'utf-8');
    }
  } catch {
    // file doesn't exist yet
  }
}
