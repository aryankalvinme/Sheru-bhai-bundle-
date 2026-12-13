const crypto = require('crypto');
const { calculateOrderAmount } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const merchantId = process.env.INSTENT_MERCHANT_ID;
  const merchantEmail = process.env.INSTENT_MERCHANT_EMAIL;
  const apiSecret = process.env.INSTENT_API_SECRET;
  const payinUrl = process.env.INSTENT_PAYIN_URL;

  if (!merchantId || !merchantEmail || !apiSecret || !payinUrl) {
    return res.status(503).json({
      error:
        'InstentPayment credentials (INSTENT_MERCHANT_ID, INSTENT_MERCHANT_EMAIL, INSTENT_API_SECRET, INSTENT_PAYIN_URL) are not configured in Vercel Environment Variables yet.'
    });
  }

  const { name, email, phone, tier, promoCode, paymentMethod } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim();
  const cleanPhone = String(phone || '').replace(/\D/g, '');

  if (cleanName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res.status(400).json({ error: 'Invalid customer name, email, or 10-digit mobile number.' });
  }

  const pricing = calculateOrderAmount(tier, promoCode);
  const orderId = `NX_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const origin = `https://${req.headers.host}`;
  const redirectUrl = `${origin}/?order_id=${encodeURIComponent(orderId)}&tier=${encodeURIComponent(pricing.tier)}`;

  try {
    // Matches the exact 3 JSON credential fields shown on instentpayment.com dashboard:
    // merchant_id, merchant_email, api_secret
    const payload = {
      merchant_id: merchantId,
      merchant_email: merchantEmail,
      api_secret: apiSecret,
      order_id: orderId,
      amount: pricing.total,
      currency: 'INR',
      customer_name: cleanName,
      customer_email: cleanEmail,
      customer_mobile: cleanPhone,
      redirect_url: redirectUrl,
      callback_url: `${origin}/api/webhook`,
      note: `${pricing.label} (${paymentMethod || 'UPI'})`
    };

    const gwResponse = await fetch(payinUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await gwResponse.json().catch(() => ({}));
    if (!gwResponse.ok) {
      return res.status(502).json({
        error: data.message || data.error || `InstentPayment rejected order (HTTP ${gwResponse.status}). Check IP whitelist and INSTENT_PAYIN_URL.`
      });
    }

    const paymentUrl =
      data.payment_url ||
      data.paymentUrl ||
      data.checkout_url ||
      data.url ||
      data.data?.payment_url ||
      data.result?.payment_url;

    const upiIntent =
      data.upi_intent ||
      data.upiIntent ||
      data.intent ||
      data.qr_string ||
      data.data?.upi_intent ||
      data.data?.intent;

    if (!paymentUrl && !upiIntent) {
      return res.status(502).json({
        error: 'Gateway did not return payment_url or upi_intent. Verify INSTENT_PAYIN_URL and dashboard API fields.'
      });
    }

    return res.status(200).json({
      orderId,
      tier: pricing.tier,
      amount: pricing.total,
      paymentUrl: paymentUrl || null,
      upiIntent: upiIntent || null
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to connect to InstentPayment.' });
  }
};
