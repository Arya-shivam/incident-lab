import {serve, json, body} from './http.mjs';
import {db, cache, readProduct, updatePrice} from './products.mjs';
serve(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') { await db.query('SELECT 1'); await cache.ping(); return json(res, 200, {ok: true}); }
  if (req.method === 'GET' && url.pathname === '/') return json(res, 200, {service: 'Price catalog', docs: 'Read README.md; GET and PATCH /products/sku-one'});
  const match = /^\/products\/([a-zA-Z0-9_-]+)$/.exec(url.pathname);
  if (!match) return json(res, 404, {error: 'Route not found'});
  const id = match[1];
  if (req.method === 'GET') {
    const result = await readProduct(id);
    if (!result) return json(res, 404, {error: 'Product not found'});
    res.setHeader('x-cache', result.cacheHit ? 'HIT' : 'MISS');
    return json(res, 200, result.product);
  }
  if (req.method === 'PATCH') {
    const {priceCents} = await body(req);
    if (!Number.isSafeInteger(priceCents) || priceCents < 0 || priceCents > 10000000) return json(res, 400, {error: 'priceCents must be an integer from 0 to 10000000'});
    const product = await updatePrice(id, priceCents);
    return json(res, product ? 200 : 404, product || {error: 'Product not found'});
  }
  json(res, 405, {error: 'Method not allowed'});
});
