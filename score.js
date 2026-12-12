// SolGuard Pre-Swap Check - scoring engine (new feature, built 11 Dec 2026)
// Input: normalised data (see normalize.js). Output: SolGuard's own score,
// verdict and plain-language flags. Scores and labels are SolGuard's,
// not CoinGecko fields. Every deduction is listed with its points so the
// user can see exactly why a token scored the way it did.
//
// Maturity scaling (added 12 Dec 2026 after live testing): some flags mean
// different things at different scales. Live mint/freeze authority on a
// day-one memecoin is a rug lever; on a token with hundreds of millions in
// liquidity and millions of holders it is an issuer-trust question. A new
// deepest pool and 42% top-10 concentration likewise read differently for
// an established token (new venue, exchange wallets) than for a launch.
// So authority, pool-age and concentration penalties scale down with a
// transparent maturity score. Nothing is whitelisted by name: any token
// earns the same scaling by reaching the same scale, and young or small
// tokens keep the full penalties and original wording.
'use strict';

// Maturity points, 0 to 9: three independent scale signals, 0 to 3 each.
// Market cap is used rather than FDV on purpose: low-float FDV is easy to
// inflate, market cap plus liquidity plus holders together are not.
function maturityPoints(t) {
  const band = (v, cuts) => (v == null ? 0 : cuts.filter(c => v >= c).length);
  return band(t.liquidityUsd, [50000, 500000, 5000000])
    + band(t.marketCapUsd, [5000000, 50000000, 500000000])
    + band(t.holdersCount, [2000, 20000, 200000]);
}

// Penalty multipliers by maturity points (index 0..9). Young tokens (0 to 2
// points) pay full price. Pool age is fully suppressed only at 7+ points,
// where a young deepest pool cannot plausibly be a day-one launch.
const AUTHORITY_FACTOR = [1, 0.9, 0.8, 0.65, 0.55, 0.45, 0.35, 0.25, 0.18, 0.12];
const POOL_AGE_FACTOR = [1, 1, 1, 0.75, 0.5, 0.35, 0.2, 0, 0, 0];
const CONCENTRATION_FACTOR = [1, 1, 1, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25];

function scoreToken(t) {
  const flags = [];
  let score = 100;
  const add = (points, level, text) => { score -= points; flags.push({ level, points, text }); };
  const ok = (text) => flags.push({ level: 'ok', points: 0, text });

  const maturity = maturityPoints(t);
  const scaled = (base, factor) => (factor === 0 ? 0 : Math.max(1, Math.round(base * factor)));
  // Flag severity follows the scaled points only when scaling actually
  // reduced the penalty; young tokens keep their original levels exactly.
  const levelFor = (baseLevel, points, factor) => {
    if (factor >= 1) return baseLevel;
    return points >= 15 ? 'high' : points >= 7 ? 'med' : 'low';
  };
  const scaleNote = () => {
    const bits = [];
    if (t.liquidityUsd != null) bits.push(`${money(t.liquidityUsd)} liquidity`);
    if (t.marketCapUsd != null) bits.push(`${money(t.marketCapUsd)} market cap`);
    if (t.holdersCount != null) bits.push(`${compact(t.holdersCount)} holders`);
    return bits.join(', ');
  };
  if (maturity >= 4) {
    ok(`Established token (${scaleNote()}): authority, pool-age and concentration penalties are scaled for that maturity. The raw numbers still show in the metrics and flags below.`);
  }

  // Authorities: the two classic rug levers on Solana, scaled by maturity.
  const authFactor = AUTHORITY_FACTOR[maturity];
  if (t.mintAuthorityLive === true) {
    const pts = scaled(25, authFactor);
    const text = maturity >= 7
      ? `Mint authority is live, as with most issuer-backed tokens. At this scale (${scaleNote()}) that is an issuer-trust question, not a rug pattern: you are trusting the issuer not to print against you.`
      : maturity >= 3
        ? `Mint authority is still live: new supply can be printed after you buy. The token has some establishment (${scaleNote()}), which lowers the rug risk, so the penalty is scaled, not removed.`
        : 'Mint authority is still live: new supply can be printed after you buy, diluting you to nothing.';
    add(pts, levelFor('high', pts, authFactor), text);
  } else if (t.mintAuthorityLive === false) ok('Mint authority is revoked: supply cannot be printed later.');
  else add(scaled(8, authFactor), levelFor('med', scaled(8, authFactor), authFactor), 'Mint authority could not be confirmed: treat supply as unverified.');

  if (t.freezeAuthorityLive === true) {
    const pts = scaled(25, authFactor);
    const text = maturity >= 7
      ? `Freeze authority is live, as with most issuer-backed tokens. At this scale (${scaleNote()}) that is an issuer or compliance power rather than a rug lever, but it is still trust in the issuer: they can freeze tokens in a wallet.`
      : maturity >= 3
        ? `Freeze authority is still live: your tokens can be frozen inside your wallet so you cannot sell. The token has some establishment (${scaleNote()}), which lowers the rug risk, so the penalty is scaled, not removed.`
        : 'Freeze authority is still live: your tokens can be frozen inside your wallet so you cannot sell.';
    add(pts, levelFor('high', pts, authFactor), text);
  } else if (t.freezeAuthorityLive === false) ok('Freeze authority is revoked: nobody can freeze your tokens.');
  else add(scaled(8, authFactor), levelFor('med', scaled(8, authFactor), authFactor), 'Freeze authority could not be confirmed: treat sellability as unverified.');

  if (t.isHoneypot === true) add(40, 'high', 'Flagged as a possible honeypot: buys may work while sells are blocked.');

  // Liquidity: can you actually get out?
  if (t.liquidityUsd != null) {
    if (t.liquidityUsd < 1000) add(25, 'high', `Liquidity is only $${fmt(t.liquidityUsd)}: exiting may be near impossible.`);
    else if (t.liquidityUsd < 10000) add(15, 'med', `Thin liquidity ($${fmt(t.liquidityUsd)}): small sells can crash the price.`);
    else if (t.liquidityUsd < 50000) add(7, 'low', `Liquidity is $${fmt(t.liquidityUsd)}: size your buy against the pool, not the hype.`);
    else ok(`Liquidity is $${fmt(t.liquidityUsd)} across its pools.`);
  } else add(10, 'med', 'No liquidity data returned: treat this token as unverified.');

  // Pool age: most rug patterns happen on day one. Scaled by maturity,
  // because a new deepest pool for a huge token is a new venue, not a launch.
  if (t.poolAgeHours != null) {
    const poolFactor = POOL_AGE_FACTOR[maturity];
    let base = 0, baseLevel = 'low', youngText = null;
    if (t.poolAgeHours < 1) { base = 15; baseLevel = 'high'; youngText = 'The main pool is under an hour old: this is peak rug territory.'; }
    else if (t.poolAgeHours < 24) { base = 12; baseLevel = 'med'; youngText = `The main pool is about ${Math.max(1, Math.round(t.poolAgeHours))} hours old: most rug patterns happen in day one.`; }
    else if (t.poolAgeHours < 72) { base = 6; baseLevel = 'low'; youngText = `The main pool is about ${Math.round(t.poolAgeHours / 24)} days old: still very young.`; }
    if (base > 0) {
      const pts = scaled(base, poolFactor);
      if (pts === 0) {
        flags.push({ level: 'low', points: 0, text: `The deepest pool is only about ${ageText(t.poolAgeHours)} old, but with ${scaleNote()} that reads as a new venue for an established token, not a day-one launch, so no points come off.` });
      } else if (maturity >= 3) {
        add(pts, levelFor(baseLevel, pts, poolFactor), `The main pool is about ${ageText(t.poolAgeHours)} old. Its scale (${scaleNote()}) makes a day-one rug less likely, so this penalty is scaled down.`);
      } else {
        add(pts, baseLevel, youngText);
      }
    }
  }

  // Holder concentration: who can dump on you? Scaled by maturity, because
  // top wallets of an established token are mostly exchanges and custodians.
  const concFactor = CONCENTRATION_FACTOR[maturity];
  if (t.top10HolderPct != null) {
    let base = 0, baseLevel = 'low';
    if (t.top10HolderPct > 60) { base = 18; baseLevel = 'high'; }
    else if (t.top10HolderPct > 40) { base = 10; baseLevel = 'med'; }
    else if (t.top10HolderPct > 25) { base = 5; baseLevel = 'low'; }
    if (base === 0) {
      ok(`Top 10 holders control ${t.top10HolderPct.toFixed(0)}% of supply, which is reasonably spread.`);
    } else {
      const pts = scaled(base, concFactor);
      const pct = t.top10HolderPct.toFixed(0);
      const text = maturity >= 6
        ? `Top 10 holders control ${pct}% of supply. Across ${compact(t.holdersCount)} holders that mostly reflects exchange and custodian wallets rather than a few insiders, so the penalty is scaled down, not ignored.`
        : maturity >= 3
          ? `Top 10 holders control ${pct}% of supply. With ${compact(t.holdersCount)} holders some of that is likely exchange wallets, so the penalty is scaled, not removed.`
          : baseLevel === 'high'
            ? `Top 10 holders control ${pct}% of supply: a few wallets can crash this at will.`
            : `Top 10 holders control ${pct}% of supply.`;
      add(pts, levelFor(baseLevel, pts, concFactor), text);
    }
  }
  if (t.largestHolderPct != null) {
    let base = 0, baseLevel = 'low';
    if (t.largestHolderPct > 20) { base = 10; baseLevel = 'high'; }
    else if (t.largestHolderPct > 10) { base = 5; baseLevel = 'med'; }
    if (base > 0) {
      const pts = scaled(base, concFactor);
      const pct = t.largestHolderPct.toFixed(0);
      const text = maturity >= 6
        ? `One wallet holds ${pct}% of supply. At this scale that is most likely an exchange or custodian wallet, so the penalty is scaled down. Still worth knowing it exists.`
        : maturity >= 3
          ? `The largest single wallet holds ${pct}% of supply. It may be an exchange wallet at this holder count, so the penalty is scaled, not removed.`
          : baseLevel === 'high'
            ? `One wallet holds ${pct}% of supply on its own.`
            : `The largest single wallet holds ${pct}% of supply.`;
      add(pts, levelFor(baseLevel, pts, concFactor), text);
    }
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
  return { score, verdict, flags, maturityPoints: maturity };
}

const fmt = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
const compact = n => (n == null ? 'unknown'
  : n >= 1e6 ? (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M'
  : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'
  : fmt(n));
const money = n => (n == null ? 'unknown'
  : n >= 1e9 ? '$' + (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B'
  : n >= 1e6 ? '$' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
  : n >= 1e3 ? '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'
  : '$' + fmt(n));
const ageText = h => (h < 1 ? 'under an hour' : h < 48 ? `${Math.max(1, Math.round(h))} hours` : `${Math.round(h / 24)} days`);

if (typeof module !== 'undefined' && module.exports) module.exports = { scoreToken, maturityPoints };
