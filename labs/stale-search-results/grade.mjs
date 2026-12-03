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
  const page = await fetch(target + '/');
  check(page.status === 200 && (page.headers.get('content-type') || '').includes('text/html'), 'Real browser preview is served');
  const api = await request('/api/search?q=node');
  check(api.status === 200 && Array.isArray(api.data.items) && api.data.items.some(item => item.id === 'node-http'), 'Search API returns matching handbook content');
  const {createSearchController} = await import('/workspace/search.mjs');
  check(typeof createSearchController === 'function', 'Controller can be evaluated without browser globals');
  const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => {resolve=yes; reject=no;}); return {promise, resolve, reject}; };
  function harness() {
    const calls = [], views = [];
    const controller = createSearchController({search(query) {const task=deferred(); calls.push({query,...task}); return task.promise;}, render(state) {views.push(structuredClone(state));}});
    return {controller, calls, views, latest: () => views.at(-1)};
  }
  const h = harness();
  const old = h.controller.setQuery('n');
  const current = h.controller.setQuery('node');
  check(h.calls.length === 2 && h.calls[1].query === 'node', 'Different queries issue independent searches');
  h.calls[1].resolve([{id: 'new'}]); await current;
  check(h.latest().query === 'node' && h.latest().loading === false && h.latest().items[0]?.id === 'new', 'Latest response is rendered');
  const rendered = h.views.length;
  h.calls[0].resolve([{id: 'old'}]); await old;
  check(h.views.length === rendered && h.latest().items[0]?.id === 'new', 'Older success cannot overwrite newer results');
  const staleFailure = h.controller.setQuery('older-failure');
  const newest = h.controller.setQuery('newest');
  h.calls[3].resolve([{id: 'latest'}]); await newest;
  const settled = h.views.length;
  h.calls[2].reject(new Error('obsolete failure')); await staleFailure;
  check(h.views.length === settled && !h.latest().error, 'Older failure cannot replace current results or error state');
  const pending = h.controller.setQuery('pending');
  await h.controller.setQuery('   ');
  check(h.latest().query === '' && h.latest().items.length === 0 && !h.latest().loading, 'Clearing input immediately clears results');
  h.calls[4].resolve([{id: 'resurrected'}]); await pending;
  check(h.latest().query === '' && h.latest().items.length === 0, 'Pending response cannot resurrect a cleared search');
  const failure = h.controller.setQuery('failure');
  h.calls[5].reject(new Error('Search unavailable')); await failure;
  check(h.latest().error === 'Search unavailable' && h.latest().loading === false, 'Current failure is visible and stops loading');
  const recovery = h.controller.setQuery('recover');
  check(h.latest().loading === true && !h.latest().error, 'New intent clears the old failure');
  h.calls[6].resolve([]); await recovery;
  check(h.latest().items.length === 0 && !h.latest().error && !h.latest().loading, 'Empty result is a successful settled search');
  const last = h.controller.setQuery('disposed');
  h.controller.dispose();
  const finalCount = h.views.length;
  h.calls[7].resolve([{id:'late'}]); await last;
  await h.controller.setQuery('after-disposal');
  check(h.views.length === finalCount && h.calls.length === 8, 'Disposed controller neither publishes nor starts new work');

}
main().then(() => { clearTimeout(deadline); console.log('All checks passed.'); process.exit(0); }).catch(error => {
  clearTimeout(deadline); console.error('FAIL: ' + error.message); process.exit(1);
});
