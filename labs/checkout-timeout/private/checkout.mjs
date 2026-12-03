import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import pg from '/opt/lab/node_modules/pg/lib/index.js';

const target = process.env.TARGET_URL || 'http://app:3000';
const orderId = `check-${randomUUID()}`;
const clientDeadline = 6000; // Transport watchdog only; not a passing-latency threshold.
const blockBudget = 160;
const seedSize = 432000;

async function http(path, options = {}, watchdog = clientDeadline) {
  const response = await fetch(target + path, { ...options, signal: AbortSignal.timeout(watchdog) });
  let body;
  try { body = await response.json(); } catch { throw new Error(`Expected JSON from ${path} (HTTP ${response.status})`); }
  return { status: response.status, body, requestId: response.headers.get('x-request-id') };
}

async function waitForApp() {
  const until = Date.now() + 14000;
  let detail;
  do {
    try {
      const reply = await http('/health', {}, 1000);
      if (reply.status === 200 && reply.body?.ok === true) return;
      detail = `HTTP ${reply.status}`;
    } catch (error) { detail = error.cause?.code || error.message; }
    await pause(200);
  } while (Date.now() < until);
  throw new Error(`App did not become ready at /health (${detail})`);
}

async function checkout(suffix, checkoutKey, cart) {
  const requestId = `${orderId}-${suffix}`;
  const result = await http('/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': checkoutKey, 'x-request-id': requestId },
    body: JSON.stringify(cart)
  });
  assert.equal(result.requestId, requestId, 'Checkout echoes the request ID');
  return result;
}

function receipt(reply, cart, price, status) {
  assert.equal(reply.status, status, 'Unexpected checkout status');
  const { orderId, ...fields } = reply.body;
  assert.ok(Number.isInteger(orderId) && orderId > 0, 'Receipt includes an order number');
  assert.deepEqual(fields, { ...cart, unitCents: price, totalCents: price * cart.quantity }, 'Receipt matches the cart and charge');
  return reply.body;
}

async function publishPrice(db, cart, cents, offset) {
  await db.query(`INSERT INTO price_events (market_id, sku, effective_at, unit_cents)
    VALUES ($1, $2, $3, $4)`, [cart.marketId, cart.sku, new Date(offset), cents]);
}

async function verifyHttp(db) {
  const start = Date.now();
  const fixture = { marketId: randomInt(10000, 90000), sku: randomInt(10000, 90000), quantity: 4 };
  const eventTime = start - 3600000;
  await publishPrice(db, fixture, 1639, eventTime);
  await publishPrice(db, fixture, 1825, eventTime);
  await publishPrice(db, fixture, 3001, start + 3600000);
  const fixtureKey = `${orderId}-fixture`;
  const first = receipt(await checkout('new', fixtureKey, fixture), fixture, 1825, 201);
  await publishPrice(db, fixture, 1917, start - 1800000);
  assert.deepEqual(receipt(await checkout('repeat', fixtureKey, fixture), fixture, 1825, 200), first,
    'Repeating a checkout returns the original receipt after a price change');
  assert.equal((await checkout('conflict', fixtureKey, { ...fixture, quantity: 3 })).status, 409,
    'Different carts cannot reuse an order key');

  const changedKey = `${orderId}-changed`;
  receipt(await checkout('changed-price', changedKey, fixture), fixture, 1917, 201);
  const stocked = { marketId: 4, sku: 117, quantity: 2 };
  const seededPrice = 1200 + ((4 * 1153 + 117 * 119 + 36 * 17) % 9000);
  const sharedKey = `${orderId}-concurrent`;
  const race = await Promise.all([1, 2, 3].map(index => checkout(`concurrent-${index}`, sharedKey, stocked)));
  assert.deepEqual(race.map(reply => reply.status).sort(), [200, 200, 201], 'Concurrent repeats create exactly one checkout');
  const orders = race.map(reply => receipt(reply, stocked, seededPrice, reply.status));
  assert.ok(orders.every(order => order.orderId === orders[0].orderId), 'Concurrent replies identify one receipt');

  assert.equal((await checkout('unknown', `${orderId}-unknown`, { ...fixture, sku: fixture.sku + 1 })).status, 404,
    'An unknown product returns 404');
  assert.equal((await checkout('invalid', `${orderId}-invalid`, { ...stocked, quantity: 0 })).status, 400,
    'An invalid quantity returns 400');
  assert.equal((await checkout('invalid-key', 'bad', stocked)).status, 400, 'Checkout requires a valid key');
  const stored = (await db.query(`SELECT checkout_key, id AS "orderId", market_id AS "marketId", sku, quantity,
    unit_cents AS "unitCents", quantity * unit_cents AS "totalCents" FROM checkout_orders WHERE starts_with(checkout_key, $1)`, [orderId])).rows;
  const byKey = new Map(stored.map(({ checkout_key, ...row }) => [checkout_key, row]));
  assert.equal(stored.length, 3, 'Only the three distinct valid checkouts were persisted');
  assert.deepEqual(byKey.get(fixtureKey), first, 'The original receipt matches the stored order');
  assert.deepEqual(byKey.get(sharedKey), orders[0], 'Concurrent checkouts match one stored order');
  assert.equal(byKey.get(changedKey)?.unitCents, 1917, 'The new receipt uses the new charge');
  return '10 HTTP responses, 3 persisted orders; receipts, pricing and duplicate handling are correct';
}

async function verifyWork(db) {
  const { buildPriceQuery } = await import('/workspace/prices.mjs');
  assert.equal(typeof buildPriceQuery, 'function', 'Documented checkout lookup is callable');
  await db.query('BEGIN READ ONLY');
  try {
    const [row] = (await db.query('SELECT count(*)::int AS count FROM price_events')).rows;
    assert.ok(row.count >= seedSize, 'The representative catalog was retained');
    const today = new Date();
    const samples = [
      { marketId: 1, sku: 1, at: new Date('2025-01-01T00:00:00Z') },
      { marketId: 20, sku: 600, at: today },
      { marketId: 6, sku: 291, at: today },
      { marketId: 16, sku: 432, at: new Date('2024-12-31T00:00:00Z') },
      { marketId: 999, sku: 117, at: today }
    ];
    const observed = [];
    for (const sample of samples) {
      const args = buildPriceQuery(sample);
      assert.ok(typeof args?.text === 'string' && Array.isArray(args?.values), 'Checkout lookup uses the documented input format');
      const expected = (await db.query(`SELECT unit_cents AS "unitCents" FROM price_events
        WHERE market_id = $1 AND sku = $2 AND effective_at <= $3 ORDER BY effective_at DESC, id DESC LIMIT 1`,
      [sample.marketId, sample.sku, sample.at])).rows;
      assert.deepEqual((await db.query(args)).rows, expected, 'Checkout lookup returns the correct effective price or no row');
      const { Plan } = (await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + args.text, args.values)).rows[0]['QUERY PLAN'][0];
      observed.push((Plan['Shared Hit Blocks'] || 0) + (Plan['Shared Read Blocks'] || 0));
    }
    const report = `${samples.length} correct samples; logical blocks per lookup: ${observed.join(', ')} (budget ${blockBudget} each)`;
    assert.ok(observed.every(value => value <= blockBudget), report);
    return report;
  } finally {
    await db.query('ROLLBACK');
  }
}

async function verifyClient() {
  const { submitCheckout } = await import('/workspace/checkout-client.mjs');
  assert.equal(typeof submitCheckout, 'function', 'Documented checkout client is callable');
  const cart = { marketId: 5, sku: 133, quantity: 3 };
  const cases = [
    { outcome: 'success', reply: { status: 201, body: { orderId: 9 } } },
    { outcome: 'success', reply: { status: 200, body: { orderId: 17 } } },
    { outcome: 'error', reply: { status: 404, body: { error: 'Not listed' } } },
    { outcome: 'error', reply: { status: 503, body: { error: 'Could not confirm' } } },
    { outcome: 'timeout', error: () => new DOMException('No response', 'TimeoutError') },
    { outcome: 'error', error: () => new TypeError('Connection interrupted') }
  ];
  const observed = [];
  let correct = 0;
  for (const [index, entry] of cases.entries()) {
    const key = `${orderId}-case-${index}`;
    const requestId = `${key}-submit`;
    let sends = 0;
    let lastId;
    const ids = new Set();
    let preserved = true;
    const result = await submitCheckout({ checkout: { ...cart }, key, requestId, send: async attempt => {
      sends++;
      if (sends > 5) throw new Error('Send guard exceeded');
      preserved &&= attempt.key === key && attempt.checkout?.marketId === cart.marketId &&
        attempt.checkout?.sku === cart.sku && attempt.checkout?.quantity === cart.quantity &&
        typeof attempt.requestId === 'string' && attempt.requestId.startsWith(requestId) && !ids.has(attempt.requestId);
      lastId = attempt.requestId;
      ids.add(lastId);
      if (entry.error) throw entry.error();
      return entry.reply;
    } });
    if (preserved && sends > 0 && result?.outcome === entry.outcome && result.requestId === lastId &&
        (!entry.reply || (result.status === entry.reply.status && JSON.stringify(result.body) === JSON.stringify(entry.reply.body)))) correct++;
    observed.push(sends);
  }
  const report = `${correct}/${cases.length} expected outcomes; sends per case: ${observed.join(', ')} (budget 1 each)`;
  assert.ok(correct === cases.length && observed.every(value => value === 1), report);
  return report;
}

export async function grade() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 8000 });
  try {
    await db.connect();
  } catch (error) {
    console.log(`UNAVAILABLE: Could not open the checker database connection (${error.code || error.message}).`);
    return 2;
  }

  async function assess(label, run) {
    try {
      const report = await run();
      console.log(`PASS: ${label}${report ? ` — ${report}` : ''}`);
      return true;
    } catch (error) {
      console.log(`FAIL: ${label} — ${error.message}`);
      return false;
    }
  }

  try {
    const ready = await assess('Service ready', waitForApp);
    const httpOk = ready && await assess('Checkout behavior', () => verifyHttp(db));
    const workOk = ready && await assess('Data work', () => verifyWork(db));
    const clientOk = await assess('Client completion and send budget', verifyClient);
    return httpOk && workOk && clientOk ? 0 : 1;
  } finally {
    await db.end();
  }
}
