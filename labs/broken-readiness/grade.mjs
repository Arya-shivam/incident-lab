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
  await ready('/readyz');
  const live = await request('/livez');
  check(live.status === 200 && live.data.live === true, 'Liveness is available through service port 3000');
  const status = await request('/readyz');
  check(status.status === 200 && status.data.ready === true, 'Readiness reports healthy when PostgreSQL is reachable');
  check(status.data.port === 3000, 'Application actually binds the expected service target port');
  check(status.data.database?.status === 'ok' && status.data.database?.name === 'lab', 'Readiness retains the real isolated database check');
  const root = await request('/');
  check(root.status === 200 && root.data.service === 'Dispatch API' && root.data.port === 3000, 'Real application traffic is routed to the same healthy process');
  check((await request('/unknown')).status === 404, 'Unrecognized routes are not blanket health responses');
  check((await request('/health')).data.ready === true, 'Runtime health endpoint agrees with readiness');

}
main().then(() => { clearTimeout(deadline); console.log('All checks passed.'); process.exit(0); }).catch(error => {
  clearTimeout(deadline); console.error('FAIL: ' + error.message); process.exit(1);
});
