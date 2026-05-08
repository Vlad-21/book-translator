import 'dotenv/config';
import { createServer } from 'http';
import { handlePaymentWebhook } from './webhooks/payment.js';
import { fetchPubKey } from './services/monobank.js';
import { logger, rotateLogs } from './utils/logger.js';

const PORT = parseInt(process.env.WEBHOOK_PORT ?? '3000', 10);

const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/webhook/monobank') {
    handlePaymentWebhook(req, res);
    return;
  }

  res.writeHead(404).end('Not Found');
});

server.listen(PORT, async () => {
  await rotateLogs();
  logger.info(`Webhook server started on port ${PORT}`);

  try {
    const pubKey = await fetchPubKey();
    process.env.MONO_PUB_KEY = pubKey;
    logger.info('Monobank public key loaded');
  } catch (err) {
    logger.error(`Failed to fetch Monobank public key: ${String(err)}`);
  }
});
