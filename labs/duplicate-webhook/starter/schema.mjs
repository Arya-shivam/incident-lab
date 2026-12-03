import pg from 'pg';
export const db = new pg.Pool({connectionString: process.env.DATABASE_URL});
await db.query(`CREATE TABLE IF NOT EXISTS webhook_orders (
  id text PRIMARY KEY, total_cents integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0)
);
CREATE TABLE IF NOT EXISTS webhook_receipts (
  event_id text PRIMARY KEY, order_id text NOT NULL REFERENCES webhook_orders(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0), received_at timestamptz NOT NULL DEFAULT now()
)`);
