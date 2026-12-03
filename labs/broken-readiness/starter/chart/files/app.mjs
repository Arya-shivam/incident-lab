import http from 'node:http';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const host = config.host || process.env.HOST || '0.0.0.0';
const port = Number(config.port ?? process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid configured listening port');
const db = new pg.Pool({connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 800, query_timeout: 1200});
function json(res, status, value) {
  res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store'});
  res.end(JSON.stringify(value));
}
const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method !== 'GET') return json(res, 405, {error: 'Method not allowed'});
    if (path === '/livez') return json(res, 200, {live: true});
    if (path === '/readyz' || path === '/health') {
      try {
        const result = await db.query('SELECT current_database() AS name');
        return json(res, 200, {ready: true, port: server.address().port, database: {status: 'ok', name: result.rows[0].name}});
      } catch (error) {
        console.error('Readiness database check failed:', error.message);
        return json(res, 503, {ready: false, database: {status: 'unavailable', error: error.message}});
      }
    }
    if (path === '/') return json(res, 200, {service: 'Dispatch API', version: '1.0.0', port: server.address().port, readiness: '/readyz', liveness: '/livez'});
    return json(res, 404, {error: 'Route not found'});
  } catch (error) { console.error(error); json(res, 500, {error: error.message}); }
});
server.listen(port, host, () => console.log(JSON.stringify({event: 'listening', host, port, expectedServicePort: Number(process.env.PORT || 3000), config: 'chart/files/config.json'})));
