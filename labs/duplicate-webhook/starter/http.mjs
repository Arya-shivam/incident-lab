import http from 'node:http';
export function json(res, status, value) {
  res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store'});
  res.end(JSON.stringify(value));
}
export async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 16384) throw Object.assign(new Error('Body too large'), {status: 413});
  }
  try { return JSON.parse(text || '{}'); }
  catch { throw Object.assign(new Error('Invalid JSON'), {status: 400}); }
}
export function serve(handler) {
  const server = http.createServer((req, res) => Promise.resolve(handler(req, res)).catch(error => {
    console.error(error);
    if (!res.headersSent) json(res, error.status || 500, {error: error.message});
    else res.end();
  }));
  server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0', () => console.log('Listening', server.address()));
  return server;
}
