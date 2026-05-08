import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { replyMenuKeyboard, adminReplyKeyboard } from '../keyboards/main.js';
import { isAdmin } from '../middlewares/auth.js';

export async function handleStart(ctx: BotContext): Promise<void> {
  ctx.session.step = null;
  ctx.session.currentProjectId = null;
  ctx.session.currentChapterNumber = null;

  await ctx.reply(MSG.welcome, {
    reply_markup: isAdmin(ctx) ? adminReplyKeyboard() : replyMenuKeyboard(),
    parse_mode: 'Markdown',
  });
}
