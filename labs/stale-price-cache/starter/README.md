# Stale catalog prices

Support sees the new price in the edit response but shoppers still see the old price. PostgreSQL is authoritative; Redis should accelerate reads, not change their meaning. After a successful PATCH completes, subsequent GETs must return the new price without waiting for a TTL. Preserve caching and isolate SKUs.

## Runtime and API

Run node server.mjs. HOST defaults to 0.0.0.0 and PORT to 3000. DATABASE_URL uses PostgreSQL 16; REDIS_URL uses Redis 7. pg and redis are preinstalled. products.mjs creates its table and seeds sku-one (1999 cents) and sku-two (3499 cents) without overwriting existing edits. Saving source restarts the app.

- GET /health checks both dependencies.
- GET /products/sku-one returns {"id":"sku-one","priceCents":1999,"currency":"USD"}; X-Cache is HIT or MISS. Repeated reads must use the cache.
- PATCH /products/sku-one accepts {"priceCents":2150} and returns the updated product. Prices are integers from 0 through 10000000. Invalid input returns 400, missing products 404.
- Cache entries currently use product:<id> with a 300-second TTL. There is one application process; investigate concurrent cache fills too.

## Investigate

```sh
curl -i http://localhost:3000/products/sku-one
curl -i http://localhost:3000/products/sku-one
curl -s -X PATCH http://localhost:3000/products/sku-one -H 'content-type: application/json' -d '{"priceCents":2150}'
curl -i http://localhost:3000/products/sku-one
node --input-type=module -e 'import {createClient} from "redis"; const r=createClient({url:process.env.REDIS_URL}); await r.connect(); console.log(await r.get("product:sku-one"), await r.ttl("product:sku-one")); await r.quit()'
node --input-type=module -e 'import pg from "pg"; const db=new pg.Client({connectionString:process.env.DATABASE_URL}); await db.connect(); console.table((await db.query("SELECT * FROM products")).rows); await db.end()'
```

Compare the write response, database row and cached representation before changing TTLs. Private checks start with fresh services.
