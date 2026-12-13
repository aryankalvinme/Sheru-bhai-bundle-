const { readRawBody, verifyHmacSignature } = require('./_utils');

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawBody = await readRawBody(req);
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const signature =
    req.headers['x-webhook-signature'] ||
    req.headers['x-signature'] ||
    req.headers['x-instent-signature'];

  if (webhookSecret && !verifyHmacSignature(rawBody, signature, webhookSecret)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  let event = {};
  try {
    event = JSON.parse(rawBody || '{}');
  } catch (_) {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  // Verify merchant_id matches if InstentPayment includes it in the POST callback
  const expectedMerchantId = process.env.INSTENT_MERCHANT_ID;
  if (expectedMerchantId && event.merchant_id && String(event.merchant_id) !== String(expectedMerchantId)) {
    return res.status(403).json({ error: 'Merchant ID mismatch' });
  }

  const status = String(event.status || event.payment_status || event.event || '').toUpperCase();
  const orderId = event.order_id || event.client_txn_id || event.data?.order_id || 'unknown';
  const utr = event.utr || event.data?.utr || null;

  console.log('[InstentPayment Payin Webhook]', { orderId, status, utr });

  return res.status(200).json({ received: true, orderId, status });
}

handler.config = {
  api: {
    bodyParser: false
  }
};

module.exports = handler;
