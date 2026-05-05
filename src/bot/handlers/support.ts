import { InlineKeyboard } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';

import { supportKeyboard } from '../keyboards/support.js';
import {
  threadUserMap,
  createSupportTopic,
  forwardToAdmin,
  forwardToUser,
} from '../../services/support.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

export async function handleSupportStart(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'support_active';

  await ctx.editMessageText(MSG.supportWelcome, {
    reply_markup: supportKeyboard(),
    parse_mode: 'Markdown',
  });
}

export async function handleSupportExit(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = null;

  await ctx.editMessageText(MSG.supportExit);
}

export async function handleSupportMessage(ctx: BotContext): Promise<boolean> {
  if (ctx.session.step !== 'support_active') return false;

  try {
    await forwardToAdmin(ctx.api, ctx);
    await ctx.reply(MSG.supportMessageSent, { reply_markup: supportKeyboard() });
  } catch (err) {
    console.error('[support_message]', err);
    await ctx.reply(MSG.unknownError);
  }

  return true;
}

export async function handleAdminReply(ctx: BotContext): Promise<boolean> {
  const supportGroupId = process.env.SUPPORT_GROUP_ID;
  if (!supportGroupId) return false;

  const chatId = ctx.chat?.id;
  if (String(chatId) !== supportGroupId) return false;

  const threadId = ctx.message?.message_thread_id;
  if (!threadId) return false;

  // Check if this thread is a support thread
  if (!threadUserMap.has(threadId)) return false;

  // Forward message to user
  try {
    await forwardToUser(ctx.api, ctx);
  } catch (err) {
    console.error('[admin_reply]', err);
  }

  return true;
}
