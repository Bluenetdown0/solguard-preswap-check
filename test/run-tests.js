// Fixture tests: proves scoring, normalisation, fallbacks and validation
// without an API key. Run: npm test
'use strict';

const assert = require('assert');
const { scoreToken } = require('../score.js');
const { parseTopHolders, parseTrades, isValidSolanaAddress } = require('../normalize.js');
const { parseMintAccount } = require('../lib/solana.js');
const { checkToken } = require('../lib/check.js');
const { handleCheck } = require('../lib/handler.js');
const { rug, healthy, established, young, mockCg, mintAccountBase64 } = require('./fixtures.js');

let passed = 0;
function ok(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed += 1; console.log('  ok -', name); });
}

(async () => {
  console.log('SolGuard Pre-Swap Check tests');

  await ok('address validation accepts real mints, rejects junk', () => {
    assert.strictEqual(isValidSolanaAddress('So11111111111111111111111111111111111111112'), true);
    assert.strictEqual(isValidSolanaAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), true);
    assert.strictEqual(isValidSolanaAddress('not-an-address'), false);
    assert.strictEqual(isValidSolanaAddress('0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl'), false);
    assert.strictEqual(isValidSolanaAddress(''), false);
    assert.strictEqual(isValidSolanaAddress(null), false);
  });

  await ok('top_holders parsing excludes labelled LP wallet', () => {
    const h = parseTopHolders(rug.topHolders);
    assert.strictEqual(h.largestHolderPct, 22);
    assert.strictEqual(h.top10HolderPct, 57); // 22+14+9+5+3+2+1+0.6+0.4, LP 30 excluded
    assert.strictEqual(h.excludedLabelledPct, 30);
  });

  await ok('trades parsing computes USD-weighted sell pressure', () => {
    const t = parseTrades(rug.trades);
    assert.ok(Math.abs(t.sellPressure - 2350 / 3000) < 0.001, String(t.sellPressure));
    assert.strictEqual(t.tradeCount, 7);
    const h = parseTrades(healthy.trades);
    assert.ok(h.sellPressure < 0.5);
  });

  await ok('mint account parsing reads authority tags', () => {
    const live = parseMintAccount(mintAccountBase64({ mintLive: true, freezeLive: false }));
    assert.deepStrictEqual([live.mintAuthorityLive, live.freezeAuthorityLive], [true, false]);
    const revoked = parseMintAccount(mintAccountBase64({ mintLive: false, freezeLive: false }));
    assert.deepStrictEqual([revoked.mintAuthorityLive, revoked.freezeAuthorityLive], [false, false]);
    assert.strictEqual(parseMintAccount('AAAA'), null);
  });

  await ok('rug-pattern token scores low with Avoid verdict', async () => {
    const r = await checkToken('So11111111111111111111111111111111111111112', { cg: mockCg(rug), rpcUrl: null });
    console.log('    rug score:', r.score, '-', r.verdict);
    assert.ok(r.score <= 25, 'score ' + r.score);
    assert.ok(r.verdict.startsWith('Avoid'));
    assert.strictEqual(r.token.top10HolderPct, 57);
    assert.strictEqual(r.token.largestHolderPct, 22);
    assert.ok(r.token.sellPressure > 0.75);
    assert.ok(r.flags.some(f => f.level === 'high' && /Mint authority/.test(f.text)));
    assert.ok(r.notes.some(n => /Excluded 30%/.test(n)));
  });

  await ok('healthy token scores high with clean verdict', async () => {
    const r = await checkToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { cg: mockCg(healthy), rpcUrl: null });
    console.log('    healthy score:', r.score, '-', r.verdict);
    assert.ok(r.score >= 90, 'score ' + r.score);
    assert.ok(r.verdict.startsWith('Looks comparatively clean'));
    assert.ok(r.flags.every(f => f.level === 'ok'));
  });

  await ok('partial failure: holders and trades down, fallbacks engage', async () => {
    const r = await checkToken('So11111111111111111111111111111111111111112', {
      cg: mockCg(rug, ['/top_holders', '/trades']), rpcUrl: null,
    });
    assert.strictEqual(r.token.top10HolderPct, 57); // from info distribution
    assert.strictEqual(r.sources.concentration, 'token info distribution');
    assert.ok(Math.abs(r.token.sellPressure - 260 / 380) < 0.001); // pool tx counts
    assert.ok(r.score <= 35, 'still flagged, score ' + r.score);
  });

  await ok('total data failure raises NO_DATA, never a fake score', async () => {
    await assert.rejects(
      checkToken('So11111111111111111111111111111111111111112', { cg: mockCg(rug, ['/info', 'include=top_pools']), rpcUrl: null }),
      e => e.code === 'NO_DATA'
    );
  });

  await ok('chain authority read overrides provider labels', async () => {
    // Provider fixture says mint live; chain fixture says both revoked.
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({ result: { value: { data: [mintAccountBase64({ mintLive: false, freezeLive: false }), 'base64'] } } }),
    });
    const r = await checkToken('So11111111111111111111111111111111111111112', {
      cg: mockCg(rug), rpcUrl: 'https://example.invalid', fetchImpl,
    });
    assert.strictEqual(r.token.mintAuthorityLive, false);
    assert.strictEqual(r.sources.authorities, 'Solana RPC mint account');
  });

  await ok('handler validates address and missing key honestly', async () => {
    const capture = () => {
      const c = { status: null, body: null };
      c.res = {
        writeHead(s) { c.status = s; },
        end(b) { c.body = JSON.parse(b); },
      };
      return c;
    };
    let c = capture();
    await handleCheck({ url: '/api/check?address=junk' }, c.res, { apiKey: '' });
    assert.strictEqual(c.status, 400);
    c = capture();
    await handleCheck({ url: '/api/check?address=So11111111111111111111111111111111111111112' }, c.res, { apiKey: '' });
    assert.strictEqual(c.status, 503);
    assert.ok(!/key/i.test(JSON.stringify(c.body)) || /not switched on/.test(c.body.error));
  });

  await ok('demo inputs in index.html score as advertised', () => {
    const rugDemo = scoreToken({ mintAuthorityLive: true, freezeAuthorityLive: false, liquidityUsd: 4200,
      poolAgeHours: 5, top10HolderPct: 57, largestHolderPct: 22, holdersCount: 340, gtScore: 32, sellPressure: 0.71 });
    const healthyDemo = scoreToken({ mintAuthorityLive: false, freezeAuthorityLive: false, liquidityUsd: 2400000,
      poolAgeHours: 24 * 400, top10HolderPct: 18, largestHolderPct: 4, holdersCount: 85000, gtScore: 88, sellPressure: 0.44 });
    console.log('    demo rug:', rugDemo.score, '| demo healthy:', healthyDemo.score);
    assert.ok(rugDemo.score < 30 && rugDemo.verdict.startsWith('Avoid'));
    assert.ok(healthyDemo.score >= 90);
  });

  await ok('established issuer-backed token is not Avoid (maturity scaling)', async () => {
    const r = await checkToken('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', { cg: mockCg(established), rpcUrl: null });
    console.log('    established score:', r.score, '-', r.verdict, '| maturity points:', r.maturityPoints);
    assert.strictEqual(r.maturityPoints, 9);
    assert.ok(r.score >= 75, 'score ' + r.score);
    assert.ok(!r.verdict.startsWith('Avoid'));
    // Flags are scaled and explained, never hidden.
    const mint = r.flags.find(f => /Mint authority/.test(f.text));
    const freeze = r.flags.find(f => /Freeze authority/.test(f.text));
    assert.ok(mint && mint.points <= 5 && /issuer-trust/.test(mint.text), JSON.stringify(mint));
    assert.ok(freeze && freeze.points <= 5 && /issuer/.test(freeze.text), JSON.stringify(freeze));
    const pool = r.flags.find(f => /deepest pool/.test(f.text));
    assert.ok(pool && pool.points === 0, JSON.stringify(pool));
    const conc = r.flags.find(f => /Top 10 holders control 42%/.test(f.text));
    assert.ok(conc && conc.points <= 5, JSON.stringify(conc));
  });

  await ok('young token with same authority flags still scores low', async () => {
    const r = await checkToken('So11111111111111111111111111111111111111112', { cg: mockCg(young), rpcUrl: null });
    console.log('    young score:', r.score, '-', r.verdict, '| maturity points:', r.maturityPoints);
    assert.strictEqual(r.maturityPoints, 0);
    assert.ok(r.score < 30, 'score ' + r.score);
    assert.ok(r.verdict.startsWith('Avoid'));
    const mint = r.flags.find(f => /Mint authority is still live/.test(f.text));
    assert.ok(mint && mint.points === 25 && mint.level === 'high', JSON.stringify(mint));
  });

  await ok('maturity scaling is earned by scale, not by FDV or name', () => {
    // Inflated FDV with thin liquidity and few holders earns nothing.
    const inflated = scoreToken({ mintAuthorityLive: true, freezeAuthorityLive: true,
      liquidityUsd: 40000, fdvUsd: 600000000, holdersCount: 900, poolAgeHours: 10,
      top10HolderPct: 50, largestHolderPct: 20, gtScore: 45, sellPressure: 0.6 });
    assert.strictEqual(inflated.maturityPoints, 0);
    assert.ok(inflated.score < 30 && inflated.verdict.startsWith('Avoid'));
    // Same flags at genuinely larger scale score strictly higher.
    const bigger = scoreToken({ mintAuthorityLive: true, freezeAuthorityLive: true,
      liquidityUsd: 2000000, marketCapUsd: 200000000, holdersCount: 150000, poolAgeHours: 20,
      top10HolderPct: 45, largestHolderPct: 15, gtScore: 70, sellPressure: 0.5 });
    assert.ok(bigger.maturityPoints >= 6 && bigger.score >= 50, 'score ' + bigger.score);
  });

  console.log(`\nAll ${passed} tests passed.`);
})().catch(e => { console.error('\nTEST FAILURE:', e.message); process.exit(1); });
