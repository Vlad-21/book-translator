import { InlineKeyboard } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { PRODUCTS } from '../../constants/products.js';
import { createInvoice } from '../../services/monobank.js';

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
  await ctx.answerCallbackQuery({ text: MSG.invoiceCreating });

  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product) return;

  const userId = String(ctx.from?.id ?? '');
  const reference = `user_${userId}_plan_${product.id}_${Date.now()}`;

  let invoice: { invoiceId: string; pageUrl: string } | null = null;
  try {
    invoice = await createInvoice({
      amount: product.price * 100,
      reference,
      destination: product.name,
    });
  } catch (err) {
    console.error('[createInvoice] exception:', err);
    await ctx.editMessageText(MSG.invoiceError, {
      reply_markup: new InlineKeyboard().text(BTN.back, 'price_menu'),
    });
    return;
  }

  if (!invoice?.pageUrl) {
    console.error('[createInvoice] no pageUrl in response:', invoice);
    await ctx.editMessageText(MSG.invoiceError, {
      reply_markup: new InlineKeyboard().text(BTN.back, 'price_menu'),
    });
    return;
  }

  const kb = new InlineKeyboard()
    .url(BTN.pay, invoice.pageUrl).row()
    .text(BTN.back, 'price_menu');

  await ctx.editMessageText(
    MSG.productInfo(product.name, product.credits, product.regens, product.price),
    { reply_markup: kb, parse_mode: 'Markdown' },
  );
}
