// Netlify entry point for the SECURITY service (built to dist/apps/security/main.js).
// Same wrapper shape as the app's netlify/functions/api.js: one local HTTP server per function instance.
const http = require('http');

let ready;
function start() {
  if (!ready) {
    ready = (async () => {
      // eslint-disable-next-line @nx/enforce-module-boundaries -- the built bundle is an artifact, not a workspace module
      const mod = require('../../../../dist/apps/security/main.js');
      const app = mod.default || mod;
      const server = http.createServer((req, res) => app(req, res));
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      return server.address().port;
    })();
  }
  return ready;
}

exports.handler = async (event) => {
  const port = await start();
  const url = new URL(event.rawUrl);
  const body = event.body ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8') : undefined;
  const headers = { ...event.headers };
  delete headers['content-length'];
  delete headers['host'];
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: event.httpMethod, path: url.pathname + url.search, headers: { ...headers, ...(body ? { 'content-length': String(body.length) } : {}) } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const multiValueHeaders = {};
          for (const [k, v] of Object.entries(res.headers)) if (!['transfer-encoding', 'connection', 'content-length'].includes(k)) multiValueHeaders[k] = Array.isArray(v) ? v : [String(v)];
          resolve({ statusCode: res.statusCode || 500, multiValueHeaders, body: Buffer.concat(chunks).toString('base64'), isBase64Encoded: true });
        });
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
};
