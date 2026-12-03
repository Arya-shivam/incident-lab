import {readFile} from 'node:fs/promises';
import {serve, json} from './http.mjs';
import {documents} from './documents.mjs';
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/search.mjs', ['search.mjs', 'text/javascript; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]
]);
serve(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return json(res, 405, {error: 'Method not allowed'});
  if (url.pathname === '/health') return json(res, 200, {ok: true});
  if (url.pathname === '/api/search') {
    const query = (url.searchParams.get('q') || '').trim();
    if (query.length > 80) return json(res, 400, {error: 'Search is limited to 80 characters'});
    const delayMs = query.length === 1 ? 650 : 80;
    console.log('Search started:', JSON.stringify(query), 'delay:', delayMs);
    await new Promise(resolve => setTimeout(resolve, delayMs));
    const items = query ? documents.filter(item => (item.title + ' ' + item.excerpt).toLowerCase().includes(query.toLowerCase())) : [];
    console.log('Search completed:', JSON.stringify(query), 'matches:', items.length);
    return json(res, 200, {query, items, delayMs});
  }
  const asset = assets.get(url.pathname);
  if (!asset) return json(res, 404, {error: 'Route not found'});
  res.writeHead(200, {'content-type': asset[1], 'cache-control': 'no-store'});
  res.end(await readFile(new URL(asset[0], import.meta.url)));
});
