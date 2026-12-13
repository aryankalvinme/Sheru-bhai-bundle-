const { generateLicenseKey } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const orderId = String(req.query.order_id || '').trim();
  const tier = req.query.tier === 'resell' ? 'resell' : 'personal';

  if (!orderId) {
    return res.status(400).json({ paid: false, message: 'Missing order_id.' });
  }

  const merchantId = process.env.INSTENT_MERCHANT_ID;
  const merchantEmail = process.env.INSTENT_MERCHANT_EMAIL;
  const apiSecret = process.env.INSTENT_API_SECRET;
  const statusUrl = process.env.INSTENT_STATUS_URL;

  if (!merchantId || !merchantEmail || !apiSecret || !statusUrl) {
    return res.status(503).json({
      paid: false,
      message: 'InstentPayment status endpoint or credentials are not configured in Vercel yet.'
    });
  }

  try {
    const gwResponse = await fetch(statusUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        merchant_id: merchantId,
        merchant_email: merchantEmail,
        api_secret: apiSecret,
        order_id: orderId
      })
    });

    const data = await gwResponse.json().catch(() => ({}));
    const rawStatus = String(
      data.status || data.payment_status || data.data?.status || data.result?.status || ''
    ).toUpperCase();

    const isPaid = ['PAID', 'SUCCESS', 'COMPLETED', 'CAPTURED'].includes(rawStatus);
    if (!gwResponse.ok || !isPaid) {
      return res.status(200).json({
        paid: false,
        orderId,
        status: rawStatus || 'PENDING',
        message: 'Payment is not confirmed as success yet.'
      });
    }

    const licenseKey = generateLicenseKey(orderId, tier, apiSecret);
    const amountVal = data.amount || data.data?.amount || (tier === 'resell' ? 299 : 99);

    return res.status(200).json({
      paid: true,
      orderId,
      licenseKey,
      amountLabel: `₹${amountVal}`,
      driveUrl: process.env.DELIVERY_DRIVE_URL || ''
    });
  } catch (err) {
    return res.status(500).json({ paid: false, message: err.message || 'Verification failed.' });
  }
};
