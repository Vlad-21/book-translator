import type { Bot } from 'grammy';
import type { BotContext } from '../bot/middlewares/session.js';
import { MSG } from '../constants/messages.js';

export function createProgressMessage(current: number, total: number): string {
  const percent = Math.round((current / total) * 100);
  const filled = Math.round(percent / 10);
  const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
  return `${MSG.progressMessage(current, total)}\n[${bar}] ${percent}%`;
}

export async function updateProgressMessage(
  bot: Bot<BotContext>,
  chatId: number,
  msgId: number,
  text: string,
): Promise<void> {
  try {
    await bot.api.editMessageText(chatId, msgId, text);
  } catch {
    // Ignore edit errors (e.g. message not modified)
  }
}
