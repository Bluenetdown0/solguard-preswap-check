// Local / Render server. Serves the static page and /api/check.
// Run: COINGECKO_API_KEY=... node server.js   (key from the free Analyst claim)
// Without a key the page and demo reports still work; live checks return 503.
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleCheck, sendJson } = require('./lib/handler.js');

// Only these files are public. Docs, tests and config stay private.
const PUBLIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/score.js': ['score.js', 'text/javascript; charset=utf-8'],
  '/normalize.js': ['normalize.js', 'text/javascript; charset=utf-8'],
};

// Simple per-IP rate limit so one visitor cannot burn the API quota.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const windowStart = now - 60 * 1000;
  const list = (hits.get(ip) || []).filter(t => t > windowStart);
  list.push(now);
  hits.set(ip, list);
  return list.length > 30;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');

  if (url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, liveChecks: Boolean((process.env.COINGECKO_API_KEY || '').trim()) });
  }
  if (url.pathname === '/api/check') {
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
    if (rateLimited(ip)) return sendJson(res, 429, { error: 'Too many checks in one minute. Wait a moment and try again.' });
    return handleCheck(req, res);
  }
  const entry = PUBLIC_FILES[url.pathname];
  if (entry && (req.method === 'GET' || req.method === 'HEAD')) {
    const fp = path.join(__dirname, entry[0]);
    try {
      const body = fs.readFileSync(fp);
      res.writeHead(200, { 'content-type': entry[1], 'cache-control': 'public, max-age=300' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500); return res.end('Server error');
    }
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

if (require.main === module) {
  const port = process.env.PORT || 8787;
  server.listen(port, () => console.log('SolGuard Pre-Swap Check on :' + port));
}
module.exports = server;
