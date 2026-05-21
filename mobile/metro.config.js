const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const metroMiddleware = config.server.enhanceMiddleware;

function proxyApiRequest(request, response) {
  const proxy = http.request(
    {
      headers: request.headers,
      hostname: '127.0.0.1',
      method: request.method,
      path: request.url,
      port: 4000,
    },
    (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    },
  );

  proxy.on('error', (error) => {
    if (!response.headersSent) {
      response.writeHead(502, { 'Content-Type': 'application/json' });
    }
    response.end(JSON.stringify({ error: `Local API proxy failed: ${error.message}` }));
  });

  request.pipe(proxy);
}

config.server.enhanceMiddleware = (middleware, server) => {
  const enhanced = metroMiddleware ? metroMiddleware(middleware, server) : middleware;

  return (request, response, next) => {
    if (request.url?.startsWith('/api/') || request.url === '/health') {
      proxyApiRequest(request, response);
      return;
    }

    enhanced(request, response, next);
  };
};

module.exports = config;
