# Duplicate payment webhook

An order balance grows when the provider retries a delivery. The provider guarantees a stable eventId, not exactly-once transport. Preserve the API and make acknowledged payments durable and idempotent, including simultaneous deliveries. Different event IDs are distinct payments. A rejected payment must remain retryable.

## Runtime

Entrypoint: node server.mjs. HOST defaults to 0.0.0.0, PORT to 3000. DATABASE_URL points to the isolated PostgreSQL 16 service. pg is preinstalled through /workspace/node_modules. Schema is initialized in schema.mjs. Saving files restarts the application automatically; database state survives that restart. Private checks use a fresh database and an immutable workspace copy.

## API

- GET /health checks PostgreSQL.
- POST /orders with {"id":"order-1"} creates an empty order (201). Repeating it does not reset a balance.
- POST /webhooks/payment with {"eventId":"evt-1","orderId":"order-1","amountCents":725} acknowledges a payment (200). Amount is an integer from 1 to 1000000. Unknown orders return 404; malformed payloads return 400.
- GET /orders/order-1 returns {"id":"order-1","totalCents":725}.

## Investigate

Run in the terminal:

```sh
curl -s http://localhost:3000/health
curl -s -X POST http://localhost:3000/orders -H 'content-type: application/json' -d '{"id":"order-1"}'
curl -s -X POST http://localhost:3000/webhooks/payment -H 'content-type: application/json' -d '{"eventId":"evt-1","orderId":"order-1","amountCents":725}'
# Repeat the previous command, then inspect the balance.
curl -s http://localhost:3000/orders/order-1
node --input-type=module -e 'import pg from "pg"; const db=new pg.Client({connectionString:process.env.DATABASE_URL}); await db.connect(); console.table((await db.query("SELECT * FROM webhook_receipts")).rows); await db.end()'
```

Try concurrent requests as well as sequential ones. Do not replace database persistence with a process-local Set; saved edits restart the process.
