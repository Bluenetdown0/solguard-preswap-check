// SolGuard Pre-Swap Check - scoring engine (new feature, built 11 Dec 2026)
// Input: normalised data (see normalize.js). Output: SolGuard's own score,
// verdict and plain-language flags. Scores and labels are SolGuard's,
// not CoinGecko fields. Every deduction is listed with its points so the
// user can see exactly why a token scored the way it did.
'use strict';

function scoreToken(t) {
  const flags = [];
  let score = 100;
  const add = (points, level, text) => { score -= points; flags.push({ level, points, text }); };
  const ok = (text) => flags.push({ level: 'ok', points: 0, text });

  // Authorities: the two classic rug levers on Solana.
  if (t.mintAuthorityLive === true) add(25, 'high', 'Mint authority is still live: new supply can be printed after you buy, diluting you to nothing.');
  else if (t.mintAuthorityLive === false) ok('Mint authority is revoked: supply cannot be printed later.');
  else add(8, 'med', 'Mint authority could not be confirmed: treat supply as unverified.');

  if (t.freezeAuthorityLive === true) add(25, 'high', 'Freeze authority is still live: your tokens can be frozen inside your wallet so you cannot sell.');
  else if (t.freezeAuthorityLive === false) ok('Freeze authority is revoked: nobody can freeze your tokens.');
  else add(8, 'med', 'Freeze authority could not be confirmed: treat sellability as unverified.');

  if (t.isHoneypot === true) add(40, 'high', 'Flagged as a possible honeypot: buys may work while sells are blocked.');

  // Liquidity: can you actually get out?
  if (t.liquidityUsd != null) {
    if (t.liquidityUsd < 1000) add(25, 'high', `Liquidity is only $${fmt(t.liquidityUsd)}: exiting may be near impossible.`);
    else if (t.liquidityUsd < 10000) add(15, 'med', `Thin liquidity ($${fmt(t.liquidityUsd)}): small sells can crash the price.`);
    else if (t.liquidityUsd < 50000) add(7, 'low', `Liquidity is $${fmt(t.liquidityUsd)}: size your buy against the pool, not the hype.`);
    else ok(`Liquidity is $${fmt(t.liquidityUsd)} across its pools.`);
  } else add(10, 'med', 'No liquidity data returned: treat this token as unverified.');

  // Pool age: most rug patterns happen on day one.
  if (t.poolAgeHours != null) {
    if (t.poolAgeHours < 1) add(15, 'high', 'The main pool is under an hour old: this is peak rug territory.');
    else if (t.poolAgeHours < 24) add(12, 'med', `The main pool is about ${Math.max(1, Math.round(t.poolAgeHours))} hours old: most rug patterns happen in day one.`);
    else if (t.poolAgeHours < 72) add(6, 'low', `The main pool is about ${Math.round(t.poolAgeHours / 24)} days old: still very young.`);
  }

  // Holder concentration: who can dump on you?
  if (t.top10HolderPct != null) {
    if (t.top10HolderPct > 60) add(18, 'high', `Top 10 holders control ${t.top10HolderPct.toFixed(0)}% of supply: a few wallets can crash this at will.`);
    else if (t.top10HolderPct > 40) add(10, 'med', `Top 10 holders control ${t.top10HolderPct.toFixed(0)}% of supply.`);
    else if (t.top10HolderPct > 25) add(5, 'low', `Top 10 holders control ${t.top10HolderPct.toFixed(0)}% of supply.`);
    else ok(`Top 10 holders control ${t.top10HolderPct.toFixed(0)}% of supply, which is reasonably spread.`);
  }
  if (t.largestHolderPct != null) {
    if (t.largestHolderPct > 20) add(10, 'high', `One wallet holds ${t.largestHolderPct.toFixed(0)}% of supply on its own.`);
    else if (t.largestHolderPct > 10) add(5, 'med', `The largest single wallet holds ${t.largestHolderPct.toFixed(0)}% of supply.`);
  }
  if (t.devHoldingPct != null) {
    if (t.devHoldingPct > 10) add(12, 'high', `The developer wallet still holds about ${t.devHoldingPct.toFixed(0)}% of supply.`);
    else if (t.devHoldingPct > 5) add(6, 'med', `The developer wallet holds about ${t.devHoldingPct.toFixed(0)}% of supply.`);
  }
  if (t.holdersCount != null) {
    if (t.holdersCount < 100) add(8, 'med', `Only ${fmt(t.holdersCount)} holders: a tiny crowd is easy to fake and hard to exit into.`);
    else if (t.holdersCount < 500) add(4, 'low', `${fmt(t.holdersCount)} holders so far: still a small crowd.`);
  }

  // CoinGecko GT Score as one input among many, never the verdict itself.
  if (t.gtScore != null) {
    if (t.gtScore < 40) add(10, 'med', `CoinGecko GT Score is low (${Math.round(t.gtScore)}/100).`);
    else if (t.gtScore < 60) add(5, 'low', `CoinGecko GT Score is middling (${Math.round(t.gtScore)}/100).`);
  }

  // Sell pressure from recent trades (share of traded USD that was sells).
  if (t.sellPressure != null) {
    const pct = Math.round(t.sellPressure * 100);
    if (t.sellPressure > 0.75) add(12, 'high', `Sellers are dominating: ${pct}% of recent traded value was sells.`);
    else if (t.sellPressure > 0.65) add(8, 'med', `Sellers dominated recent trades: ${pct}% of traded value was sells.`);
    else if (t.sellPressure > 0.55) add(4, 'low', `Slightly more selling than buying recently (${pct}% of traded value was sells).`);
    else ok(`Recent trade flow is balanced or buy-led (${pct}% of traded value was sells).`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const verdict = score >= 75 ? 'Looks comparatively clean'
    : score >= 50 ? 'Proceed only small, eyes open'
    : score >= 30 ? 'High risk: most buyers lose here'
    : 'Avoid: multiple rug-pattern flags';
  return { score, verdict, flags };
}

const fmt = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });

if (typeof module !== 'undefined' && module.exports) module.exports = { scoreToken };
