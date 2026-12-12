// Vercel serverless function: GET /api/check?address=<solana mint>
// The CoinGecko key lives in Vercel environment variables (server-side only).
'use strict';
const { handleCheck } = require('../lib/handler.js');
module.exports = (req, res) => handleCheck(req, res);
