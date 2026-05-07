import { InlineKeyboard } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { PRODUCTS } from '../../constants/products.js';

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

  const kb = new InlineKeyboard().text(BTN.back, 'price_menu');

  await ctx.editMessageText(
    MSG.productInfo(product.name, product.credits, product.regens, product.price),
    { reply_markup: kb, parse_mode: 'Markdown' },
  );
}
