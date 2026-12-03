import pg from 'pg';
export const db = new pg.Pool({connectionString: process.env.DATABASE_URL});
await db.query(`CREATE TABLE IF NOT EXISTS orders (
  id integer PRIMARY KEY, customer_id integer NOT NULL, status text NOT NULL,
  total_cents integer NOT NULL, created_at timestamptz NOT NULL
);
INSERT INTO orders(id, customer_id, status, total_cents, created_at)
SELECT g, ((g-1) % 1000)+1, CASE WHEN g % 3=0 THEN 'pending' ELSE 'paid' END,
       500+(g % 25000), timestamptz '2025-01-01 00:00:00+00' + g * interval '1 second'
FROM generate_series(1,120000) AS g
WHERE NOT EXISTS (SELECT 1 FROM orders LIMIT 1)
ON CONFLICT (id) DO NOTHING`);
await db.query('ANALYZE orders');
// Match the equality predicate and the deterministic newest-first order.
await db.query('CREATE INDEX IF NOT EXISTS orders_customer_newest ON orders(customer_id, created_at DESC, id DESC)');
await db.query('ANALYZE orders');
