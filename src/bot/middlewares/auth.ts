import type { NextFunction } from 'grammy';
import type { BotContext } from './session.js';
import { getUser, createUser, isUserBanned } from '../../db/queries.js';
import { MSG } from '../../constants/messages.js';

export async function authMiddleware(ctx: BotContext, next: NextFunction): Promise<void> {
  const telegramId = String(ctx.from?.id ?? '');
  if (!telegramId) {
    await next();
    return;
  }

  // Ensure user exists in DB
  let user = await getUser(telegramId);
  if (!user) {
    user = await createUser(telegramId);
  }

  // Check if banned
  if (user.banned) {
    await ctx.reply(MSG.banned);
    return;
  }

  await next();
}

// Telegram's GroupAnonymousBot — sender ID when posting as group
const ANONYMOUS_BOT_ID = 1087968824;

export function isAdmin(ctx: BotContext): boolean {
  const supportGroupId = process.env.SUPPORT_GROUP_ID;
  if (!supportGroupId) return false;

  const isFromSupportGroup = String(ctx.chat?.id) === supportGroupId;
  const isPostingAsGroup = ctx.from?.id === ANONYMOUS_BOT_ID;

  return isFromSupportGroup && isPostingAsGroup;
}
