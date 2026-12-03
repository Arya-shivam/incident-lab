import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';

const target = process.env.TARGET_URL || 'http://app:3000';
const route = '/bookings/normalize';
const invalid = {error: 'invalid intervals'};

async function request(path, options) {
  const response = await fetch(target + path, {...options, signal: AbortSignal.timeout(3000)});
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return {status: response.status, contentType: response.headers.get('content-type') ?? '', body};
}

function expectResponse(label, response, status, body) {
  assert.equal(response.status, status, `${label}: expected HTTP ${status}, got ${response.status}`);
  assert.match(response.contentType, /^application\/json(?:\s*;|$)/i, `${label}: expected a JSON response`);
  if (!isDeepStrictEqual(response.body, body)) {
    throw new Error(`${label}: expected ${JSON.stringify(body)}, got ${JSON.stringify(response.body)}`);
  }
}

async function ready() {
  const deadline = Date.now() + 95000;
  let last = 'no response';
  do {
    let response;
    try { response = await request('/health'); } catch (error) { last = error.message; }
    if (response?.status === 200) {
      expectResponse('Health check', response, 200, {ok: true});
      return;
    }
    if (response) last = `HTTP ${response.status}`;
    await sleep(250);
  } while (Date.now() < deadline);
  throw new Error(`GET /health did not become ready on port 3000: ${last}`);
}

async function post(label, payload, status, body) {
  const response = await request(route, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: payload,
  });
  expectResponse(label, response, status, body);
}

function expectIntervals(label, input, output) {
  return post(label, JSON.stringify({intervals: input}), 200, {intervals: output});
}

// At each minute, start a block if the minute is booked. Continue an existing
// block across a boundary only if some booking spans both sides of that boundary.
function timelineOracle(intervals) {
  const output = [];
  let start = null;
  for (let minute = 0; minute <= 1440; minute++) {
    if (start !== null && !intervals.some(([from, to]) => from < minute && minute < to)) {
      output.push([start, minute]);
      start = null;
    }
    if (start === null && intervals.some(([from, to]) => from <= minute && minute < to)) {
      start = minute;
    }
  }
  return output;
}

function seededRandom() {
  let state = 0x61d2984b;
  return max => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state * max / 0x100000000);
  };
}

async function grade() {
  await ready();
  console.log('PASS: GET /health responds on port 3000');

  const sample = [[16, 20], [3, 8], [5, 11], [11, 13], [6, 7]];
  const expected = [[3, 11], [11, 13], [16, 20]];
  await expectIntervals('Sort and merge the README example', sample, expected);
  await expectIntervals('Sort disjoint bookings', [[100, 110], [77, 80], [0, 1]], [[0, 1], [77, 80], [100, 110]]);
  await expectIntervals('Keep touching half-open bookings separate', [[4, 7], [7, 9], [0, 4]], [[0, 4], [4, 7], [7, 9]]);
  await expectIntervals('Merge touching bookings only if another booking overlaps both', [[4, 6], [0, 4], [3, 5]], [[0, 6]]);
  await expectIntervals('Keep the largest end with contained bookings and duplicates', [[4, 10], [4, 7], [5, 9], [4, 10], [2, 4]], [[2, 4], [4, 10]]);
  await expectIntervals('Accept the full minute range', [[0, 1440]], [[0, 1440]]);
  await expectIntervals('Return a JSON array for an empty batch', [], []);
  await post('Accept whole JSON numbers written with decimals or exponents', '{"intervals":[[1.0,2e0],[2.0,3e0]]}', 200, {intervals: [[1, 2], [2, 3]]});
  console.log('PASS: sorting, strict overlap, containment, touching boundaries and empty batches');

  for (const [label, payload] of [
    ['missing body', ''],
    ['malformed JSON', '{"intervals": ['],
    ['multiple JSON values', '{"intervals":[]} {}'],
    ['non-JSON numeric constant', '{"intervals":[[NaN,4]]}'],
    ['null top level', 'null'],
    ['array top level', '[]'],
    ['missing intervals', '{}'],
    ['extra field', '{"intervals":[],"other":true}'],
    ['non-array intervals', '{"intervals":null}'],
    ['non-array booking', '{"intervals":[{"start":1,"end":2}]}'],
    ['too few endpoints', '{"intervals":[[1]]}'],
    ['too many endpoints', '{"intervals":[[1,2,3]]}'],
    ['zero-width booking', '{"intervals":[[3,3]]}'],
    ['reversed booking', '{"intervals":[[1,2],[3,2]]}'],
    ['negative minute', '{"intervals":[[-1,4]]}'],
    ['minute above 1440', '{"intervals":[[0,1441]]}'],
    ['fractional minute', '{"intervals":[[1.5,4]]}'],
    ['boolean minute', '{"intervals":[[true,4]]}'],
    ['string minute', '{"intervals":[["1",4]]}'],
    ['null minute', '{"intervals":[[null,4]]}'],
  ]) {
    await post(`Reject ${label}`, payload, 400, invalid);
  }
  await expectIntervals('Repeat a valid request after unrelated and invalid requests', sample, expected);
  console.log('PASS: invalid input is rejected, and each request is independent');

  const next = seededRandom();
  for (let i = 0; i < 32; i++) {
    const origin = next(1350);
    const dense = i % 2 === 0;
    const input = Array.from({length: 1 + next(24)}, () => {
      const from = origin + next(dense ? 16 : 70);
      return [from, from + 1 + next(dense ? 16 : 5)];
    });
    await expectIntervals(`Seeded booking batch ${i + 1}`, input, timelineOracle(input));
  }
  console.log('PASS: 32 fixed seeded booking batches');
}

grade().then(() => console.log('All checks passed.')).catch(error => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
