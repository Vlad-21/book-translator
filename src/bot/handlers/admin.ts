import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { getUser, addCreditsPackage, banUser } from '../../db/queries.js';
import { PRODUCTS } from '../../constants/products.js';
import { threadUserMap } from '../../services/support.js';
import { isAdmin } from '../middlewares/auth.js';

function getThreadUserId(ctx: BotContext): string | null {
  const threadId = ctx.message?.message_thread_id;
  if (!threadId) return null;
  return threadUserMap.get(threadId) ?? null;
}

function checkAdminAccess(ctx: BotContext): boolean {
  if (!isAdmin(ctx)) {
    ctx.reply(MSG.adminNoAccess).catch(() => {});
    return false;
  }
  return true;
}

export async function handleAdminAddCredits(ctx: BotContext): Promise<void> {
  if (!checkAdminAccess(ctx)) return;

  const targetUserId = getThreadUserId(ctx);
  if (!targetUserId) {
    await ctx.reply(MSG.adminNotInTopic);
    return;
  }

  const text = ctx.message?.text ?? '';
  const match = text.match(/\/add_credits\s+(\S+)/);
  const productId = match?.[1];
  const product = productId ? PRODUCTS.find((p) => p.id === productId) : undefined;

  if (!product) {
    await ctx.reply(`⚠️ Невідомий продукт. Доступні: ${PRODUCTS.map((p) => p.id).join(', ')}`);
    return;
  }

  try {
    const updatedUser = await addCreditsPackage(targetUserId, product.credits, product.regens);
    await ctx.reply(MSG.adminCreditAdded(product.name, product.credits, product.regens, updatedUser.credits, updatedUser.regens));
    await ctx.api.sendMessage(parseInt(targetUserId, 10), MSG.creditsReceived(product.name, product.credits, product.regens, updatedUser.credits, updatedUser.regens));
  } catch {
    await ctx.reply(MSG.adminNotFound);
  }
}

export async function handleAdminStatus(ctx: BotContext): Promise<void> {
  if (!checkAdminAccess(ctx)) return;

  const targetUserId = getThreadUserId(ctx);
  if (!targetUserId) {
    await ctx.reply(MSG.adminNotInTopic);
    return;
  }

  try {
    const user = await getUser(targetUserId);
    if (!user) {
      await ctx.reply(MSG.adminNotFound);
      return;
    }
    await ctx.reply(MSG.adminStatus(user.telegramId, user.credits, user.regens, user.banned), {
      parse_mode: 'Markdown',
    });
  } catch {
    await ctx.reply(MSG.unknownError);
  }
}

export async function handleAdminBan(ctx: BotContext): Promise<void> {
  if (!checkAdminAccess(ctx)) return;

  const targetUserId = getThreadUserId(ctx);
  if (!targetUserId) {
    await ctx.reply(MSG.adminNotInTopic);
    return;
  }

  try {
    await banUser(targetUserId);
    await ctx.reply(MSG.adminBanned(targetUserId), { parse_mode: 'Markdown' });
  } catch {
    await ctx.reply(MSG.unknownError);
  }
}
