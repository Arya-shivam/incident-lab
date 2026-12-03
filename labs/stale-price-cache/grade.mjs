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
  const first = await request('/products/sku-one');
  check(first.status === 200 && first.data.priceCents === 1999, 'Fresh database contains initial product price');
  check((await request('/products/sku-one')).headers.get('x-cache') === 'HIT', 'Repeated reads retain functional caching');
  await request('/products/sku-two');
  for (const priceCents of [2150, 0, 10000000, 1799]) {
    const updated = await request('/products/sku-one', send('PATCH', {priceCents}));
    check(updated.status === 200 && updated.data.priceCents === priceCents, 'Price mutation acknowledges ' + priceCents + ' cents');
    const read = await request('/products/sku-one');
    check(read.status === 200 && read.data.priceCents === priceCents, 'Next read immediately reflects ' + priceCents + ' cents');
    check((await request('/products/sku-one')).headers.get('x-cache') === 'HIT', 'Updated price becomes cacheable again');
    check((await request('/products/sku-two')).data.priceCents === 3499, 'Updating one SKU preserves another SKU');
  }
  check((await request('/products/sku-one', send('PATCH', {priceCents: -1}))).status === 400, 'Negative prices rejected');
  check((await request('/products/sku-one')).data.priceCents === 1799, 'Rejected mutation leaves prior value intact');
  check((await request('/products/missing', send('PATCH', {priceCents: 500}))).status === 404, 'Unknown SKU is not created by update');
  check((await request('/products/missing')).status === 404, 'Unknown SKU is not cached as a product');

}
main().then(() => { clearTimeout(deadline); console.log('All checks passed.'); process.exit(0); }).catch(error => {
  clearTimeout(deadline); console.error('FAIL: ' + error.message); process.exit(1);
});
