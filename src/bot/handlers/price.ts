import { InlineKeyboard } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { PRODUCTS } from '../../constants/products.js';
import { PAYMENT } from '../../constants/payment.js';
import { threadUserMap, createSupportTopic } from '../../services/support.js';

export async function handlePriceMenu(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();

  const kb = new InlineKeyboard();
  for (const product of PRODUCTS) {
    kb.text(
      `${product.name} — ${product.credits} кред. / ${product.regens} реген. / ${product.price} грн`,
      `product:${product.id}`,
    ).row();
  }
  kb.text(BTN.back, 'main_menu');

  await ctx.editMessageText(MSG.priceMenu, { reply_markup: kb, parse_mode: 'Markdown' });
}

export async function handleProductSelect(ctx: BotContext, productId: string): Promise<void> {
  await ctx.answerCallbackQuery();

  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product) return;

  // Store pending product — notification sent only when user sends confirmation
  ctx.session.step = 'support_active';
  ctx.session.pendingProductId = productId;

  const kb = new InlineKeyboard().text(BTN.exitSupport, 'support_exit');

  await ctx.editMessageText(
    MSG.paymentInfo(product.name, product.credits, product.regens, product.price, PAYMENT.fop, PAYMENT.iban, PAYMENT.edrpou, PAYMENT.bank),
    { reply_markup: kb, parse_mode: 'Markdown' },
  );
}

// Sends payment notification to admin on first confirmation message, then clears pendingProductId
export async function flushPaymentNotification(ctx: BotContext): Promise<void> {
  const productId = ctx.session.pendingProductId;
  if (!productId) return;

  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product) {
    ctx.session.pendingProductId = null;
    return;
  }

  const userId = String(ctx.from?.id ?? '');
  const username = ctx.from?.username ? `@${ctx.from.username}` : `User ${userId}`;

  // Find or create support topic
  let threadId: number | undefined;
  for (const [tid, uid] of threadUserMap.entries()) {
    if (uid === userId) { threadId = tid; break; }
  }
  if (!threadId) {
    threadId = await createSupportTopic(ctx.api, userId, ctx.from?.username);
  }

  const supportGroupId = parseInt(process.env.SUPPORT_GROUP_ID ?? '0', 10);
  await ctx.api.sendMessage(
    supportGroupId,
    MSG.paymentNotification(username, userId, product.name, product.price, product.packages),
    { message_thread_id: threadId, parse_mode: 'HTML' },
  );

  ctx.session.pendingProductId = null;
}
