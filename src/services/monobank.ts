import crypto from 'crypto';

const MONO_API_URL = 'https://api.monobank.ua';

export const createInvoice = async (params: {
  amount: number;
  reference: string;
  destination: string;
}): Promise<{ invoiceId: string; pageUrl: string }> => {
  const response = await fetch(`${MONO_API_URL}/api/merchant/invoice/create`, {
    method: 'POST',
    headers: {
      'X-Token': process.env.MONO_API_TOKEN!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amount,
      ccy: 980,
      merchantPaymInfo: {
        reference: params.reference,
        destination: params.destination,
      },
      redirectUrl: `https://t.me/${process.env.BOT_USERNAME}`,
      webHookUrl: `${process.env.SERVER_URL}/webhook/monobank`,
      validity: 3600,
    }),
  });
  return response.json();
};

export const verifyWebhook = (body: string, xSign: string): boolean => {
  try {
    const pubKey = crypto.createPublicKey({
      key: Buffer.from(process.env.MONO_PUB_KEY!, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const verify = crypto.createVerify('SHA256');
    verify.update(body);
    return verify.verify(pubKey, Buffer.from(xSign, 'base64'));
  } catch {
    return false;
  }
};

export const fetchPubKey = async (): Promise<string> => {
  const response = await fetch(`${MONO_API_URL}/api/merchant/pubkey`, {
    headers: { 'X-Token': process.env.MONO_API_TOKEN! },
  });
  const data = await response.json() as { key: string };
  return data.key;
};
