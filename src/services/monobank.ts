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
  if (!process.env.MONO_PUB_KEY || !xSign) return false;
  try {
    // Key from Monobank is base64-encoded PEM (ECDSA)
    const pem = Buffer.from(process.env.MONO_PUB_KEY, 'base64').toString('utf-8');
    const verify = crypto.createVerify('SHA256');
    verify.write(body);
    verify.end();
    return verify.verify(pem, Buffer.from(xSign, 'base64'));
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
