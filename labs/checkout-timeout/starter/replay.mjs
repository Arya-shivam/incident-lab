import { randomUUID } from 'node:crypto';
import { makeCheckoutSender, submitCheckout } from './checkout-client.mjs';

const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
const transport = makeCheckoutSender(base);
// Two identical-size bursts, with a fixed cart for each slot in every run.
const burstSize = 30;
const requests = burstSize * 2;
const runId = `replay-${randomUUID()}`;

async function shop(index) {
  const key = `${runId}-${String(index + 1).padStart(2, '0')}`;
  const checkout = { marketId: 1 + (index % 6), sku: 1 + ((index * 73) % 600), quantity: 1 + (index % 3) };
  let sends = 0;
  const start = performance.now();
  const result = await submitCheckout({ checkout, key, requestId: key, send: args => {
    sends++;
    return transport(args);
  } });
  return { outcome: result.outcome, ms: performance.now() - start, retries: Math.max(0, sends - 1) };
}

try {
  const health = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2500) });
  if (!health.ok || !(await health.json()).ok) throw new Error('Checkout is not ready.');
  const startedAt = new Date().toISOString();
  console.log(`Replay ${runId} started ${startedAt} (2 bursts × ${burstSize} checkouts)`);
  const outcomes = [];
  for (let first = 0; first < requests; first += burstSize) {
    outcomes.push(...await Promise.all(Array.from({ length: burstSize }, (_, index) => shop(first + index))));
  }
  const durations = outcomes.map(result => result.ms).sort((a, b) => a - b);
  const succeeded = outcomes.filter(result => result.outcome === 'success').length;
  const timeouts = outcomes.filter(result => result.outcome === 'timeout').length;
  const retries = outcomes.reduce((sum, result) => sum + result.retries, 0);
  const p95Ms = Math.round(durations[Math.ceil(requests * 0.95) - 1]);
  console.log(`${requests} checkouts · ${succeeded} confirmed · ${timeouts} timed out · ${requests - succeeded - timeouts} other failures · ${retries} additional sends · p95 ${p95Ms} ms`);
  console.log(`Find ${runId}-01-a1 in Logs to trace the first request, or ${runId} to see the whole run.`);

  const posted = await fetch(`${base}/api/replay`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ runId, startedAt, requests, succeeded, timeouts, retries, p95Ms }),
    signal: AbortSignal.timeout(2500)
  });
  if (posted.status !== 204) throw new Error(`Evidence was not recorded (HTTP ${posted.status}).`);
} catch (error) {
  console.error(`Replay could not finish: ${error.message}`);
  process.exitCode = 1;
}
