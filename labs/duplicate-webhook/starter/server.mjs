import {serve, json, body} from './http.mjs';
import {db} from './schema.mjs';
import {applyPayment} from './handler.mjs';
serve(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') { await db.query('SELECT 1'); return json(res, 200, {ok: true}); }
  if (req.method === 'GET' && url.pathname === '/') return json(res, 200, {service: 'Payment webhook receiver', docs: 'Read README.md; POST /orders, POST /webhooks/payment, GET /orders/:id'});
  if (req.method === 'POST' && url.pathname === '/orders') {
    const {id} = await body(req);
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return json(res, 400, {error: 'id must be 1-100 letters, digits, underscores or hyphens'});
    await db.query('INSERT INTO webhook_orders(id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [id]);
    return json(res, 201, {id});
  }
  if (req.method === 'GET' && url.pathname.startsWith('/orders/')) {
    const result = await db.query('SELECT id, total_cents AS "totalCents" FROM webhook_orders WHERE id = $1', [decodeURIComponent(url.pathname.slice(8))]);
    return json(res, result.rowCount ? 200 : 404, result.rows[0] || {error: 'Order not found'});
  }
  if (req.method === 'POST' && url.pathname === '/webhooks/payment') {
    const payload = await body(req);
    if (typeof payload.eventId !== 'string' || !payload.eventId || payload.eventId.length > 100 || typeof payload.orderId !== 'string' || !payload.orderId || !Number.isSafeInteger(payload.amountCents) || payload.amountCents <= 0 || payload.amountCents > 1000000) return json(res, 400, {error: 'Provide eventId, orderId and positive integer amountCents <= 1000000'});
    return json(res, 200, await applyPayment(payload));
  }
  json(res, 404, {error: 'Route not found'});
});
