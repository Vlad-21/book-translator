import { InlineKeyboard, InputFile } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { getUser, addCreditsPackage, banUser, deleteUser, getUsersCount, getAllUsers } from '../../db/queries.js';
import { PRODUCTS } from '../../constants/products.js';
import { threadUserMap } from '../../services/support.js';
import { isAdmin } from '../middlewares/auth.js';
import { listProjects } from '../../utils/project.js';
import { escapeMd } from '../../utils/markdown.js';
import { BTN } from '../../constants/keyboards.js';
import { getLastLogLines } from '../../utils/logger.js';
import { arePurchasesEnabled, setPurchasesEnabled } from '../../utils/settings.js';

const USERS_PAGE_SIZE = 5;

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

export async function handleAdminUsersCount(ctx: BotContext): Promise<void> {
  await handleAdminUsersList(ctx, 0);
}

export async function handleAdminUsersList(ctx: BotContext, page: number): Promise<void> {
  const allUsers = await getAllUsers();
  const total = allUsers.length;
  const totalPages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const start = page * USERS_PAGE_SIZE;
  const pageUsers = allUsers.slice(start, start + USERS_PAGE_SIZE);

  const lines: string[] = [`👥 *Користувачі (${total}):*\n`];

  for (const user of pageUsers) {
    const projectCount = (await listProjects(user.telegramId)).length;
    const bannedMark = user.banned ? ' 🚫' : '';
    const safeName = (user.username && user.username !== user.telegramId)
      ? escapeMd(user.username)
      : null;
    const namePart = safeName
      ? `${safeName} (\`${user.telegramId}\`)`
      : `\`${user.telegramId}\``;
    lines.push(`${namePart}${bannedMark} | 💳 ${user.credits} | 🔄 ${user.regens} | 📚 ${projectCount}`);
  }

  const kb = new InlineKeyboard();
  if (page > 0) kb.text('◀️', `admin_users:${page - 1}`);
  kb.text(`${page + 1}/${totalPages}`, 'noop');
  if (page + 1 < totalPages) kb.text('▶️', `admin_users:${page + 1}`);

  const text = lines.join('\n');

  if (ctx.callbackQuery) {
    await ctx.editMessageText(text, { parse_mode: 'Markdown', reply_markup: kb });
  } else {
    await ctx.reply(text, { parse_mode: 'Markdown', reply_markup: kb });
  }
}

export async function handleAdminWaitDeleteId(ctx: BotContext): Promise<void> {
  ctx.session.step = 'admin_wait_delete_id';
  await ctx.reply(MSG.adminWaitDeleteId);
}

export async function handleAdminWaitBanId(ctx: BotContext): Promise<void> {
  ctx.session.step = 'admin_wait_ban_id';
  await ctx.reply(MSG.adminWaitBanId);
}

export async function handleAdminDeleteById(ctx: BotContext): Promise<void> {
  const telegramId = ctx.message?.text?.trim() ?? '';
  ctx.session.step = null;
  const user = await getUser(telegramId);
  if (!user) {
    await ctx.reply(MSG.adminNotFound);
    return;
  }
  await deleteUser(telegramId);
  await ctx.reply(MSG.adminDeleted(telegramId), { parse_mode: 'Markdown' });
}

export async function handleAdminBanById(ctx: BotContext): Promise<void> {
  const telegramId = ctx.message?.text?.trim() ?? '';
  ctx.session.step = null;
  const user = await getUser(telegramId);
  if (!user) {
    await ctx.reply(MSG.adminNotFound);
    return;
  }
  await banUser(telegramId);
  await ctx.reply(MSG.adminBanned(telegramId), { parse_mode: 'Markdown' });
}

export async function handleAdminWaitFindId(ctx: BotContext): Promise<void> {
  ctx.session.step = 'admin_wait_find_id';
  await ctx.reply(MSG.adminWaitFindId);
}

export async function handleAdminFindById(ctx: BotContext): Promise<void> {
  const telegramId = ctx.message?.text?.trim() ?? '';
  ctx.session.step = null;
  const user = await getUser(telegramId);
  if (!user) {
    await ctx.reply(MSG.adminNotFound);
    return;
  }
  const projectCount = (await listProjects(telegramId)).length;
  const name = escapeMd(user.username && user.username !== telegramId ? user.username : telegramId);
  const kb = new InlineKeyboard()
    .text('✉️ Написати повідомлення', `admin_msg_user:${telegramId}`).row()
    .text('➕ Нарахувати', `admin_grant:${telegramId}`);
  await ctx.reply(MSG.adminUserInfo(name, telegramId, user.credits, user.regens, projectCount, user.banned), {
    parse_mode: 'Markdown',
    reply_markup: kb,
  });
}

export async function handleAdminStartMessageToUser(ctx: BotContext, telegramId: string): Promise<void> {
  const user = await getUser(telegramId);
  if (!user) {
    await ctx.answerCallbackQuery();
    await ctx.reply(MSG.adminNotFound);
    return;
  }
  const name = user.username && user.username !== telegramId ? user.username : telegramId;
  ctx.session.step = `admin_msg_to:${telegramId}`;
  await ctx.answerCallbackQuery();
  await ctx.reply(MSG.adminWaitMessageTo(name));
}

export async function handleAdminSendMessageToUser(ctx: BotContext, telegramId: string): Promise<void> {
  ctx.session.step = null;
  const text = ctx.message?.text?.trim() ?? '';
  try {
    await ctx.api.sendMessage(parseInt(telegramId, 10), `${MSG.adminBroadcastHeader}${text}`, { parse_mode: 'Markdown' });
    await ctx.reply(MSG.adminMessageSent(telegramId), { parse_mode: 'Markdown' });
  } catch {
    await ctx.reply(MSG.adminMessageFailed(telegramId), { parse_mode: 'Markdown' });
  }
}

export async function handleAdminWaitBroadcast(ctx: BotContext): Promise<void> {
  ctx.session.step = 'admin_wait_broadcast';
  await ctx.reply(MSG.adminWaitBroadcast);
}

export async function handleAdminGrantMenu(ctx: BotContext, telegramId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const user = await getUser(telegramId);
  if (!user) {
    await ctx.editMessageText(MSG.adminNotFound);
    return;
  }

  const kb = new InlineKeyboard();
  for (const product of PRODUCTS) {
    kb.text(
      `${product.name} +${product.credits} кред. / +${product.regens} реген.`,
      `admin_grant_product:${telegramId}:${product.id}`,
    ).row();
  }
  kb.text(BTN.back, `admin_msg_user:${telegramId}`);

  const name = escapeMd(user.username && user.username !== telegramId ? user.username : telegramId);
  await ctx.editMessageText(
    `➕ *Нарахувати кредити*\n\nКористувач: ${name}\nПоточний баланс: ${user.credits} кред. / ${user.regens} реген.\n\nОберіть пакет:`,
    { parse_mode: 'Markdown', reply_markup: kb },
  );
}

export async function handleAdminGrantProduct(ctx: BotContext, telegramId: string, productId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product) return;

  try {
    const updated = await addCreditsPackage(telegramId, product.credits, product.regens);
    await ctx.editMessageText(
      MSG.adminCreditAdded(product.name, product.credits, product.regens, updated.credits, updated.regens),
      { parse_mode: 'Markdown' },
    );
    await ctx.api.sendMessage(
      parseInt(telegramId, 10),
      MSG.creditsReceived(product.name, product.credits, product.regens, updated.credits, updated.regens),
      { parse_mode: 'Markdown' },
    );
  } catch {
    await ctx.reply(MSG.adminNotFound);
  }
}

export async function handleAdminPurchases(ctx: BotContext): Promise<void> {
  const enabled = arePurchasesEnabled();
  const toggleLabel = enabled ? BTN.adminDisablePurchases : BTN.adminEnablePurchases;
  const toggleData = enabled ? 'admin_purchases_off' : 'admin_purchases_on';
  const kb = new InlineKeyboard().text(toggleLabel, toggleData);
  await ctx.reply(MSG.adminPurchasesStatus(enabled), { parse_mode: 'Markdown', reply_markup: kb });
}

export async function handleAdminTogglePurchases(ctx: BotContext, enable: boolean): Promise<void> {
  await ctx.answerCallbackQuery();
  await setPurchasesEnabled(enable);
  const toggleLabel = enable ? BTN.adminDisablePurchases : BTN.adminEnablePurchases;
  const toggleData = enable ? 'admin_purchases_off' : 'admin_purchases_on';
  const kb = new InlineKeyboard().text(toggleLabel, toggleData);
  await ctx.editMessageText(MSG.adminPurchasesStatus(enable), { parse_mode: 'Markdown', reply_markup: kb });
}

export async function handleAdminLogs(ctx: BotContext): Promise<void> {
  const logs = await getLastLogLines(100);
  const buffer = Buffer.from(logs, 'utf-8');
  await ctx.replyWithDocument(new InputFile(buffer, 'app.log'));
}

export async function handleAdminBroadcast(ctx: BotContext): Promise<void> {
  ctx.session.step = null;
  const text = ctx.message?.text?.trim() ?? '';
  const allUsers = await getAllUsers();
  const targets = allUsers.filter((u) => !u.banned);

  let sent = 0;
  let failed = 0;
  for (const user of targets) {
    try {
      await ctx.api.sendMessage(parseInt(user.telegramId, 10), `${MSG.adminBroadcastHeader}${text}`, { parse_mode: 'Markdown' });
      sent++;
    } catch {
      failed++;
    }
  }
  await ctx.reply(MSG.adminBroadcastDone(sent, failed));
}
