const https = require('https');

const TARGET_HOST = 'reellyou-api.onrender.com';

/** Only the existing Reelyou API paths. Never an open proxy. */
function isDevApiProxyPath(url) {
  const path = String(url || '').split('?')[0];
  return path === '/health' || path === '/v1/health' || path.startsWith('/v1/');
}

function proxyDevApiRequest(req, res) {
  const requestUrl = new URL(req.url || '/', `https://${TARGET_HOST}`);
  const headers = { host: TARGET_HOST };
  if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
  if (req.headers.accept) headers.accept = req.headers.accept;
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  if (req.headers['content-length']) headers['content-length'] = req.headers['content-length'];

  const upstream = https.request(
    {
      protocol: 'https:',
      hostname: TARGET_HOST,
      port: 443,
      method: req.method,
      path: `${requestUrl.pathname}${requestUrl.search}`,
      headers,
    },
    (upstreamRes) => {
      const out = {};
      if (upstreamRes.headers['content-type']) {
        out['content-type'] = upstreamRes.headers['content-type'];
      }
      res.writeHead(upstreamRes.statusCode || 502, out);
      upstreamRes.pipe(res);
    },
  );

  upstream.on('error', () => {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'network_error' }));
  });

  req.pipe(upstream);
}

module.exports = { isDevApiProxyPath, proxyDevApiRequest };
