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
  const id = 'grade-' + Date.now();
  check((await request('/orders', send('POST', {id}))).status === 201, 'Create an order');
  const event = {eventId: id + '-payment', orderId: id, amountCents: 725};
  const first = await request('/webhooks/payment', send('POST', event));
  check(first.status === 200, 'Initial delivery acknowledged');
  const replay = await request('/webhooks/payment', send('POST', event));
  check(replay.status === 200, 'Replay acknowledged without an error');
  check((await request('/orders/' + id)).data.totalCents === 725, 'Sequential replay changes the balance exactly once');
  const concurrentEvent = {...event, eventId: id + '-concurrent', amountCents: 125};
  const responses = await Promise.all(Array.from({length: 12}, () => request('/webhooks/payment', send('POST', concurrentEvent))));
  check(responses.every(response => response.status === 200), 'Concurrent duplicate deliveries are all acknowledged');
  check((await request('/orders/' + id)).data.totalCents === 850, 'Concurrent replay produces one durable side effect');
  const unique = await Promise.all(Array.from({length: 8}, (_, index) => request('/webhooks/payment', send('POST', {...event, eventId: id + '-unique-' + index, amountCents: 10}))));
  check(unique.every(response => response.status === 200), 'Distinct concurrent events succeed');
  check((await request('/orders/' + id)).data.totalCents === 930, 'Distinct events are not dropped or overwritten');
  const missing = {...event, eventId: id + '-retry', orderId: id + '-missing'};
  check((await request('/webhooks/payment', send('POST', missing))).status === 404, 'Missing order rejects without consuming event');
  await request('/orders', send('POST', {id: missing.orderId}));
  check((await request('/webhooks/payment', send('POST', missing))).status === 200, 'Previously rejected event can be retried');
  check((await request('/orders/' + missing.orderId)).data.totalCents === 725, 'Failed delivery leaves no orphaned idempotency claim');
  check((await request('/webhooks/payment', send('POST', {...event, eventId: id + '-invalid', amountCents: -1}))).status === 400, 'Invalid amount rejected');

}
main().then(() => { clearTimeout(deadline); console.log('All checks passed.'); process.exit(0); }).catch(error => {
  clearTimeout(deadline); console.error('FAIL: ' + error.message); process.exit(1);
});
