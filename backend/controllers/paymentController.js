const Razorpay = require('razorpay');
const crypto = require('crypto');
const pool = require('../config/db');

// TEST credentials (RAZORPAY_KEY_ID / _SECRET) — used by the mobile app, which
// stays in Razorpay test mode for App Store / Play Store review.
// LIVE credentials (RAZORPAY_LIVE_KEY_ID / _SECRET) — used by the public web
// checkout. If the live pair is not configured everything falls back to test.
const KEY_ID = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const LIVE_KEY_ID = process.env.RAZORPAY_LIVE_KEY_ID;
const LIVE_KEY_SECRET = process.env.RAZORPAY_LIVE_KEY_SECRET;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;

const testRazorpay = new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET });
const liveRazorpay =
  LIVE_KEY_ID && LIVE_KEY_SECRET
    ? new Razorpay({ key_id: LIVE_KEY_ID, key_secret: LIVE_KEY_SECRET })
    : null;

// Browser origins that run the LIVE web checkout. Anything else (notably the
// native app, which sends no Origin header) is treated as the TEST client.
const WEB_ORIGINS = [
  'https://sorgavasalmadurai.com',
  'https://www.sorgavasalmadurai.com',
];

// Picks the Razorpay context (SDK instance + matching key id/secret) for a
// request. Web requests from our site → live; everything else → test.
// NOTE: Razorpay order ids are `order_<id>` in BOTH modes — there is no
// `order_test_` prefix to key off — so the request origin is the discriminator,
// and it must match whatever `createOrder` used for the same order.
function getRazorpayInstance(req) {
  const origin = String(req.headers.origin || req.headers.referer || '');
  const isWeb = WEB_ORIGINS.some((o) => origin === o || origin.startsWith(`${o}/`));
  if (liveRazorpay) {
    return { instance: liveRazorpay, keyId: LIVE_KEY_ID, keySecret: LIVE_KEY_SECRET, mode: 'live' };
  }
  return { instance: testRazorpay, keyId: KEY_ID, keySecret: KEY_SECRET, mode: 'test' };
}

const timingSafeEqual = (a, b) => {
  const ba = Buffer.from(a || '', 'utf8');
  const bb = Buffer.from(b || '', 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

exports.getRazorpayInstance = getRazorpayInstance;

// Create a Razorpay order for an existing DB order the caller owns.
// The amount comes from the DB, never from the client.
exports.createOrder = async (req, res) => {
  const { order_id } = req.body;
  const userId = req.user.id;
  const rzp = getRazorpayInstance(req);
  try {
    const dbRes = await pool.query(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [order_id, userId]
    );
    const order = dbRes.rows[0];
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.payment_status === 'paid') {
      return res.status(409).json({ message: 'Order is already paid' });
    }

    const amountPaise = Math.round(Number(order.total_amount) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ message: 'Invalid order amount' });
    }

    const rzpOrder = await rzp.instance.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `order_${order.id}`,
      notes: { order_id: String(order.id), user_id: String(userId) },
    });

    await pool.query('UPDATE orders SET razorpay_order_id = $1 WHERE id = $2', [
      rzpOrder.id,
      order.id,
    ]);

    res.json({
      razorpay_order_id: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      key_id: rzp.keyId,
    });
  } catch (err) {
    console.error('createOrder error:', err.message);
    res.status(500).json({ message: 'Could not start payment' });
  }
};

// Client-side confirmation. Signature is verified AND cross-checked against the
// Razorpay order (amount + linkage). The webhook remains the source of truth.
exports.verifyPayment = async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, order_id } = req.body;
  const userId = req.user.id;
  const rzp = getRazorpayInstance(req);
  try {
    const dbRes = await pool.query(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [order_id, userId]
    );
    const order = dbRes.rows[0];
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (order.razorpay_order_id !== razorpay_order_id) {
      return res.status(400).json({ message: 'Payment does not match this order' });
    }

    // Verify with the same key pair the order was created under (live for web,
    // test for the mobile app).
    const expected = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    if (!timingSafeEqual(expected, razorpay_signature)) {
      return res.status(400).json({ message: 'Payment verification failed' });
    }

    // Confirm with Razorpay that the payment is actually captured for the right amount.
    const rzpOrder = await rzp.instance.orders.fetch(razorpay_order_id);
    const expectedPaise = Math.round(Number(order.total_amount) * 100);
    if (rzpOrder.amount_paid < expectedPaise || rzpOrder.status !== 'paid') {
      return res.status(400).json({ message: 'Payment not completed' });
    }

    await pool.query(
      `UPDATE orders
       SET payment_status = 'paid', razorpay_payment_id = $1, amount_paid = $2
       WHERE id = $3 AND payment_status <> 'paid'`,
      [razorpay_payment_id, (rzpOrder.amount_paid / 100).toFixed(2), order.id]
    );

    res.json({ success: true, message: 'Payment verified' });
  } catch (err) {
    console.error('verifyPayment error:', err.message);
    res.status(500).json({ message: 'Payment verification failed' });
  }
};

// Razorpay webhook - authoritative payment status. Mount with express.raw().
exports.webhook = async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const expected = crypto
      .createHmac('sha256', WEBHOOK_SECRET || '')
      .update(req.body) // raw Buffer
      .digest('hex');
    if (!WEBHOOK_SECRET || !timingSafeEqual(expected, signature)) {
      return res.status(400).json({ message: 'Invalid signature' });
    }

    const event = JSON.parse(req.body.toString('utf8'));
    const entity =
      event?.payload?.payment?.entity || event?.payload?.order?.entity || {};
    const rzpOrderId = entity.order_id || entity.id;

    if (event.event === 'payment.captured' && rzpOrderId) {
      await pool.query(
        `UPDATE orders
         SET payment_status = 'paid',
             razorpay_payment_id = COALESCE($2, razorpay_payment_id),
             amount_paid = $3
         WHERE razorpay_order_id = $1 AND payment_status <> 'paid'`,
        [rzpOrderId, entity.id || null, entity.amount ? (entity.amount / 100).toFixed(2) : null]
      );
    }

    res.json({ received: true });
  } catch (err) {
    console.error('webhook error:', err.message);
    res.status(500).json({ message: 'Webhook processing failed' });
  }
};
