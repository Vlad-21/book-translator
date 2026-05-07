import type { IncomingMessage, ServerResponse } from 'http';

// TODO: implement signature verification specific to the payment provider
function verifySignature(_req: IncomingMessage, _body: string): boolean {
  return true;
}

export async function handlePaymentWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body = '';

  req.on('data', (chunk: Buffer) => {
    body += chunk.toString();
  });

  req.on('end', async () => {
    try {
      if (!verifySignature(req, body)) {
        res.writeHead(403).end('Forbidden');
        return;
      }

      // TODO: parse payment provider payload
      // const payload = JSON.parse(body);

      // TODO: extract order/product ID and user Telegram ID from payload

      // TODO: verify payment status (e.g. payload.status === 'success')

      // TODO: grant credits to user
      // const { addCredits } = await import('../db/queries.js');
      // await addCredits(telegramId, product.credits, product.regens);

      // TODO: notify user via Telegram
      // await bot.api.sendMessage(telegramId, MSG.creditsReceived(...));

      res.writeHead(200).end('OK');
    } catch (err) {
      console.error('[payment_webhook]', err);
      res.writeHead(500).end('Internal Server Error');
    }
  });
}
