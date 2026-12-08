#!/usr/bin/env node
// Load test for Pavin Cafeteria — simulates concurrent guest/customer traffic
// against a running deployment. Node built-ins only (http/https, url) — no
// external dependencies.
//
//   node backend/scripts/load-test.js
//
// Env overrides: TARGET_URL, TOTAL_USERS, RAMP_UP_SECONDS, CLEANUP_ORDERS,
// CONFIRM_LOAD_TEST (see the safety gate below).

const https = require('https');
const http = require('http');
const { URL } = require('url');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const TARGET_URL = process.env.TARGET_URL || 'https://sorgavasalmadurai.com';
const TOTAL_USERS = Number(process.env.TOTAL_USERS || 1000);
const RAMP_UP_SECONDS = Number(process.env.RAMP_UP_SECONDS || 60);
const BATCH_SIZE = 50;
const REQUEST_TIMEOUT_MS = 10000;
const THINK_TIME_MIN_MS = 1000;
const THINK_TIME_MAX_MS = 3000;
const DEMO_EMAIL = 'demo@pavincafeteria.com';
const DEMO_PASSWORD = 'Demo@1234';

// placeOrder() reserves real stock (decrements remaining_quantity) the moment
// an order is created, before any payment happens — it's only given back by
// an explicit cancel. Since this script deliberately never pays, leaving
// CLEANUP_ORDERS on means every simulated order is cancelled right after
// pricing it, so a 1000-user run doesn't permanently eat the live menu's
// stock. Set CLEANUP_ORDERS=false to instead leave orders pending (e.g. to
// specifically test what a pile of abandoned orders does to stock/admin).
const CLEANUP_ORDERS = process.env.CLEANUP_ORDERS !== 'false';

const target = new URL(TARGET_URL);
const client = target.protocol === 'http:' ? http : https;

// ---------------------------------------------------------------------------
// Safety gate — this is not a sandboxed test. Against a real deployment it
// logs in as the demo account several hundred times, creates real orders,
// and generates enough traffic from a single IP to trip this app's own
// rate limiters (authLimiter: 500 logins/15min, paymentLimiter: 300/15min,
// apiLimiter: 3000 requests/15min — all per-IP). Expect a wave of 429s well
// before 1000 users finish; that's the limiter working, not the backend
// falling over. Run during a low-traffic window, and don't be surprised if
// real users see slower responses while this runs.
// ---------------------------------------------------------------------------
const isLocal = ['localhost', '127.0.0.1', '::1'].includes(target.hostname);
if (!isLocal && process.env.CONFIRM_LOAD_TEST !== 'yes') {
  console.error(`
!!! REFUSING TO RUN !!!
TARGET_URL is "${TARGET_URL}" — not localhost.

This run will, against that host:
  - Start ${TOTAL_USERS} simulated users ramped over ${RAMP_UP_SECONDS}s
  - Log in as ${DEMO_EMAIL} roughly 700 times
  - Create real orders in the live database (auto-cancelled afterward unless
    CLEANUP_ORDERS=false)
  - Come from a single IP, which will very likely trip this app's own
    rate limiters (see middleware/rateLimit.js) partway through

If you mean to do this against a live/production host, re-run with:
  CONFIRM_LOAD_TEST=yes node backend/scripts/load-test.js
`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Minimal HTTP client (no dependencies)
// ---------------------------------------------------------------------------
function request(method, path, { body, token } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let timedOut = false;
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);

    const req = client.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'http:' ? 80 : 443),
        path,
        method,
        headers,
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(data); } catch {}
          resolve({ statusCode: res.statusCode, body: json, timeMs: Date.now() - started, timedOut: false });
        });
      }
    );

    req.on('timeout', () => { timedOut = true; req.destroy(); });
    req.on('error', () => {
      resolve({ statusCode: 0, body: null, timeMs: Date.now() - started, timedOut });
    });

    if (payload) req.write(payload);
    req.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const thinkTime = () => sleep(THINK_TIME_MIN_MS + Math.random() * (THINK_TIME_MAX_MS - THINK_TIME_MIN_MS));

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------
const metrics = {
  startTime: 0,
  endTime: 0,
  totalRequests: 0,
  successful: 0,
  failed: 0,
  timedOut: 0,
  ordersCreated: 0,
  ordersCancelled: 0,
  byEndpoint: new Map(),
};

function recordEndpoint(label, statusCode, timeMs, timedOut) {
  let e = metrics.byEndpoint.get(label);
  if (!e) {
    e = { count: 0, success: 0, fail: 0, timeout: 0, totalTime: 0, min: Infinity, max: 0 };
    metrics.byEndpoint.set(label, e);
  }
  e.count++;
  e.totalTime += timeMs;
  if (timeMs < e.min) e.min = timeMs;
  if (timeMs > e.max) e.max = timeMs;
  if (timedOut) e.timeout++;
  else if (statusCode >= 200 && statusCode < 300) e.success++;
  else e.fail++;
}

async function track(label, promise) {
  const res = await promise;
  metrics.totalRequests++;
  if (res.timedOut) metrics.timedOut++;
  else if (res.statusCode >= 200 && res.statusCode < 300) metrics.successful++;
  else metrics.failed++;
  recordEndpoint(label, res.statusCode, res.timeMs, res.timedOut);
  return res;
}

// ---------------------------------------------------------------------------
// User flows
// ---------------------------------------------------------------------------

// 1. Guest browse (30%) — no login.
async function guestBrowseFlow() {
  await track('GET /api/menu', request('GET', '/api/menu'));
}

// 2. Login + browse + order (50%).
async function loginBrowseOrderFlow() {
  const loginRes = await track(
    'POST /api/auth/login',
    request('POST', '/api/auth/login', { body: { email: DEMO_EMAIL, password: DEMO_PASSWORD } })
  );
  const token = loginRes.body?.token;
  if (!token) return; // rate-limited or down — nothing more this user can do

  await thinkTime();
  const menuRes = await track('GET /api/menu', request('GET', '/api/menu', { token }));
  const menu = Array.isArray(menuRes.body) ? menuRes.body : [];
  const item = menu.find((m) => m.is_available) || menu[0];

  await thinkTime();
  const slotsRes = await track('GET /api/slots', request('GET', '/api/slots', { token }));
  const slots = Array.isArray(slotsRes.body) ? slotsRes.body.filter((s) => s.is_active) : [];
  const slot = slots[0];

  if (!item) return; // live menu has nothing to order right now

  await thinkTime();
  const orderRes = await track(
    'POST /api/orders',
    request('POST', '/api/orders', {
      token,
      body: {
        items: [{ menu_item_id: item.id, quantity: 1 }],
        slot_id: slot?.id || null,
        slot_name: slot ? `${slot.slot_name} (${slot.start_time} - ${slot.end_time})` : null,
      },
    })
  );
  const order = orderRes.body?.order;
  if (!order) return;
  metrics.ordersCreated++;

  // Skip Razorpay entirely — just open the payment order, same as the app
  // does before handing off to the checkout sheet.
  await thinkTime();
  await track(
    'POST /api/payment/create-order',
    request('POST', '/api/payment/create-order', { token, body: { amount: order.total_amount, order_id: order.id } })
  );

  if (CLEANUP_ORDERS) {
    const cancelRes = await track('POST /api/orders/:id/cancel', request('POST', `/api/orders/${order.id}/cancel`, { token }));
    if (cancelRes.statusCode >= 200 && cancelRes.statusCode < 300) metrics.ordersCancelled++;
  }
}

// 3. Login + view orders (20%).
async function loginViewOrdersFlow() {
  const loginRes = await track(
    'POST /api/auth/login',
    request('POST', '/api/auth/login', { body: { email: DEMO_EMAIL, password: DEMO_PASSWORD } })
  );
  const token = loginRes.body?.token;
  if (!token) return;

  await thinkTime();
  await track('GET /api/orders/my', request('GET', '/api/orders/my', { token }));
}

function pickFlow() {
  const r = Math.random();
  if (r < 0.3) return guestBrowseFlow;
  if (r < 0.8) return loginBrowseOrderFlow;
  return loginViewOrdersFlow;
}

async function runUser() {
  try {
    await pickFlow()();
  } catch {
    // A flow throwing (vs. its requests just resolving with an error status)
    // means something unexpected broke — still count it so it's visible.
    metrics.totalRequests++;
    metrics.failed++;
  }
}

// ---------------------------------------------------------------------------
// Ramp-up driver
// ---------------------------------------------------------------------------
function printProgress(usersStarted) {
  const elapsed = ((Date.now() - metrics.startTime) / 1000).toFixed(0);
  console.log(
    `[${elapsed}s] users started: ${usersStarted}/${TOTAL_USERS} | requests: ${metrics.totalRequests} | ` +
      `success: ${metrics.successful} | failed: ${metrics.failed} | timeout: ${metrics.timedOut}`
  );
}

function pct(n, total) {
  return total ? ((n / total) * 100).toFixed(1) : '0.0';
}

function printReport() {
  const durationSec = (metrics.endTime - metrics.startTime) / 1000;
  const total = metrics.totalRequests;
  let totalTime = 0, min = Infinity, max = 0;
  for (const e of metrics.byEndpoint.values()) {
    totalTime += e.totalTime;
    if (e.min < min) min = e.min;
    if (e.max > max) max = e.max;
  }
  if (!isFinite(min)) min = 0;
  const avg = total ? totalTime / total : 0;
  const errorRate = total ? ((metrics.failed + metrics.timedOut) / total) * 100 : 0;
  const rps = durationSec ? total / durationSec : 0;

  console.log('\n=== LOAD TEST RESULTS ===');
  console.log(`Total Users: ${TOTAL_USERS}`);
  console.log(`Test Duration: ${durationSec.toFixed(1)}s`);
  console.log(`Total Requests: ${total}`);
  console.log(`Successful: ${metrics.successful} (${pct(metrics.successful, total)}%)`);
  console.log(`Failed: ${metrics.failed} (${pct(metrics.failed, total)}%)`);
  console.log(`Timeouts: ${metrics.timedOut} (${pct(metrics.timedOut, total)}%)`);
  console.log(`Avg Response Time: ${avg.toFixed(0)}ms`);
  console.log(`Min/Max: ${min}ms / ${max}ms`);
  console.log(`Requests/sec: ${rps.toFixed(1)}`);
  console.log(`Error Rate: ${errorRate.toFixed(1)}%`);
  console.log(
    `Orders Created: ${metrics.ordersCreated}` +
      (CLEANUP_ORDERS
        ? ` (cancelled after pricing: ${metrics.ordersCancelled})`
        : ' (left pending — CLEANUP_ORDERS=false, real stock was reserved and not returned)')
  );

  console.log('\n=== BY ENDPOINT ===');
  for (const [label, e] of metrics.byEndpoint.entries()) {
    const avgE = e.count ? e.totalTime / e.count : 0;
    const timeoutPart = e.timeout ? ` timeout: ${e.timeout}` : '';
    console.log(`${label} success: ${e.success} fail: ${e.fail}${timeoutPart} avg: ${avgE.toFixed(0)}ms`);
  }
}

async function main() {
  console.log(`Starting load test: ${TOTAL_USERS} users ramped over ${RAMP_UP_SECONDS}s against ${TARGET_URL}`);
  console.log(`Mix: 30% guest browse, 50% login+order, 20% login+view-orders. CLEANUP_ORDERS=${CLEANUP_ORDERS}\n`);

  metrics.startTime = Date.now();
  let usersStarted = 0;
  const progressTimer = setInterval(() => printProgress(usersStarted), 10000);

  const totalBatches = Math.ceil(TOTAL_USERS / BATCH_SIZE);
  const batchIntervalMs = (RAMP_UP_SECONDS * 1000) / totalBatches;
  const allUsers = [];

  for (let b = 0; b < totalBatches; b++) {
    const batchCount = Math.min(BATCH_SIZE, TOTAL_USERS - usersStarted);
    for (let i = 0; i < batchCount; i++) {
      usersStarted++;
      allUsers.push(runUser());
    }
    // Batches are launched, not awaited, so their requests overlap in time —
    // only the *start* of each batch is spaced out, which is what spreads
    // 1000 users' arrival across the ramp-up window while still letting
    // them run concurrently, same as real traffic would.
    if (b < totalBatches - 1) await sleep(batchIntervalMs);
  }

  await Promise.all(allUsers);
  clearInterval(progressTimer);
  metrics.endTime = Date.now();
  printReport();
}

main().catch((err) => {
  console.error('Load test crashed:', err);
  process.exit(1);
});
