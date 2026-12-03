import http from 'node:http';

http.createServer((request, response) => {
  if (request.url === '/livez' || request.url === '/readyz') {
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify({status: 'ok'}));
    return;
  }
  if (request.url === '/') {
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify({service: 'practice', message: 'Service routing works'}));
    return;
  }
  response.writeHead(404);
  response.end('Not found');
}).listen(3000, '0.0.0.0', () => console.log('practice listening on 0.0.0.0:3000'));
