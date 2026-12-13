const crypto = require('crypto');

const TIERS = {
  personal: { label: 'Personal Creator License Key', price: 99, prefix: 'NX-SHERU-PERS' },
  resell: { label: 'Master Resell License Key', price: 299, prefix: 'NX-SHERU-RESELL' }
};

/**
 * Computes order pricing strictly on the server to prevent client-side price tampering.
 */
function calculateOrderAmount(tier, promoCode) {
  const selected = TIERS[tier === 'resell' ? 'resell' : 'personal'];
  const normalizedPromo = String(promoCode || '').trim().toUpperCase();
  const discount = normalizedPromo === 'SHERU20' ? Math.round(selected.price * 0.2) : 0;
  const total = Math.max(1, selected.price - discount);
  return {
    tier: tier === 'resell' ? 'resell' : 'personal',
    label: selected.label,
    prefix: selected.prefix,
    subtotal: selected.price,
    discount,
    total
  };
}

/**
 * Generates a deterministic HMAC-derived license key bound to orderId and tier.
 */
function generateLicenseKey(orderId, tier, secret) {
  const prefix = tier === 'resell' ? 'NX-SHERU-RESELL' : 'NX-SHERU-PERS';
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}:${tier}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `${prefix}-${digest}`;
}

/**
 * Verifies an HMAC-SHA256 signature using constant-time comparison.
 */
function verifyHmacSignature(payloadString, receivedSignature, secret) {
  if (!payloadString || !receivedSignature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(payloadString).digest('hex');
  const cleanReceived = String(receivedSignature).replace(/^sha256=/i, '').trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(cleanReceived, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Reads raw request body for exact webhook signature verification.
 */
function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (typeof req.body === 'string') return resolve(req.body);
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

module.exports = {
  calculateOrderAmount,
  generateLicenseKey,
  verifyHmacSignature,
  readRawBody
};
