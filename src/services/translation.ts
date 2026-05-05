import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ProjectConfig } from '../utils/project.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const FIRST_TOKEN_TIMEOUT = 60_000;
const MAX_RETRIES = 3;
const MODEL = 'claude-sonnet-4-6';

type MaxTokens = 16384 | 32768 | 65536;

// ─── System prompts ───────────────────────────────────────────────────────────

async function readRules(filename: string): Promise<string> {
  try {
    return await fs.readFile(path.resolve(__dirname, `../../rules/${filename}`), 'utf-8');
  } catch {
    throw new Error(`Rules file not found: rules/${filename}`);
  }
}

async function readContextJson(projectDir: string): Promise<string> {
  try {
    const raw = await fs.readFile(path.join(projectDir, 'context.json'), 'utf-8');
    const data = JSON.parse(raw) as { terms?: Record<string, string> };
    const terms = data.terms ?? {};
    const entries = Object.entries(terms);
    if (entries.length === 0) return '';
    const list = entries.map(([en, uk]) => `${en} → ${uk}`).join('\n');
    return `\n\n## Накопичений глосарій проєкту\n${list}`;
  } catch {
    return '';
  }
}

export function generateSystemPrompt(config: ProjectConfig): string {
  const parts: string[] = [];

  parts.push(`# Проєкт перекладу`);
  parts.push(`**Назва:** ${config.title}`);
  parts.push(`**Жанр:** ${config.genre}`);

  if (config.description) {
    parts.push(`\n## Опис сюжету\n${config.description}`);
  }

  if (config.glossary && config.glossary !== '-') {
    parts.push(`\n## Глосарій власних назв\n${config.glossary}`);
  }

  if (config.instructions && config.instructions !== '-') {
    parts.push(`\n## Додаткові інструкції\n${config.instructions}`);
  }

  return parts.join('\n');
}

export async function buildFullSystemPrompt(config: ProjectConfig, contextText = ''): Promise<string> {
  const rules = await readRules('translation.rules.md');
  const projectContext = generateSystemPrompt(config);
  return `${rules}\n\n---\n\n${projectContext}${contextText}`;
}

async function buildEditorSystemPrompt(config: ProjectConfig, contextText: string): Promise<string> {
  const rules = await readRules('editor.rules.md');
  const parts = [rules];

  if (config.glossary && config.glossary !== '-') {
    parts.push(`\n## Глосарій (тільки для читання — НЕ змінювати власні назви і терміни)\n${config.glossary}`);
  }

  if (contextText) {
    parts.push(contextText);
  }

  return parts.join('\n');
}

async function buildFactCheckerSystemPrompt(config: ProjectConfig): Promise<string> {
  const rules = await readRules('fact-checker.rules.md');
  const parts = [rules];

  if (config.glossary && config.glossary !== '-') {
    parts.push(`\n## Глосарій (тільки для читання)\n${config.glossary}`);
  }

  return parts.join('\n');
}

// ─── Low-level API call ───────────────────────────────────────────────────────

async function attemptApiCall(
  systemPrompt: string,
  messages: Anthropic.MessageParam[],
  maxTokens: MaxTokens,
): Promise<{ result: string; stopReason: string }> {
  return new Promise((resolve, reject) => {
    let firstTokenReceived = false;
    let firstTokenTimer: ReturnType<typeof setTimeout>;
    let fullText = '';
    let stopReason = 'end_turn';

    const startStream = async () => {
      try {
        const stream = client.messages.stream({
          model: MODEL,
          max_tokens: maxTokens,
          system: [
            {
              type: 'text',
              text: systemPrompt,
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages,
        });

        firstTokenTimer = setTimeout(() => {
          if (!firstTokenReceived) {
            stream.abort();
            reject(new Error('FIRST_TOKEN_TIMEOUT'));
          }
        }, FIRST_TOKEN_TIMEOUT);

        stream.on('text', (chunk) => {
          if (!firstTokenReceived) {
            firstTokenReceived = true;
            clearTimeout(firstTokenTimer);
          }
          fullText += chunk;
        });

        const finalMessage = await stream.finalMessage();
        stopReason = finalMessage.stop_reason ?? 'end_turn';
        clearTimeout(firstTokenTimer);
        resolve({ result: fullText, stopReason });
      } catch (err) {
        clearTimeout(firstTokenTimer);
        reject(err);
      }
    };

    startStream();
  });
}

// ─── Retry wrapper ────────────────────────────────────────────────────────────

function getBackoffDelay(attempt: number, statusCode?: number): number {
  if (statusCode === 429) {
    return [5000, 10_000, 20_000][attempt] ?? 20_000;
  }
  if (statusCode != null && statusCode >= 500) {
    return 3000;
  }
  return 2000;
}

function increaseTokens(current: MaxTokens): MaxTokens | null {
  if (current === 16384) return 32768;
  if (current === 32768) return 65536;
  return null;
}

async function callWithRetry(
  systemPrompt: string,
  messages: Anthropic.MessageParam[],
): Promise<string> {
  let maxTokens: MaxTokens = 16384;
  let attempt = 0;

  while (attempt <= MAX_RETRIES) {
    try {
      const { result, stopReason } = await attemptApiCall(systemPrompt, messages, maxTokens);

      if (stopReason === 'max_tokens') {
        const increased = increaseTokens(maxTokens);
        if (increased !== null) {
          console.log(`[Translation] max_tokens hit, increasing to ${increased}`);
          maxTokens = increased;
          continue;
        } else {
          console.warn('[Translation] max_tokens at 64k, returning partial result');
          return result;
        }
      }

      return result;
    } catch (err: unknown) {
      attempt++;

      if (attempt > MAX_RETRIES) {
        throw new Error(`API call failed after ${MAX_RETRIES} retries: ${String(err)}`);
      }

      if (err instanceof Error) {
        if (err.message === 'FIRST_TOKEN_TIMEOUT') {
          console.warn(`[Translation] First token timeout, attempt ${attempt}/${MAX_RETRIES}`);
          await sleep(2000);
          continue;
        }

        const apiErr = err as { status?: number; message?: string };
        const statusCode = apiErr.status;

        if (statusCode === 429) {
          const delay = getBackoffDelay(attempt - 1, 429);
          console.warn(`[Translation] Rate limit (429), waiting ${delay}ms, attempt ${attempt}/${MAX_RETRIES}`);
          await sleep(delay);
        } else if (statusCode != null && statusCode >= 500) {
          const delay = getBackoffDelay(attempt - 1, statusCode);
          console.warn(`[Translation] Server error (${statusCode}), waiting ${delay}ms, attempt ${attempt}/${MAX_RETRIES}`);
          await sleep(delay);
        } else if (err.message?.includes('overloaded')) {
          console.warn(`[Translation] API overloaded, waiting 3s, attempt ${attempt}/${MAX_RETRIES}`);
          await sleep(3000);
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  throw new Error('API call failed: max retries exceeded');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Context extraction ───────────────────────────────────────────────────────

export async function updateContext(
  projectDir: string,
  originalText: string,
  translatedText: string,
  config: ProjectConfig,
): Promise<void> {
  // Read existing context
  let existing: Record<string, string> = {};
  try {
    const raw = await fs.readFile(path.join(projectDir, 'context.json'), 'utf-8');
    const data = JSON.parse(raw) as { terms?: Record<string, string> };
    existing = data.terms ?? {};
  } catch {
    // no context yet
  }

  const existingList = Object.entries(existing).length > 0
    ? Object.entries(existing).map(([en, uk]) => `${en} → ${uk}`).join('\n')
    : 'Порожній';

  const rules = await readRules('context-extractor.rules.md');
  const glossarySection = config.glossary && config.glossary !== '-'
    ? `\n\nГлосарій проєкту (вже є):\n${config.glossary}`
    : '';

  const systemPrompt = rules + glossarySection;

  let response: string;
  try {
    response = await callWithRetry(systemPrompt, [
      {
        role: 'user',
        content: `Існуючий глосарій:\n${existingList}\n\n<original>\n${originalText}\n</original>\n\n<translation>\n${translatedText}\n</translation>`,
      },
    ]);
  } catch (err) {
    console.warn('[Context] Failed to extract terms:', err);
    return;
  }

  if (response.trim() === 'NONE') return;

  // Parse response lines: "Word → Слово"
  const newTerms: Record<string, string> = {};
  for (const line of response.split('\n')) {
    const match = line.match(/^(.+?)\s*→\s*(.+)$/);
    if (match) {
      const en = match[1]!.trim();
      const uk = match[2]!.trim();
      if (en && uk && !existing[en]) {
        newTerms[en] = uk;
      }
    }
  }

  if (Object.keys(newTerms).length === 0) return;

  const merged = { terms: { ...existing, ...newTerms } };
  await fs.writeFile(path.join(projectDir, 'context.json'), JSON.stringify(merged, null, 2), 'utf-8');
  console.log(`[Context] Added ${Object.keys(newTerms).length} new terms:`, Object.keys(newTerms).join(', '));
}

// ─── Public API ───────────────────────────────────────────────────────────────

// 3-agent pipeline: Translator → Fact Checker → Editor
async function runPipeline(
  text: string,
  config: ProjectConfig,
  projectDir: string,
): Promise<string> {
  const contextText = await readContextJson(projectDir);

  console.log(`[Translation] Starting Translator agent`);
  const translatorPrompt = await buildFullSystemPrompt(config, contextText);
  const draft = await callWithRetry(translatorPrompt, [
    {
      role: 'user',
      content: `Перекладіть наступний текст з англійської на українську:\n\n${text}`,
    },
  ]);

  console.log(`[Translation] Starting Fact Checker agent`);
  const factCheckerPrompt = await buildFactCheckerSystemPrompt(config);
  const issues = await callWithRetry(factCheckerPrompt, [
    {
      role: 'user',
      content: `<original>\n${text}\n</original>\n\n<translation>\n${draft}\n</translation>`,
    },
  ]);

  console.log(`[Translation] Fact Checker result: ${issues.trim().slice(0, 80)}`);

  console.log(`[Translation] Starting Editor agent`);
  const editorPrompt = await buildEditorSystemPrompt(config, contextText);
  const userContent = issues.trim() === 'OK'
    ? `<translation>\n${draft}\n</translation>`
    : `<translation>\n${draft}\n</translation>\n\n<issues>\n${issues}\n</issues>`;

  const final = await callWithRetry(editorPrompt, [
    {
      role: 'user',
      content: userContent,
    },
  ]);

  return final;
}

export async function translateChapter(
  text: string,
  config: ProjectConfig,
  projectDir: string,
): Promise<string> {
  return runPipeline(text, config, projectDir);
}

export async function regenerateChapter(
  text: string,
  config: ProjectConfig,
  projectDir: string,
): Promise<string> {
  return runPipeline(text, config, projectDir);
}
