import 'dotenv/config';
import { createServer } from 'http';
import { handlePaymentWebhook } from './webhooks/payment.js';

const PORT = parseInt(process.env.WEBHOOK_PORT ?? '3000', 10);

const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/webhook/payment') {
    handlePaymentWebhook(req, res);
    return;
  }

  res.writeHead(404).end('Not Found');
});

server.listen(PORT, () => {
  console.log(`✅ Webhook server listening on port ${PORT}`);
});
