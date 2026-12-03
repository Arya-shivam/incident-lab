# Slow customer order history

The endpoint returns the right orders but examines most of the table for one customer's history. Tune database work, not a wall-clock threshold. Keep all 120000 seeded orders, correct filtering and deterministic newest-first ordering. Preserve the exported buildOrderQuery({customerId, limit}) contract in orders.mjs: return {text, values}, using SQL parameters; the live endpoint and private checker both execute it. Safe alternative query and index strategies are welcome.

## Runtime and data

Entrypoint: node server.mjs, HOST=0.0.0.0 and PORT=3000 by default. DATABASE_URL is PostgreSQL 16. pg is preinstalled. schema.mjs creates orders and seeds 120000 rows across 1000 customers; it does not reset existing data. Add persistent, idempotent schema changes here so they also run on a fresh check database. Saving files restarts the application.

orders fields: id, customer_id, status, total_cents, created_at. Customer 42 owns 120 orders. No external migration command is required.

## API

- GET /health checks the database.
- GET /orders?customerId=42&limit=20 returns {"orders":[...]}; rows have id, customerId, status, totalCents, createdAt (ISO timestamp).
- customerId: integer 1..1000000. limit: integer 1..100, default 20. Unknown customers return an empty array. Bad inputs return 400.
- Add &explain=1 to include an actual PostgreSQL EXPLAIN ANALYZE plan with buffer counts. It executes the query again for measurement.

## Investigate

```sh
curl -s 'http://localhost:3000/orders?customerId=42&limit=20&explain=1'
node explain.mjs 42
node --input-type=module -e 'import pg from "pg"; const db=new pg.Client({connectionString:process.env.DATABASE_URL}); await db.connect(); console.table((await db.query("SELECT indexname,indexdef FROM pg_indexes WHERE tablename=$1",["orders"])).rows); await db.end()'
```

Save a before plan and compare node types, shared buffers and rows discarded after your change. Do not disable sequential scans globally, shrink the seed, special-case a customer, or cache a precomputed response. Checks execute your parameterized SQL directly against fresh services and exercise several customers. Efficient plans must touch at most 200 shared buffers and discard fewer than 2000 rows; elapsed milliseconds are not graded.
