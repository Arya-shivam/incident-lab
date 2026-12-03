import {createServer} from 'node:http';
import {normalize} from './bookings.mjs';

function send(response, status, data) {
  response.writeHead(status, {'content-type': 'application/json'});
  response.end(JSON.stringify(data));
}

function isMinute(value) {
  return Number.isInteger(value) && value >= 0 && value <= 1440;
}

async function readIntervals(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (payload === null || typeof payload !== 'object' || Object.keys(payload).length !== 1 || !Array.isArray(payload.intervals)) {
    return null;
  }
  return payload.intervals.every(pair =>
    Array.isArray(pair) && pair.length === 2 && isMinute(pair[0]) && isMinute(pair[1]) && pair[0] < pair[1]
  ) ? payload.intervals : null;
}

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  if (request.method === 'GET' && path === '/health') {
    return send(response, 200, {ok: true});
  }
  if (request.method !== 'POST' || path !== '/bookings/normalize') {
    return send(response, 404, {error: 'not found'});
  }
  let intervals;
  try {
    intervals = await readIntervals(request);
  } catch {
    return send(response, 400, {error: 'invalid intervals'});
  }
  if (intervals === null) return send(response, 400, {error: 'invalid intervals'});
  return send(response, 200, {intervals: normalize(intervals)});
}).listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0');
