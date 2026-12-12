// Shared /api/check handler used by the local server (server.js) and the
// Vercel serverless function (api/check.js). Includes address validation, a
// 60 second in-memory cache (protects the API quota), and plain-language
// errors. The API key comes from the environment and is never echoed.
'use strict';

const { checkToken, createCgClient } = require('./check.js');
const { isValidSolanaAddress } = require('../normalize.js');

const cache = new Map(); // address -> { at, body }
const CACHE_MS = 60 * 1000;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  if (typeof res.writeHead === 'function') {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(body);
  } else {
    res.status(status).setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(body);
  }
}

// deps override is for tests; production reads the environment.
async function handleCheck(req, res, deps = {}) {
  const url = new URL(req.url, 'http://localhost');
  const address = (url.searchParams.get('address') || '').trim();

  if (!isValidSolanaAddress(address)) {
    return sendJson(res, 400, { error: 'That does not look like a Solana token address. Paste the full mint address and try again.' });
  }

  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < CACHE_MS && !deps.cg) {
    return sendJson(res, 200, { ...hit.body, cached: true });
  }

  const apiKey = (deps.apiKey ?? process.env.COINGECKO_API_KEY ?? '').trim();
  if (!deps.cg && !apiKey) {
    return sendJson(res, 503, { error: 'Live checks are not switched on yet (no CoinGecko API key configured on the server). The demo reports show the format.' });
  }

  try {
    const cg = deps.cg || createCgClient(apiKey);
    const rpcUrl = deps.rpcUrl ?? process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com';
    const body = await checkToken(address, { cg, rpcUrl, fetchImpl: deps.fetchImpl });
    if (!deps.cg) cache.set(address, { at: Date.now(), body });
    return sendJson(res, 200, body);
  } catch (e) {
    if (e.code === 'NO_DATA') return sendJson(res, 404, { error: e.message });
    return sendJson(res, 502, { error: 'The data provider did not answer just now. Wait a few seconds and try again.' });
  }
}

module.exports = { handleCheck, sendJson };
