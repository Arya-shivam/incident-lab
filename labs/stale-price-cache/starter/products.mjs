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
export async function readProduct(id) {
  const cached = await cache.get('product:' + id);
  if (cached !== null) return {product: JSON.parse(cached), cacheHit: true};
  const product = (await db.query(selectProduct, [id])).rows[0];
  if (!product) return null;
  await cache.set('product:' + id, JSON.stringify(product), {EX: 300});
  return {product, cacheHit: false};
}
export async function updatePrice(id, priceCents) {
  return (await db.query('UPDATE products SET price_cents=$1 WHERE id=$2 RETURNING id, price_cents AS "priceCents", currency', [priceCents, id])).rows[0] || null;
}
