// Normalises CoinGecko onchain API responses into the flat shape score.js
// consumes. Defensive by design: every field is optional, string numbers are
// parsed, and partial data degrades to "unknown" instead of crashing.
'use strict';

const num = v => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Authority fields arrive as an address string, a boolean, or null depending
// on endpoint/version. Return true (live), false (revoked) or null (unknown).
function authorityLive(v) {
  if (v === true) return true;
  if (v === false || v === null) return false; // present-but-null means revoked
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (!s || s === 'null' || s === 'none' || s === 'revoked') return false;
    return true; // an address is set
  }
  return null;
}

// GET /onchain/networks/solana/tokens/{address}/info
function parseInfo(json) {
  const a = json?.data?.attributes || {};
  const holders = a.holders || {};
  const dist = holders.distribution_percentage || {};
  return {
    name: a.name || null,
    symbol: a.symbol || null,
    gtScore: num(a.gt_score),
    holdersCount: num(holders.count),
    top10FromInfoPct: num(dist.top_10),
    mintAuthorityLive: 'mint_authority' in a ? authorityLive(a.mint_authority) : null,
    freezeAuthorityLive: 'freeze_authority' in a ? authorityLive(a.freeze_authority) : null,
    isHoneypot: typeof a.is_honeypot === 'boolean' ? a.is_honeypot : null,
    devHoldingPct: num(a.developer_holding_percentage ?? a.dev_holding_percentage),
  };
}

// GET /onchain/networks/solana/tokens/{address}?include=top_pools
function parseToken(json) {
  const t = json?.data?.attributes || {};
  const pools = Array.isArray(json?.included) ? json.included : [];
  let best = null;
  for (const p of pools) {
    const pa = p?.attributes || {};
    const reserve = num(pa.reserve_in_usd) ?? -1;
    if (!best || reserve > best.reserve) {
      best = {
        reserve,
        address: pa.address || poolAddressFromId(p?.id),
        createdAt: pa.pool_created_at || null,
        dexId: pa.dex_id || null,
        tx24h: pa.transactions?.h24 || null,
      };
    }
  }
  const poolAgeHours = best?.createdAt
    ? Math.max(0, (Date.now() - Date.parse(best.createdAt)) / 36e5)
    : null;
  // Count-based sell share from the deepest pool, used only as a fallback
  // when the trades endpoint is unavailable.
  let sellShareByCount = null;
  const tx = best?.tx24h;
  if (tx && (num(tx.buys) != null || num(tx.sells) != null)) {
    const buys = num(tx.buys) || 0, sells = num(tx.sells) || 0;
    if (buys + sells > 0) sellShareByCount = sells / (buys + sells);
  }
  return {
    name: t.name || null,
    symbol: t.symbol || null,
    priceUsd: num(t.price_usd),
    fdvUsd: num(t.fdv_usd),
    marketCapUsd: num(t.market_cap_usd),
    volume24hUsd: num(t.volume_usd?.h24),
    liquidityUsd: num(t.total_reserve_in_usd) ?? (best && best.reserve >= 0 ? best.reserve : null),
    poolAddress: best?.address || null,
    poolDexId: best?.dexId || null,
    poolAgeHours: Number.isFinite(poolAgeHours) ? poolAgeHours : null,
    sellShareByCount,
  };
}

function poolAddressFromId(id) {
  if (typeof id !== 'string') return null;
  const i = id.indexOf('_');
  return i > 0 ? id.slice(i + 1) : id;
}

// GET /onchain/networks/solana/tokens/{address}/top_holders?holders=10
// Labels like "LP Pool" or "Burn" are not dump risk, so labelled pool/burn
// wallets are excluded from concentration and reported separately.
const NON_DUMP_LABEL = /liquidity|\blp\b|pool|burn|locked|vesting/i;
function parseTopHolders(json) {
  const holders = json?.data?.attributes?.holders;
  if (!Array.isArray(holders) || !holders.length) {
    return { top10HolderPct: null, largestHolderPct: null, holdersSampled: 0, excludedLabelledPct: null };
  }
  let top10 = 0, largest = 0, excluded = 0, counted = 0;
  for (const h of holders.slice(0, 10)) {
    const pct = num(h?.percentage);
    if (pct == null) continue;
    if (h.label && NON_DUMP_LABEL.test(h.label)) { excluded += pct; continue; }
    top10 += pct; counted += 1;
    if (pct > largest) largest = pct;
  }
  return {
    top10HolderPct: counted ? round2(top10) : null,
    largestHolderPct: counted ? round2(largest) : null,
    holdersSampled: holders.length,
    excludedLabelledPct: excluded ? round2(excluded) : null,
  };
}

// GET /onchain/networks/solana/tokens/{address}/trades
// Sell pressure = sell USD volume / total USD volume over sampled trades
// (API returns up to the last 300 trades in 24h).
function parseTrades(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  let buyUsd = 0, sellUsd = 0, buys = 0, sells = 0;
  for (const r of rows) {
    const a = r?.attributes || {};
    const vol = num(a.volume_in_usd) || 0;
    if (a.kind === 'buy') { buyUsd += vol; buys += 1; }
    else if (a.kind === 'sell') { sellUsd += vol; sells += 1; }
  }
  const total = buyUsd + sellUsd;
  return {
    sellPressure: total > 0 ? round4(sellUsd / total) : null,
    buyUsd: round2(buyUsd), sellUsd: round2(sellUsd),
    tradeCount: buys + sells, buyCount: buys, sellCount: sells,
  };
}

// Solana addresses are base58 (no 0, O, I, l) encoding exactly 32 bytes.
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function isValidSolanaAddress(addr) {
  if (typeof addr !== 'string') return false;
  const s = addr.trim();
  if (s.length < 32 || s.length > 44) return false;
  let bytes = [0];
  for (const ch of s) {
    const v = B58.indexOf(ch);
    if (v < 0) return false;
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  let leadingZeros = 0;
  while (leadingZeros < s.length && s[leadingZeros] === '1') leadingZeros += 1;
  const len = leadingZeros + (bytes.length === 1 && bytes[0] === 0 ? 0 : bytes.length);
  return len === 32;
}

const round2 = n => Math.round(n * 100) / 100;
const round4 = n => Math.round(n * 10000) / 10000;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseInfo, parseToken, parseTopHolders, parseTrades, isValidSolanaAddress, authorityLive };
}
