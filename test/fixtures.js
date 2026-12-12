// Fixture CoinGecko responses shaped like the real onchain API.
// Used by run-tests.js so the whole pipeline is proven without an API key.
'use strict';

const hoursAgo = h => new Date(Date.now() - h * 36e5).toISOString();

// A classic rug pattern: live mint authority, thin liquidity, 5h pool,
// concentrated holders (plus a labelled LP wallet that must be excluded),
// sellers dominating recent trades.
const rug = {
  info: { data: { attributes: {
    name: 'Moon Rocket Cat', symbol: 'MRCAT', gt_score: 32,
    mint_authority: 'DevWallet1111111111111111111111111111111111',
    freeze_authority: null, is_honeypot: false,
    holders: { count: 340, distribution_percentage: { top_10: '57.0' } },
  } } },
  token: { data: { attributes: {
      name: 'Moon Rocket Cat', symbol: 'MRCAT', price_usd: '0.00042',
      fdv_usd: '420000', total_reserve_in_usd: '4200',
      volume_usd: { h24: '18000' },
    } },
    included: [{ id: 'solana_PoolAddr111111111111111111111111111111111', attributes: {
      reserve_in_usd: '4200', pool_created_at: hoursAgo(5), dex_id: 'raydium',
      transactions: { h24: { buys: 120, sells: 260 } },
    } }] },
  topHolders: { data: { attributes: { holders: [
    { rank: 1, address: 'LP111', label: 'LP Pool', percentage: '30.0' },
    { rank: 2, address: 'Whale1', label: null, percentage: '22.0' },
    { rank: 3, address: 'Whale2', label: null, percentage: '14.0' },
    { rank: 4, address: 'Whale3', label: null, percentage: '9.0' },
    { rank: 5, address: 'Whale4', label: null, percentage: '5.0' },
    { rank: 6, address: 'Whale5', label: null, percentage: '3.0' },
    { rank: 7, address: 'Whale6', label: null, percentage: '2.0' },
    { rank: 8, address: 'Whale7', label: null, percentage: '1.0' },
    { rank: 9, address: 'Whale8', label: null, percentage: '0.6' },
    { rank: 10, address: 'Whale9', label: null, percentage: '0.4' },
  ] } } },
  trades: { data: [
    { attributes: { kind: 'sell', volume_in_usd: '900' } },
    { attributes: { kind: 'sell', volume_in_usd: '700' } },
    { attributes: { kind: 'buy', volume_in_usd: '300' } },
    { attributes: { kind: 'sell', volume_in_usd: '500' } },
    { attributes: { kind: 'buy', volume_in_usd: '200' } },
    { attributes: { kind: 'buy', volume_in_usd: '150' } },
    { attributes: { kind: 'sell', volume_in_usd: '250' } },
  ] }, // sell USD 2350 / total 3000 = 0.783 sell pressure
};

// A mature, healthy token.
const healthy = {
  info: { data: { attributes: {
    name: 'USD Coin', symbol: 'USDC', gt_score: 88,
    mint_authority: null, freeze_authority: null, is_honeypot: false,
    holders: { count: 85000, distribution_percentage: { top_10: '18.0' } },
  } } },
  token: { data: { attributes: {
      name: 'USD Coin', symbol: 'USDC', price_usd: '1.00',
      fdv_usd: '40000000000', total_reserve_in_usd: '2400000',
      volume_usd: { h24: '9000000' },
    } },
    included: [{ id: 'solana_PoolAddr222222222222222222222222222222222', attributes: {
      reserve_in_usd: '2400000', pool_created_at: hoursAgo(24 * 400), dex_id: 'orca',
      transactions: { h24: { buys: 5000, sells: 4800 } },
    } }] },
  topHolders: { data: { attributes: { holders: [
    { rank: 1, address: 'A1', label: null, percentage: '4.0' },
    { rank: 2, address: 'A2', label: null, percentage: '3.0' },
    { rank: 3, address: 'A3', label: null, percentage: '2.5' },
    { rank: 4, address: 'A4', label: null, percentage: '2.0' },
    { rank: 5, address: 'A5', label: null, percentage: '1.8' },
    { rank: 6, address: 'A6', label: null, percentage: '1.5' },
    { rank: 7, address: 'A7', label: null, percentage: '1.2' },
    { rank: 8, address: 'A8', label: null, percentage: '0.9' },
    { rank: 9, address: 'A9', label: null, percentage: '0.6' },
    { rank: 10, address: 'A10', label: null, percentage: '0.5' },
  ] } } },
  trades: { data: [
    { attributes: { kind: 'buy', volume_in_usd: '5000' } },
    { attributes: { kind: 'sell', volume_in_usd: '4200' } },
    { attributes: { kind: 'buy', volume_in_usd: '3100' } },
    { attributes: { kind: 'sell', volume_in_usd: '2600' } },
  ] }, // sell share 6800/14900 = 0.456
};

// An established issuer-backed token, modelled on live USDC numbers from
// 12 Dec 2026: live mint and freeze authority, $296M liquidity, $69.7B
// market cap, 9.68M holders, deepest pool only ~23h old, top-10 at 42%
// with one 22% wallet (exchange/custodian pattern). Maturity scaling must
// keep this out of Avoid while still showing every flag honestly.
const established = {
  info: { data: { attributes: {
    name: 'USD Coin', symbol: 'USDC', gt_score: 90,
    mint_authority: 'IssuerMint111111111111111111111111111111111',
    freeze_authority: 'IssuerFreeze1111111111111111111111111111111', is_honeypot: false,
    holders: { count: 9680000, distribution_percentage: { top_10: '42.0' } },
  } } },
  token: { data: { attributes: {
      name: 'USD Coin', symbol: 'USDC', price_usd: '1.00',
      fdv_usd: '69700000000', market_cap_usd: '69700000000',
      total_reserve_in_usd: '296000000', volume_usd: { h24: '900000000' },
    } },
    included: [{ id: 'solana_PoolAddr333333333333333333333333333333333', attributes: {
      reserve_in_usd: '296000000', pool_created_at: hoursAgo(23), dex_id: 'orca',
      transactions: { h24: { buys: 50000, sells: 48000 } },
    } }] },
  topHolders: { data: { attributes: { holders: [
    { rank: 1, address: 'Exchange1', label: null, percentage: '22.0' },
    { rank: 2, address: 'Exchange2', label: null, percentage: '6.0' },
    { rank: 3, address: 'Custodian1', label: null, percentage: '4.0' },
    { rank: 4, address: 'Custodian2', label: null, percentage: '3.0' },
    { rank: 5, address: 'Wallet5', label: null, percentage: '2.0' },
    { rank: 6, address: 'Wallet6', label: null, percentage: '1.5' },
    { rank: 7, address: 'Wallet7', label: null, percentage: '1.2' },
    { rank: 8, address: 'Wallet8', label: null, percentage: '1.0' },
    { rank: 9, address: 'Wallet9', label: null, percentage: '0.8' },
    { rank: 10, address: 'Wallet10', label: null, percentage: '0.5' },
  ] } } },
  trades: { data: [
    { attributes: { kind: 'buy', volume_in_usd: '520000' } },
    { attributes: { kind: 'sell', volume_in_usd: '480000' } },
  ] }, // sell share 0.48
};

// A young, small token with the same authority flags as the established
// one. Maturity scaling must NOT rescue it: full penalties, Avoid verdict.
const young = {
  info: { data: { attributes: {
    name: 'Fresh Launch Coin', symbol: 'FRESH', gt_score: 35,
    mint_authority: 'DevWallet2222222222222222222222222222222222',
    freeze_authority: 'DevWallet2222222222222222222222222222222222', is_honeypot: false,
    holders: { count: 210, distribution_percentage: { top_10: '55.0' } },
  } } },
  token: { data: { attributes: {
      name: 'Fresh Launch Coin', symbol: 'FRESH', price_usd: '0.0003',
      fdv_usd: '300000', market_cap_usd: '300000',
      total_reserve_in_usd: '8000', volume_usd: { h24: '25000' },
    } },
    included: [{ id: 'solana_PoolAddr444444444444444444444444444444444', attributes: {
      reserve_in_usd: '8000', pool_created_at: hoursAgo(3), dex_id: 'raydium',
      transactions: { h24: { buys: 90, sells: 210 } },
    } }] },
  topHolders: { data: { attributes: { holders: [
    { rank: 1, address: 'Dev1', label: null, percentage: '24.0' },
    { rank: 2, address: 'Whale2', label: null, percentage: '12.0' },
    { rank: 3, address: 'Whale3', label: null, percentage: '8.0' },
    { rank: 4, address: 'Whale4', label: null, percentage: '5.0' },
    { rank: 5, address: 'Whale5', label: null, percentage: '3.0' },
    { rank: 6, address: 'Whale6', label: null, percentage: '1.5' },
    { rank: 7, address: 'Whale7', label: null, percentage: '0.8' },
    { rank: 8, address: 'Whale8', label: null, percentage: '0.4' },
    { rank: 9, address: 'Whale9', label: null, percentage: '0.2' },
    { rank: 10, address: 'Whale10', label: null, percentage: '0.1' },
  ] } } },
  trades: { data: [
    { attributes: { kind: 'sell', volume_in_usd: '700' } },
    { attributes: { kind: 'buy', volume_in_usd: '300' } },
  ] }, // sell share 0.70
};

// Build a mock cg(path) from a fixture set. failPaths: substrings that throw.
function mockCg(fx, failPaths = []) {
  return async (path) => {
    for (const f of failPaths) {
      if (path.includes(f)) { const e = new Error('CoinGecko returned HTTP 403'); e.status = 403; throw e; }
    }
    if (path.endsWith('/info')) return fx.info;
    if (path.includes('/top_holders')) return fx.topHolders;
    if (path.includes('/trades')) return fx.trades;
    return fx.token;
  };
}

// SPL mint account bytes: mint authority tag + pubkey, supply, decimals,
// isInitialized, freeze authority tag + pubkey.
function mintAccountBase64({ mintLive, freezeLive, decimals = 6 }) {
  const buf = Buffer.alloc(82);
  buf.writeUInt32LE(mintLive ? 1 : 0, 0);
  buf.writeBigUInt64LE(1000000000n, 36);
  buf[44] = decimals;
  buf[45] = 1;
  buf.writeUInt32LE(freezeLive ? 1 : 0, 46);
  return buf.toString('base64');
}

module.exports = { rug, healthy, established, young, mockCg, mintAccountBase64 };
