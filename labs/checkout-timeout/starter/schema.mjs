export async function initialize(db) {
  await db.query(`
    BEGIN;
    CREATE TABLE IF NOT EXISTS price_events (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      market_id integer NOT NULL,
      sku integer NOT NULL,
      effective_at timestamptz NOT NULL,
      unit_cents integer NOT NULL CHECK (unit_cents > 0)
    );
    CREATE TABLE IF NOT EXISTS checkout_orders (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      checkout_key text NOT NULL UNIQUE,
      market_id integer NOT NULL,
      sku integer NOT NULL,
      quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
      unit_cents integer NOT NULL CHECK (unit_cents > 0)
    );
    DO $seed$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM price_events) THEN
        INSERT INTO price_events (market_id, sku, effective_at, unit_cents)
        SELECT market, sku, timestamptz '2025-01-01 00:00:00+00' + (revision - 1) * interval '1 day',
               1200 + ((market * 1153 + sku * 119 + revision * 17) % 9000)
        FROM generate_series(1, 36) AS revision
        CROSS JOIN generate_series(1, 20) AS market
        CROSS JOIN generate_series(1, 600) AS sku;
        ANALYZE price_events;
      END IF;
    END;
    $seed$;
    CREATE INDEX IF NOT EXISTS price_events_lookup ON price_events (market_id, sku, effective_at DESC, id DESC);
    COMMIT;
  `);
}
