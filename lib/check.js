// Core check: fetch CoinGecko onchain data (plus a Solana RPC authority
// cross-check), normalise, score. The CoinGecko key is only ever used here,
// server-side, from an environment variable. It is never sent to the
// browser and never appears in responses or error messages.
'use strict';

const { scoreToken } = require('../score.js');
const { parseInfo, parseToken, parseTopHolders, parseTrades } = require('../normalize.js');
const { fetchMintAuthorities } = require('./solana.js');

const CG_BASE = 'https://pro-api.coingecko.com/api/v3';

function createCgClient(apiKey, fetchImpl = fetch, timeoutMs = 8000) {
  return async function cg(path) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(CG_BASE + path, {
        headers: { 'x-cg-pro-api-key': apiKey, accept: 'application/json' },
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const err = new Error('CoinGecko returned HTTP ' + r.status);
        err.status = r.status;
        throw err;
      }
      return r.json();
    } finally {
      clearTimeout(timer);
    }
  };
}

// deps: { cg(path)->json, rpcUrl?, fetchImpl? } injected for tests.
async function checkToken(address, deps) {
  const enc = encodeURIComponent(address);
  const jobs = {
    info: deps.cg(`/onchain/networks/solana/tokens/${enc}/info`),
    token: deps.cg(`/onchain/networks/solana/tokens/${enc}?include=top_pools`),
    topHolders: deps.cg(`/onchain/networks/solana/tokens/${enc}/top_holders?holders=10`),
    trades: deps.cg(`/onchain/networks/solana/tokens/${enc}/trades`),
    chain: deps.rpcUrl
      ? fetchMintAuthorities(address, deps.rpcUrl, deps.fetchImpl || fetch)
      : Promise.resolve(null),
  };
  const settled = {};
  await Promise.all(Object.entries(jobs).map(async ([k, p]) => {
    try { settled[k] = { ok: true, value: await p }; }
    catch (e) { settled[k] = { ok: false, error: String(e.message || e) }; }
  }));

  if (!settled.info.ok && !settled.token.ok) {
    const err = new Error('CoinGecko has no usable data for that address. Check the address and try again.');
    err.code = 'NO_DATA';
    throw err;
  }

  const info = settled.info.ok ? parseInfo(settled.info.value) : {};
  const token = settled.token.ok ? parseToken(settled.token.value) : {};
  const holders = settled.topHolders.ok
    ? parseTopHolders(settled.topHolders.value)
    : { top10HolderPct: null, largestHolderPct: null, holdersSampled: 0, excludedLabelledPct: null };
  const trades = settled.trades.ok
    ? parseTrades(settled.trades.value)
    : { sellPressure: null, tradeCount: 0, buyUsd: 0, sellUsd: 0, buyCount: 0, sellCount: 0 };
  const chain = settled.chain.ok ? settled.chain.value : null;

  const notes = [];
  // Holder concentration: prefer the top_holders endpoint, fall back to the
  // distribution figure inside token info.
  let top10HolderPct = holders.top10HolderPct;
  let concentrationSource = 'top_holders endpoint';
  if (top10HolderPct == null && info.top10FromInfoPct != null) {
    top10HolderPct = info.top10FromInfoPct;
    concentrationSource = 'token info distribution';
  }
  if (top10HolderPct == null) notes.push('Holder concentration data was unavailable for this token.');
  if (holders.excludedLabelledPct) {
    notes.push(`Excluded ${holders.excludedLabelledPct}% held by labelled pool, lock or burn wallets from concentration.`);
  }
  // Sell pressure: prefer USD-weighted trades, fall back to pool tx counts.
  let sellPressure = trades.sellPressure;
  let sellPressureSource = `last ${trades.tradeCount} trades, USD-weighted`;
  if (sellPressure == null && token.sellShareByCount != null) {
    sellPressure = token.sellShareByCount;
    sellPressureSource = '24h pool transaction counts (trades endpoint unavailable)';
  }
  if (sellPressure == null) notes.push('Recent trade flow data was unavailable for this token.');
  // Authorities: chain read wins over provider labels when available.
  const mintAuthorityLive = chain ? chain.mintAuthorityLive : (info.mintAuthorityLive ?? null);
  const freezeAuthorityLive = chain ? chain.freezeAuthorityLive : (info.freezeAuthorityLive ?? null);
  const authoritySource = chain ? 'Solana RPC mint account' : 'CoinGecko token info';
  if (!chain && deps.rpcUrl) notes.push('Solana RPC cross-check was unavailable, authority flags come from CoinGecko.');

  const norm = {
    address,
    name: info.name || token.name || null,
    symbol: info.symbol || token.symbol || null,
    priceUsd: token.priceUsd ?? null,
    fdvUsd: token.fdvUsd ?? null,
    marketCapUsd: token.marketCapUsd ?? null,
    volume24hUsd: token.volume24hUsd ?? null,
    liquidityUsd: token.liquidityUsd ?? null,
    poolAddress: token.poolAddress ?? null,
    poolDexId: token.poolDexId ?? null,
    poolAgeHours: token.poolAgeHours ?? null,
    gtScore: info.gtScore ?? null,
    holdersCount: info.holdersCount ?? null,
    top10HolderPct,
    largestHolderPct: holders.largestHolderPct,
    devHoldingPct: info.devHoldingPct ?? null,
    mintAuthorityLive,
    freezeAuthorityLive,
    isHoneypot: info.isHoneypot ?? null,
    sellPressure,
    tradeCount: trades.tradeCount,
  };

  return {
    token: norm,
    ...scoreToken(norm),
    sources: {
      concentration: concentrationSource,
      sellPressure: sellPressureSource,
      authorities: authoritySource,
      endpoints: Object.fromEntries(Object.entries(settled).map(([k, v]) => [k, v.ok ? 'ok' : 'unavailable'])),
    },
    notes,
    attribution: 'Data by CoinGecko API. Authority flags cross-checked on Solana RPC when available.',
    disclaimer: 'SolGuard score is an educational risk summary, not financial advice.',
    checkedAt: new Date().toISOString(),
  };
}

module.exports = { checkToken, createCgClient, CG_BASE };
