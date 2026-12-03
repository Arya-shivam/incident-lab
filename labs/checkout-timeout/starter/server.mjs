import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import pg from 'pg';
import { buildPriceQuery } from './prices.mjs';
import { initialize } from './schema.mjs';

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  connectionTimeoutMillis: 5000,
  statement_timeout: 8000
});
db.on('error', error => console.error('Postgres connection:', error.message));
await initialize(db);

const assets = new Map(await Promise.all([
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/store.css', 'store.css', 'text/css; charset=utf-8'],
  ['/store.mjs', 'store.mjs', 'text/javascript; charset=utf-8'],
  ['/checkout-client.mjs', 'checkout-client.mjs', 'text/javascript; charset=utf-8']
].map(async ([url, file, type]) => [url, { type, body: await readFile(new URL(file, import.meta.url)) }])));
const orderFields = 'id AS "orderId", market_id AS "marketId", sku, quantity, unit_cents AS "unitCents"';
const getOrder = `SELECT ${orderFields} FROM checkout_orders WHERE checkout_key = $1`;
const insertOrder = `INSERT INTO checkout_orders (checkout_key, market_id, sku, quantity, unit_cents)
  VALUES ($1, $2, $3, $4, $5) ON CONFLICT (checkout_key) DO NOTHING RETURNING ${orderFields}`;
const idPattern = /^[a-zA-Z0-9_-]{8,96}$/;
const isId = value => typeof value === 'string' && idPattern.test(value);
const integer = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;

function json(res, status, body) {
  if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
  return status;
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';', 1)[0] !== 'application/json') return null;
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2048) return null;
  }
  try { return JSON.parse(body); } catch { return null; }
}

function receipt(res, order, checkout, created) {
  if (order.marketId !== checkout.marketId || order.sku !== checkout.sku || order.quantity !== checkout.quantity) {
    return json(res, 409, { error: 'This checkout key belongs to a different order.' });
  }
  return json(res, created ? 201 : 200, { ...order, totalCents: order.quantity * order.unitCents });
}

async function placeOrder(req, res, key) {
  const checkout = await readJson(req);
  if (!isId(key) || !integer(checkout?.marketId, 2147483647) || !integer(checkout.sku, 2147483647) || !integer(checkout.quantity, 20)) {
    return json(res, 400, { error: 'Provide a checkout key, a market, a product and a quantity from 1 to 20.' });
  }
  const conn = await db.connect();
  try {
    // A connection acquired after the caller left should go to the next request.
    // Once work starts, a dropped connection does not undo the checkout.
    if (res.destroyed) return 499;
    const { marketId, sku, quantity } = checkout;
    const [existing] = (await conn.query(getOrder, [key])).rows;
    if (existing) return receipt(res, existing, checkout, false);

    const [price] = (await conn.query(buildPriceQuery({ marketId, sku, at: new Date() }))).rows;
    if (!price) return json(res, 404, { error: 'This product has no published price in that market.' });
    const [created] = (await conn.query(insertOrder, [key, marketId, sku, quantity, price.unitCents])).rows;
    if (created) return receipt(res, created, checkout, true);

    // A concurrent send won the unique insert. Read its committed receipt.
    const [winner] = (await conn.query(getOrder, [key])).rows;
    return receipt(res, winner, checkout, false);
  } finally {
    conn.release();
  }
}

async function recordReplay(req, res) {
  if (req.socket.remoteAddress !== '127.0.0.1') return json(res, 404, { error: 'Not found.' });
  const report = await readJson(req);
  if (!isId(report?.runId) || typeof report.startedAt !== 'string' || !Number.isFinite(Date.parse(report.startedAt)) ||
      !integer(report.requests, 1000) || ![report.succeeded, report.timeouts, report.retries].every(value => Number.isInteger(value) && value >= 0) ||
      report.succeeded + report.timeouts > report.requests || !Number.isFinite(report.p95Ms) || report.p95Ms < 0) {
    return json(res, 400, { error: 'Invalid replay summary.' });
  }
  const { runId, startedAt, requests, succeeded, timeouts, retries, p95Ms } = report;
  console.log(`INCIDENT_REPLAY ${JSON.stringify({ runId, startedAt, requests, succeeded, timeouts, retries, p95Ms })}`);
  res.writeHead(204).end();
}

createServer(async (req, res) => {
  const path = req.url?.split('?', 1)[0];
  if (req.method === 'POST' && path === '/api/checkout') {
    const key = req.headers['idempotency-key'];
    const requestId = isId(req.headers['x-request-id']) ? req.headers['x-request-id'] : randomUUID();
    const started = performance.now();
    res.setHeader('x-request-id', requestId);
    let status;
    try {
      status = await placeOrder(req, res, key);
    } catch (error) {
      console.error(`CHECKOUT_ERROR ${requestId}: ${error.message}`);
      status = json(res, 503, { error: 'Checkout could not confirm an order.' });
    } finally {
      console.log(`CHECKOUT ${JSON.stringify({ requestId, checkoutKey: isId(key) ? key : null, status,
        ms: Math.round(performance.now() - started), clientGone: !res.writableEnded && res.destroyed })}`);
    }
    return;
  }
  try {
    if (req.method === 'GET' && path === '/health') return json(res, 200, { ok: true });
    if (req.method === 'POST' && path === '/api/replay') return await recordReplay(req, res);
    const asset = req.method === 'GET' && assets.get(path);
    if (asset) return res.writeHead(200, { 'content-type': asset.type, 'cache-control': 'no-store' }).end(asset.body);
    return json(res, 404, { error: 'Not found.' });
  } catch (error) {
    console.error(error.message);
    return json(res, 500, { error: 'Request could not be completed.' });
  }
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => console.log('Switchyard Supply checkout ready'));
