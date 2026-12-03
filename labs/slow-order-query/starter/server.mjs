import {serve, json} from './http.mjs';
import {db} from './schema.mjs';
import {buildOrderQuery} from './orders.mjs';
serve(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') { await db.query('SELECT 1'); return json(res, 200, {ok: true}); }
  if (req.method === 'GET' && url.pathname === '/') return json(res, 200, {service: 'Customer order history', docs: 'Read README.md; GET /orders?customerId=42&limit=20&explain=1'});
  if (req.method !== 'GET' || url.pathname !== '/orders') return json(res, 404, {error: 'Route not found'});
  const customerId = Number(url.searchParams.get('customerId'));
  const limit = Number(url.searchParams.get('limit') || 20);
  if (!Number.isSafeInteger(customerId) || customerId < 1 || customerId > 1000000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) return json(res, 400, {error: 'customerId must be 1..1000000 and limit 1..100'});
  const query = buildOrderQuery({customerId, limit});
  const result = await db.query(query);
  const response = {orders: result.rows};
  if (url.searchParams.get('explain') === '1') response.plan = (await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + query.text, query.values)).rows[0]['QUERY PLAN'][0];
  json(res, 200, response);
});
