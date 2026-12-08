// Integration tests for order/stock behavior against a running local backend.
//
//   node backend/scripts/test-stock.js
//
// Drives the real API (login, place order, cancel) exactly like the app
// does, and checks ground truth in Postgres directly for stock values.
// Creates one throwaway menu item for the duration of the run and deletes it
// (and every order it created) at the end, regardless of pass/fail.

const axios = require('axios');
const pool = require('../config/db');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3001';
const DEMO_EMAIL = 'demo@pavincafeteria.com';
const DEMO_PASSWORD = 'Demo@1234';

const results = [];
const cleanupOrderIds = new Set();
let TEST_ITEM_ID;
let token;

function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✅ PASS' : '❌ FAIL'} — ${name}`);
  if (detail) console.log(`   ${detail}`);
}

async function setStock(remaining, isUnlimited = false, dailyQuantity = null) {
  await pool.query(
    `UPDATE menu_items SET is_unlimited = $1, remaining_quantity = $2, daily_quantity = $3, is_available = true WHERE id = $4`,
    [isUnlimited, remaining, dailyQuantity, TEST_ITEM_ID]
  );
}

async function getStock() {
  const r = await pool.query(
    'SELECT remaining_quantity, is_unlimited, is_available FROM menu_items WHERE id = $1',
    [TEST_ITEM_ID]
  );
  return r.rows[0];
}

async function api(method, path, { body } = {}) {
  try {
    const res = await axios({
      method,
      url: `${BASE_URL}${path}`,
      data: body,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      validateStatus: () => true, // read status ourselves, don't throw on 4xx/5xx
    });
    return { status: res.status, body: res.data };
  } catch (err) {
    return { status: 0, body: null, error: err.message };
  }
}

async function placeOrder(quantity = 2) {
  return api('post', '/api/orders', { body: { items: [{ menu_item_id: TEST_ITEM_ID, quantity }] } });
}

async function cancelOrder(orderId) {
  return api('post', `/api/orders/${orderId}/cancel`);
}

async function setup() {
  const login = await api('post', '/api/auth/login', { body: { email: DEMO_EMAIL, password: DEMO_PASSWORD } });
  if (!login.body?.token) throw new Error(`Could not log in as demo customer: ${JSON.stringify(login.body)}`);
  token = login.body.token;

  const insert = await pool.query(
    `INSERT INTO menu_items (name, description, price, category, is_available, is_unlimited)
     VALUES ('__TEST_STOCK_ITEM__', 'stock test fixture', 10.00, 'Test', true, false)
     RETURNING id`
  );
  TEST_ITEM_ID = insert.rows[0].id;
  console.log(`Logged in as demo customer. Test fixture item id=${TEST_ITEM_ID}.\n`);
}

async function teardown() {
  for (const id of cleanupOrderIds) {
    await pool.query('DELETE FROM order_items WHERE order_id = $1', [id]);
    await pool.query('DELETE FROM orders WHERE id = $1', [id]);
  }
  if (TEST_ITEM_ID) {
    await pool.query('DELETE FROM order_items WHERE menu_item_id = $1', [TEST_ITEM_ID]);
    await pool.query('DELETE FROM menu_items WHERE id = $1', [TEST_ITEM_ID]);
  }
  console.log(`\nCleaned up: deleted ${cleanupOrderIds.size} test order(s) and the fixture menu item.`);
}

// ---------------------------------------------------------------------------
// Test 1: normal flow — stock reserved at creation, unchanged by payment success
// ---------------------------------------------------------------------------
async function testNormalFlow() {
  await setStock(5);
  const before = await getStock();

  const orderRes = await placeOrder(2);
  if (orderRes.status !== 201) return record('1. Normal order flow', false, `placeOrder failed: ${orderRes.status} ${JSON.stringify(orderRes.body)}`);
  const orderId = orderRes.body.order.id;
  cleanupOrderIds.add(orderId);

  const afterCreate = await getStock();

  // A real Razorpay charge can't be scripted here; verifyPayment/webhook's
  // only stock-relevant effect is flipping payment_status, so that's what we
  // replicate to check stock is untouched by the payment step itself.
  await pool.query(`UPDATE orders SET payment_status = 'paid', status = 'ready' WHERE id = $1`, [orderId]);
  const afterPay = await getStock();

  const pass = before.remaining_quantity === 5 && afterCreate.remaining_quantity === 3 && afterPay.remaining_quantity === 3;
  record('1. Normal order flow', pass,
    `stock: ${before.remaining_quantity} → (order 2) → ${afterCreate.remaining_quantity} → (pay) → ${afterPay.remaining_quantity} (expected 5 → 3 → 3)`);
}

// ---------------------------------------------------------------------------
// Test 2: cancel after modal dismissed — stock restored
// ---------------------------------------------------------------------------
async function testCancelAfterDismiss() {
  await setStock(5);
  const before = await getStock();

  const orderRes = await placeOrder(2);
  if (orderRes.status !== 201) return record('2. Payment cancelled (modal dismissed)', false, `placeOrder failed: ${orderRes.status}`);
  const orderId = orderRes.body.order.id;
  const afterCreate = await getStock();

  const cancelRes = await cancelOrder(orderId);
  const afterCancel = await getStock();

  const pass = before.remaining_quantity === 5 && afterCreate.remaining_quantity === 3
    && cancelRes.status === 200 && afterCancel.remaining_quantity === 5;
  record('2. Payment cancelled (modal dismissed)', pass,
    `stock: ${before.remaining_quantity} → (order 2) → ${afterCreate.remaining_quantity} → (cancel, HTTP ${cancelRes.status}) → ${afterCancel.remaining_quantity} (expected 5 → 3 → 5)`);
}

// ---------------------------------------------------------------------------
// Test 3: payment failed inside Razorpay — same backend path as Test 2.
// Razorpay's payment.failed event is a client-side callback; the app's fix
// for it (Menu.js / Preorder.js / MenuScreen.js) calls this same cancel
// endpoint, so that's the code path being verified here.
// ---------------------------------------------------------------------------
async function testPaymentFailed() {
  await setStock(5);
  const before = await getStock();

  const orderRes = await placeOrder(2);
  if (orderRes.status !== 201) return record('3. Payment failed inside Razorpay', false, `placeOrder failed: ${orderRes.status}`);
  const orderId = orderRes.body.order.id;
  const afterCreate = await getStock();

  // Simulates the frontend's rzp.on('payment.failed', ...) handler, which
  // calls exactly this endpoint.
  const cancelRes = await cancelOrder(orderId);
  const afterCancel = await getStock();

  const pass = before.remaining_quantity === 5 && afterCreate.remaining_quantity === 3
    && cancelRes.status === 200 && afterCancel.remaining_quantity === 5;
  record('3. Payment failed inside Razorpay', pass,
    `stock: ${before.remaining_quantity} → (order 2) → ${afterCreate.remaining_quantity} → (payment.failed → cancel) → ${afterCancel.remaining_quantity} (expected 5 → 3 → 5)`);
}

// ---------------------------------------------------------------------------
// Test 4: double order attempt — two concurrent identical submissions must
// produce exactly one order and one stock deduction.
// ---------------------------------------------------------------------------
async function testDoubleOrder() {
  await setStock(5);
  const before = await getStock();

  const [res1, res2] = await Promise.all([placeOrder(1), placeOrder(1)]);
  const ids = [res1, res2]
    .filter((r) => r.status === 200 || r.status === 201)
    .map((r) => r.body.order.id);
  ids.forEach((id) => cleanupOrderIds.add(id));

  const uniqueIds = new Set(ids);
  const after = await getStock();
  const dbCount = await pool.query(
    "SELECT COUNT(*) FROM orders WHERE id = ANY($1::int[]) AND payment_status != 'cancelled'",
    [ids]
  );

  const pass = before.remaining_quantity === 5 && uniqueIds.size === 1
    && Number(dbCount.rows[0].count) === 1 && after.remaining_quantity === 4;
  record('4. Double order attempt (concurrent double-tap)', pass,
    `two concurrent POST /orders → order ids [${ids.join(', ')}] (${uniqueIds.size} unique), stock ${before.remaining_quantity} → ${after.remaining_quantity} (expected 1 unique order, stock 5 → 4)`);
}

// ---------------------------------------------------------------------------
// Test 5: stock limit enforcement — ordering more than available is rejected
// ---------------------------------------------------------------------------
async function testStockLimit() {
  await setStock(2);
  const before = await getStock();

  const orderRes = await placeOrder(3);
  const after = await getStock();

  const pass = before.remaining_quantity === 2 && orderRes.status === 400
    && /Only 2/.test(orderRes.body?.message || '') && after.remaining_quantity === 2;
  record('5. Stock limit enforcement', pass,
    `stock=2, ordered 3 → HTTP ${orderRes.status} "${orderRes.body?.message}", stock unchanged at ${after.remaining_quantity} (expected 400 "Only 2 ...", stock stays 2)`);
}

// ---------------------------------------------------------------------------
// Test 6: unlimited items — no stock tracking
// ---------------------------------------------------------------------------
async function testUnlimited() {
  await setStock(null, true);
  const before = await getStock();

  const orderRes = await placeOrder(7);
  if (orderRes.status === 201) cleanupOrderIds.add(orderRes.body.order.id);
  const after = await getStock();

  const pass = before.is_unlimited === true && before.remaining_quantity === null
    && orderRes.status === 201 && after.remaining_quantity === null && after.is_unlimited === true;
  record('6. Unlimited items', pass,
    `is_unlimited=true, ordered 7 → HTTP ${orderRes.status}, remaining_quantity stays ${after.remaining_quantity} (expected 201, stays null)`);
}

async function main() {
  await setup();
  try {
    await testNormalFlow();
    await testCancelAfterDismiss();
    await testPaymentFailed();
    await testDoubleOrder();
    await testStockLimit();
    await testUnlimited();
  } finally {
    await teardown();
    await pool.end();
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n=== ${passed}/${results.length} passed ===`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('Test run crashed:', err);
  process.exit(1);
});
