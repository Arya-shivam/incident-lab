import {db} from './schema.mjs';
import {buildOrderQuery} from './orders.mjs';
try {
  const query = buildOrderQuery({customerId: Number(process.argv[2] || 42), limit: 20});
  console.log(query);
  console.dir((await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + query.text, query.values)).rows[0]['QUERY PLAN'], {depth: null});
} finally { await db.end(); }
