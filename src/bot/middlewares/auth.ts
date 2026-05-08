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
  const displayName = ctx.from?.username
    ? `@${ctx.from.username}`
    : ctx.from?.first_name ?? telegramId;
  if (!user) {
    user = await createUser(telegramId, displayName);
  }

  // Check if banned
  if (user.banned) {
    await ctx.reply(MSG.banned);
    return;
  }

  await next();
}

export function isAdmin(ctx: BotContext): boolean {
  const adminId = process.env.ADMIN_TELEGRAM_ID;
  if (!adminId) return false;
  return String(ctx.from?.id ?? '') === adminId;
}
