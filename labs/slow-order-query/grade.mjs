import assert from 'node:assert/strict';
const target = process.env.TARGET_URL || 'http://app:3000';
const deadline = setTimeout(() => { console.error('FAIL: grading exceeded 28 seconds'); process.exit(1); }, 28000);
async function request(path, options = {}) {
  const response = await fetch(target + path, {...options, signal: AbortSignal.timeout(2500)});
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return {status: response.status, data, headers: response.headers};
}
async function ready(path = '/health') {
  const until = Date.now() + 8000;
  let last = 'No response';
  do {
    try {
      const response = await request(path);
      if (response.status === 200) { console.log('PASS: application reachable at ' + target + path); return; }
      last = 'HTTP ' + response.status + ': ' + JSON.stringify(response.data);
    } catch (error) { last = error.message; }
    await new Promise(resolve => setTimeout(resolve, 200));
  } while (Date.now() < until);
  throw new Error('Application not ready on expected port 3000: ' + last);
}
function check(condition, message) { assert.ok(condition, message); console.log('PASS: ' + message); }
function send(method, data) { return {method, headers: {'content-type': 'application/json'}, body: JSON.stringify(data)}; }
async function main() {
  await ready();
  const {default: pg} = await import('/workspace/node_modules/pg/lib/index.js');
  const {buildOrderQuery} = await import('/workspace/orders.mjs');
  check(typeof buildOrderQuery === 'function', 'Documented query-builder export remains available');
  const db = new pg.Client({connectionString: process.env.DATABASE_URL, statement_timeout: 4000});
  await db.connect();
  try {
    const count = Number((await db.query('SELECT count(*) FROM orders')).rows[0].count);
    check(count >= 120000, 'Representative dataset is retained (at least 120000 orders)');
    // Record the original full-table strategy independently of candidate-selected indexes.
    await db.query('SET enable_indexscan=off; SET enable_indexonlyscan=off; SET enable_bitmapscan=off');
    const before = (await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM orders WHERE customer_id::text = $1 ORDER BY created_at DESC, id DESC LIMIT 20`, ['42'])).rows[0]['QUERY PLAN'][0];
    console.log('BASELINE full-table plan:', JSON.stringify(before.Plan));
    await db.query('RESET enable_indexscan; RESET enable_indexonlyscan; RESET enable_bitmapscan');
    for (const customerId of [42, 789, 1, 999999]) {
      const limit = customerId === 789 ? 7 : 20;
      const query = buildOrderQuery({customerId, limit});
      check(typeof query.text === 'string' && Array.isArray(query.values), 'Query builder provides SQL and bound values');
      const actual = (await db.query(query)).rows;
      const expected = (await db.query('SELECT id, customer_id AS "customerId", status, total_cents AS "totalCents", created_at AS "createdAt" FROM orders WHERE customer_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2', [customerId, limit])).rows;
      assert.deepEqual(actual, expected, 'Query correctness for customer ' + customerId);
      console.log('PASS: exact rows, fields and ordering for customer ' + customerId);
      const api = await request('/orders?customerId=' + customerId + '&limit=' + limit);
      check(api.status === 200, 'Order API succeeds for customer ' + customerId);
      assert.deepEqual(api.data.orders, JSON.parse(JSON.stringify(expected)), 'API must use correct query semantics');
      const explained = (await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + query.text, query.values)).rows[0]['QUERY PLAN'][0];
      console.log('CANDIDATE plan for customer ' + customerId + ':', JSON.stringify(explained.Plan));
      // Buffer work is independent of machine speed or whether pages are already cached.
      const blocks = (explained.Plan['Shared Hit Blocks'] || 0) + (explained.Plan['Shared Read Blocks'] || 0);
      check(blocks <= 200, 'Bounded data access (<=200 shared buffers, observed ' + blocks + ') for customer ' + customerId);
      const discarded = node => (node['Rows Removed by Filter'] || 0) * (node['Actual Loops'] || 1) + (node.Plans || []).reduce((sum, child) => sum + discarded(child), 0);
      check(discarded(explained.Plan) < 2000, 'No full-table filtering hidden behind a small result');
    }
    check((await request('/orders?customerId=42&limit=101')).status === 400, 'Unbounded result limit rejected');
    check((await request('/orders?customerId=42%20OR%201%3D1')).status === 400, 'Invalid customer identifier rejected');
  } finally { await db.end(); }

}
main().then(() => { clearTimeout(deadline); console.log('All checks passed.'); process.exit(0); }).catch(error => {
  clearTimeout(deadline); console.error('FAIL: ' + error.message); process.exit(1);
});
