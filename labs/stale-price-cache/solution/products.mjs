import pg from 'pg';
import {createClient} from 'redis';
export const db = new pg.Pool({connectionString: process.env.DATABASE_URL});
export const cache = createClient({url: process.env.REDIS_URL});
cache.on('error', error => console.error('Redis:', error.message));
await cache.connect();
await db.query(`CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'USD'
);
INSERT INTO products(id, price_cents) VALUES ('sku-one',1999),('sku-two',3499)
ON CONFLICT (id) DO NOTHING`);
const selectProduct = 'SELECT id, price_cents AS "priceCents", currency FROM products WHERE id=$1';
// This lab has one application process. Serialize cache fills and mutations per SKU,
// so a read that began before a write cannot repopulate the old value after invalidation.
const pending = new Map();
function serial(id, operation) {
  const previous = pending.get(id) || Promise.resolve();
  const result = previous.then(operation);
  const settled = result.then(() => undefined, () => undefined);
  pending.set(id, settled);
  void settled.then(() => { if (pending.get(id) === settled) pending.delete(id); });
  return result;
}
export function readProduct(id) {
  return serial(id, async () => {
    const cached = await cache.get('product:' + id);
    if (cached !== null) return {product: JSON.parse(cached), cacheHit: true};
    const product = (await db.query(selectProduct, [id])).rows[0];
    if (!product) return null;
    await cache.set('product:' + id, JSON.stringify(product), {EX: 300});
    return {product, cacheHit: false};
  });
}
export function updatePrice(id, priceCents) {
  return serial(id, async () => {
    const product = (await db.query('UPDATE products SET price_cents=$1 WHERE id=$2 RETURNING id, price_cents AS "priceCents", currency', [priceCents, id])).rows[0];
    if (!product) return null;
    await cache.del('product:' + id);
    return product;
  });
}
