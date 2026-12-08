require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { loadSecrets } = require('../config/secrets');
const { Pool } = require('pg');
const Razorpay = require('razorpay');

async function main() {
  await loadSecrets();

  const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  const razorpayClients = [];
  if (process.env.RAZORPAY_LIVE_KEY_ID && process.env.RAZORPAY_LIVE_KEY_SECRET) {
    razorpayClients.push(
      new Razorpay({
        key_id: process.env.RAZORPAY_LIVE_KEY_ID,
        key_secret: process.env.RAZORPAY_LIVE_KEY_SECRET,
      })
    );
  }
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    razorpayClients.push(
      new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      })
    );
  }

  async function fetchPaymentsAnyMode(orderId) {
    let lastErr = null;
    for (const rzp of razorpayClients) {
      try {
        return await rzp.orders.fetchPayments(orderId);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('No Razorpay keys configured');
  }

  async function getRazorpayStatus(orderId) {
    try {
      const payments = await fetchPaymentsAnyMode(orderId);
      if (!payments.items || payments.items.length === 0) return { status: 'no_payment', payment: null };
      const captured = payments.items.find((p) => p.status === 'captured');
      if (captured) return { status: 'captured', payment: captured };
      const pending = payments.items.find((p) => p.status === 'authorized' || p.status === 'created');
      if (pending) return { status: 'in_progress', payment: pending };
      return { status: payments.items[0].status, payment: payments.items[0] };
    } catch (err) {
      console.error(`[RZP] Error fetching order ${orderId}:`, err.message);
      return { status: 'error', payment: null };
    }
  }

  const client = await pool.connect();
  console.log(`\n[${new Date().toISOString()}] Starting meal plan payment sync...`);

  try {
    const { rows: subscriptions } = await client.query(`
      SELECT s.id, s.user_id, s.subscriber_name, s.email, s.meal_plan_id,
             s.payment_status, s.status, s.amount_paid, s.razorpay_order_id, s.created_at,
             COALESCE(w.balance, 0) as wallet_balance
      FROM meal_plan_subscriptions s
      LEFT JOIN meal_plan_wallet w ON w.user_id = s.user_id
      JOIN meal_plans mp ON mp.id = s.meal_plan_id
      WHERE s.razorpay_order_id IS NOT NULL
        AND (
          s.payment_status = 'pending'
          OR (
            s.payment_status = 'paid'
            AND s.amount_paid > 0
            AND NOT EXISTS (
              SELECT 1 FROM meal_plan_wallet_transactions tx
              WHERE tx.subscription_id = s.id AND tx.type = 'credit_subscription'
            )
          )
        )
      ORDER BY s.id
    `);

    if (subscriptions.length === 0) {
      console.log('[SYNC] No subscriptions need checking. All good!');
      return;
    }

    console.log(`[SYNC] Found ${subscriptions.length} subscriptions to check.`);
    let activated = 0, deleted = 0, errors = 0, skipped = 0;

    for (const sub of subscriptions) {
      const { status: rzpStatus, payment } = await getRazorpayStatus(sub.razorpay_order_id);
      console.log(`[CHECK] ID=${sub.id} name="${sub.subscriber_name}" db=${sub.payment_status} rzp=${rzpStatus} wallet=Rs${sub.wallet_balance}`);

      if (rzpStatus === 'captured') {
        try {
          await client.query('BEGIN');
          await client.query('SELECT id FROM meal_plan_subscriptions WHERE id = $1 FOR UPDATE', [sub.id]);
          await client.query(
            `UPDATE meal_plan_subscriptions
             SET payment_status = 'paid', status = 'active',
                 razorpay_payment_id = COALESCE(razorpay_payment_id, $2)
             WHERE id = $1`,
            [sub.id, payment?.id || null]
          );
          const { rows: existingTx } = await client.query(
            `SELECT id FROM meal_plan_wallet_transactions WHERE subscription_id = $1 AND type = 'credit_subscription'`,
            [sub.id]
          );
          if (existingTx.length === 0 && Number(sub.amount_paid) > 0) {
            await client.query(
              `INSERT INTO meal_plan_wallet (user_id, balance) VALUES ($1, $2)
               ON CONFLICT (user_id) DO UPDATE SET balance = meal_plan_wallet.balance + $2, updated_at = NOW()`,
              [sub.user_id, sub.amount_paid]
            );
            await client.query(
              `INSERT INTO meal_plan_wallet_transactions (user_id, subscription_id, amount, type, reason, created_at)
               VALUES ($1, $2, $3, 'credit_subscription', 'Plan subscription payment - auto sync', NOW())`,
              [sub.user_id, sub.id, sub.amount_paid]
            );
          }
          await client.query('COMMIT');
          console.log(`  ACTIVATED ID=${sub.id} "${sub.subscriber_name}" wallet credited Rs${sub.amount_paid}`);
          activated++;
        } catch (err) {
          await client.query('ROLLBACK');
          console.error(`  ERROR activating ID=${sub.id}:`, err.message);
          errors++;
        }
      } else if ((rzpStatus === 'failed' || rzpStatus === 'no_payment') && sub.payment_status === 'pending') {
        const ageMs = Date.now() - new Date(sub.created_at).getTime();
        if (ageMs < 30 * 60 * 1000) {
          console.log(`  SKIPPED ID=${sub.id} "${sub.subscriber_name}" checkout still within 30m grace period`);
          skipped++;
          continue;
        }
        try {
          await client.query('BEGIN');
          await client.query(`DELETE FROM meal_plan_wallet_transactions WHERE subscription_id = $1`, [sub.id]);
          await client.query(`DELETE FROM meal_plan_days WHERE subscription_id = $1`, [sub.id]);
          await client.query(`DELETE FROM meal_plan_subscriptions WHERE id = $1 AND payment_status = 'pending'`, [sub.id]);
          await client.query('COMMIT');
          console.log(`  DELETED ID=${sub.id} "${sub.subscriber_name}" (rzp=${rzpStatus})`);
          deleted++;
        } catch (err) {
          await client.query('ROLLBACK');
          console.error(`  ERROR deleting ID=${sub.id}:`, err.message);
          errors++;
        }
      } else {
        console.log(`  SKIPPED ID=${sub.id} rzp=${rzpStatus}`);
        skipped++;
      }
    }
    console.log(`\n[SYNC COMPLETE] Activated: ${activated} | Deleted: ${deleted} | Skipped: ${skipped} | Errors: ${errors}`);
  } catch (err) {
    console.error('[SYNC] Fatal error:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(console.error);
