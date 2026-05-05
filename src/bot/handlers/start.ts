import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { replyMenuKeyboard } from '../keyboards/main.js';

export async function handleStart(ctx: BotContext): Promise<void> {
  ctx.session.step = null;
  ctx.session.currentProjectId = null;
  ctx.session.currentChapterNumber = null;

  await ctx.reply(MSG.welcome, {
    reply_markup: replyMenuKeyboard(),
    parse_mode: 'Markdown',
  });
}
