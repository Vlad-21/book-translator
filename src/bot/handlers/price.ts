import { InlineKeyboard } from 'grammy';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { PRODUCTS, ADDONS } from '../../constants/products.js';
import { createInvoice } from '../../services/monobank.js';
import { arePurchasesEnabled } from '../../utils/settings.js';

export function buildPriceMenuKeyboard(): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const product of PRODUCTS) {
    kb.text(
      `${product.name} — ${product.credits} кред. / ${product.regens} реген. / ${product.price} грн`,
      `product:${product.id}`,
    ).row();
  }
  for (const addon of ADDONS) {
    const label = addon.type === 'credits'
      ? `${BTN.addonCredits} — ${addon.pricePerUnit} грн/шт`
      : `${BTN.addonRegens} — ${addon.pricePerUnit} грн/шт`;
    kb.text(label, `addon:${addon.type}`).row();
  }
  kb.text(BTN.back, 'main_menu');
  return kb;
}

export async function handlePriceMenu(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = null;

  if (!arePurchasesEnabled()) {
    const kb = new InlineKeyboard().text(BTN.back, 'main_menu');
    await ctx.editMessageText(MSG.purchasesDisabled, { reply_markup: kb });
    return;
  }

  await ctx.editMessageText(MSG.priceMenu, { reply_markup: buildPriceMenuKeyboard(), parse_mode: 'Markdown' });
}

export async function handleAddonSelect(ctx: BotContext, type: 'credits' | 'regens'): Promise<void> {
  if (!arePurchasesEnabled()) {
    await ctx.answerCallbackQuery({ text: MSG.purchasesDisabled, show_alert: true });
    return;
  }
  await ctx.answerCallbackQuery();
  ctx.session.step = type === 'credits' ? 'price_wait_credits_qty' : 'price_wait_regens_qty';

  const prompt = type === 'credits' ? MSG.addonCreditsPrompt : MSG.addonRegensPrompt;
  const kb = new InlineKeyboard().text(BTN.cancel, 'price_menu');
  await ctx.editMessageText(prompt, { reply_markup: kb });
}

export async function handleAddonTextStep(ctx: BotContext): Promise<boolean> {
  const step = ctx.session.step;
  if (step !== 'price_wait_credits_qty' && step !== 'price_wait_regens_qty') return false;

  const type = step === 'price_wait_credits_qty' ? 'credits' : 'regens';
  const text = ctx.message?.text ?? '';
  const qty = parseInt(text, 10);

  if (!Number.isInteger(qty) || qty <= 0 || String(qty) !== text.trim()) {
    await ctx.reply(MSG.addonQuantityInvalid);
    return true;
  }

  const addon = ADDONS.find((a) => a.type === type);
  if (!addon) return false;

  const totalPrice = qty * addon.pricePerUnit;
  const userId = String(ctx.from?.id ?? '');
  const reference = `user_${userId}_addon_${type}_${qty}_${Date.now()}`;

  ctx.session.step = null;

  let invoice: { invoiceId: string; pageUrl: string } | null = null;
  try {
    invoice = await createInvoice({
      amount: totalPrice * 100,
      reference,
      destination: `${addon.name} x${qty}`,
    });
  } catch (err) {
    console.error('[createInvoice addon]', err);
    await ctx.reply(MSG.invoiceError);
    return true;
  }

  if (!invoice?.pageUrl) {
    console.error('[createInvoice addon] no pageUrl:', invoice);
    await ctx.reply(MSG.invoiceError);
    return true;
  }

  const kb = new InlineKeyboard().url(BTN.pay, invoice.pageUrl);
  await ctx.reply(
    MSG.addonInfo(type, qty, addon.pricePerUnit, totalPrice),
    { reply_markup: kb, parse_mode: 'Markdown' },
  );

  return true;
}

export async function handleProductSelect(ctx: BotContext, productId: string): Promise<void> {
  if (!arePurchasesEnabled()) {
    await ctx.answerCallbackQuery({ text: MSG.purchasesDisabled, show_alert: true });
    return;
  }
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
