import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'http';
import { Bot } from 'grammy';
import { verifyWebhook } from '../services/monobank.js';
import { addCreditsPackage, isPaymentProcessed, markPaymentProcessed } from '../db/queries.js';
import { PRODUCTS } from '../constants/products.js';
import { MSG } from '../constants/messages.js';
import { logger } from '../utils/logger.js';

const bot = new Bot(process.env.BOT_TOKEN!);

interface MonobankWebhookPayload {
  invoiceId: string;
  status: string;
  reference?: string;
}

export async function handlePaymentWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const chunks: Buffer[] = [];

  req.on('data', (chunk: Buffer) => chunks.push(chunk));

  req.on('end', async () => {
    try {
      const body = Buffer.concat(chunks).toString();
      const xSign = req.headers['x-sign'] as string;

      const skipVerify = process.env.MONO_SKIP_VERIFY === 'true';
      const verified = skipVerify || verifyWebhook(body, xSign);

      if (!verified) {
        logger.error('[payment] signature verification failed');
        res.writeHead(403).end('Forbidden');
        return;
      }

      const payload = JSON.parse(body) as MonobankWebhookPayload;

      if (payload.status !== 'success') {
        res.writeHead(200).end('OK');
        return;
      }

      const { invoiceId, reference } = payload;

      if (!reference) {
        logger.error('[payment] missing reference in payload');
        res.writeHead(200).end('OK');
        return;
      }

      if (isPaymentProcessed(invoiceId)) {
        logger.info(`[payment] duplicate webhook ignored: ${invoiceId}`);
        res.writeHead(200).end('OK');
        return;
      }

      // Parse reference:
      //   plan:  user_{userId}_plan_{productId}_{timestamp}
      //   addon: user_{userId}_addon_{type}_{qty}_{timestamp}
      const parts = reference.split('_');
      const userId = parts[1];
      const refType = parts[2]; // 'plan' or 'addon'

      if (!userId || (refType !== 'plan' && refType !== 'addon')) {
        logger.error(`[payment] unrecognized reference format: ${reference}`);
        res.writeHead(200).end('OK');
        return;
      }

      let updated;
      let notificationName: string;
      let addedCredits: number;
      let addedRegens: number;

      if (refType === 'plan') {
        const productId = parts[3];
        const product = PRODUCTS.find((p) => p.id === productId);
        if (!product) {
          logger.error(`[payment] unknown product — reference: ${reference}`);
          res.writeHead(200).end('OK');
          return;
        }
        updated = await addCreditsPackage(userId, product.credits, product.regens);
        notificationName = product.name;
        addedCredits = product.credits;
        addedRegens = product.regens;
        logger.info(`[payment] plan granted — user: ${userId}, product: ${productId}, balance: ${updated.credits}/${updated.regens}`);
      } else {
        const addonType = parts[3]; // 'credits' or 'regens'
        const qty = parseInt(parts[4], 10);
        if ((addonType !== 'credits' && addonType !== 'regens') || isNaN(qty) || qty <= 0) {
          logger.error(`[payment] invalid addon reference: ${reference}`);
          res.writeHead(200).end('OK');
          return;
        }
        addedCredits = addonType === 'credits' ? qty : 0;
        addedRegens = addonType === 'regens' ? qty : 0;
        updated = await addCreditsPackage(userId, addedCredits, addedRegens);
        notificationName = addonType === 'credits' ? `Кредити x${qty}` : `Перегенерації x${qty}`;
        logger.info(`[payment] addon granted — user: ${userId}, type: ${addonType}, qty: ${qty}, balance: ${updated.credits}/${updated.regens}`);
      }

      markPaymentProcessed(invoiceId);

      await bot.api.sendMessage(
        userId,
        MSG.creditsReceived(notificationName, addedCredits, addedRegens, updated.credits, updated.regens),
        { parse_mode: 'Markdown' },
      );

      res.writeHead(200).end('OK');
    } catch (err) {
      logger.error(`[payment] unhandled error: ${String(err)}`);
      res.writeHead(200).end('OK');
    }
  });
}
