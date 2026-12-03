# Checkout is timing out after tonight's release

Shoppers sometimes see a timeout instead of a confirmation and cannot tell if they placed an order. Tonight's release is the last known change. Reproduce it, restore reliable checkout and note what changed in the evidence. Orders must keep the correct prices and must not be duplicated.

## Reproduce and trace

1. Run `node replay.mjs` in Terminal. It runs two bursts of 30 checkouts against this sandbox, using the same checkout client as Preview. Each replay uses the same carts and new checkout IDs.
2. Find the replay ID in Logs. The suffix `-01-a1` marks the first request for the first checkout. Each `CHECKOUT` line records the HTTP status the service worked toward, elapsed milliseconds, checkout key and whether the caller had already left. `499` means the connection closed before work started; the client doesn't receive that status.
3. Compare the replay after your changes. Counts refer to logical checkouts except “additional sends”, which counts send attempts beyond the first. The p95 is measured from the start to the end of each checkout, including failures. Record before/after evidence in Notes.

Preview is a working storefront, not a load generator. Save your work to restart the app before replaying; wait for `Switchyard Supply checkout ready` in Logs. A new order gets a new checkout key; **Try again** keeps the same key. Replays create sandbox orders only.

## Local tools

The app listens on `http://127.0.0.1:3000` in Terminal. `pg` is installed and `DATABASE_URL` connects to sandbox Postgres. For a quick read-only SQL investigation:

```sh
node --input-type=module -e 'import pg from "pg"; const db = new pg.Client({connectionString: process.env.DATABASE_URL}); await db.connect(); try { console.table((await db.query(process.argv[1])).rows); } finally { await db.end(); }' 'SELECT tablename FROM pg_tables WHERE schemaname = $$public$$'
```

Use `EXPLAIN (ANALYZE, BUFFERS)` with a representative read when comparing database behavior. Analyze runs the statement. Keep the seeded catalog, and make persistent schema changes in startup so Check and Submit use them on a fresh database.

## Behavior to preserve

- `GET /health` is ready after initialization. `POST /api/checkout` accepts JSON `{ "marketId": 1, "sku": 1, "quantity": 2 }` and a unique `Idempotency-Key` header (8–96 letters, digits, underscores or hyphens). `X-Request-Id` is echoed, or the service generates one.
- Success returns `{ orderId, marketId, sku, quantity, unitCents, totalCents }`. The active price is the latest already-effective price in that market for that SKU; for an equal effective time the later event ID wins.
- A fresh order is `201`. An identical checkout with the same key is `200` with the original receipt, even if pricing has changed. A key reused for a different order returns `409`. An unknown market/SKU pair returns `404`; invalid input returns `400`.
- Keep the exports `buildPriceQuery({ marketId, sku, at })` (returns `{text, values}`) in `prices.mjs`, and `submitCheckout({ checkout, key, requestId, send })` in `checkout-client.mjs`. The latter returns an `outcome` (`success`, `timeout` or `error`) and the last request ID; for HTTP replies it also returns `status` and `body`. Both entrypoints are used by the running app, and Check exercises them independently as well as checking real HTTP receipts. Replay timings are evidence, not a grading threshold.
