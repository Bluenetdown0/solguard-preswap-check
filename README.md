# SolGuard Pre-Swap Check

Paste a Solana token address **before** you buy. Get a plain-language risk report in seconds: mint and freeze authority, liquidity, pool age, holder concentration and sell pressure, combined into one transparent score where every deduction is shown.

Read-only throughout. No wallet connection, no signing, no custody. Built phone-first for the people most exposed to rug patterns: retail buyers on mobile, including the Nigerian Solana community SolGuard NG serves.

**Live demo:** https://solguard-preswap-check.vercel.app
**Demo video:** https://youtu.be/GiAONcxZdBs
**Track:** Consumer Apps, Superteam x CoinGecko "Long Tail" hackathon

## What it does

1. You paste a Solana token mint address (or open a shared report link).
2. The backend pulls live market and holder data from the CoinGecko API and cross-checks mint/freeze authority directly on Solana RPC.
3. You get a score out of 100, a plain-language verdict ("Avoid: multiple rug-pattern flags", "Proceed only small, eyes open", "Looks comparatively clean"), a metrics grid, and every flag with the exact points it cost.
4. Copy the report link and send it to whoever is about to buy. Opening the link re-runs the check live.

Two built-in demo reports (rug pattern and healthy token, clearly labelled as sample data) show the format even before live data is switched on.

## Screenshots

The home screen, a labelled demo report, and two live checks from 12 Dec 2026. Live scores move with market data, so opening the app may show different numbers.

![SolGuard Pre-Swap Check home screen](docs/screenshots/home.png)

![Demo rug-pattern report scoring 6 out of 100](docs/screenshots/demo-rug-pattern.png)

![Live USDC check scoring 88 out of 100 on 12 Dec 2026](docs/screenshots/live-usdc-check.png)

![Live young-token check scoring 57 out of 100 on 12 Dec 2026](docs/screenshots/live-young-token-check.png)

## How the CoinGecko API is used

CoinGecko onchain data is the core of every report. All calls are server-side; the API key lives in an environment variable and never reaches the browser or git.

| Endpoint | What it powers |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{address}/info` | GT Score, holder count, top-10 distribution, mint/freeze authority labels, honeypot flag, developer holding |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Price, FDV, market cap, total liquidity, 24h volume, deepest pool (reserve, age, DEX, 24h buys/sells) |
| `GET /onchain/networks/solana/tokens/{address}/top_holders?holders=10` | Exact top-10 concentration and largest single wallet (Analyst plan and above) |
| `GET /onchain/networks/solana/tokens/{address}/trades` | Sell pressure: USD-weighted share of recent trades that were sells (up to last 300 trades in 24h) |

Design choices worth noting:

- **Graceful degradation.** Each endpoint is fetched independently. If `top_holders` fails, concentration falls back to the distribution figure in token info. If `trades` fails, sell pressure falls back to the deepest pool's 24h buy/sell counts. The report states which source each number came from.
- **Labelled wallets excluded.** Holders labelled as LP pool, lock or burn are excluded from concentration (they cannot dump), and the excluded share is disclosed in the report.
- **Quota protection.** Results are cached for 60 seconds per token and the local server rate-limits per IP, so one viral link cannot burn the API quota.
- **Attribution.** Every report carries "Data by CoinGecko API". Scores and verdicts are SolGuard's own, not CoinGecko fields.

## How Solana is used

- The product is Solana-native: it checks SPL token mints, Solana DEX pools and Solana holder distribution via the CoinGecko `solana` network.
- **Direct chain cross-check.** Mint and freeze authority, the two most important rug levers, are read straight from the mint account via Solana JSON-RPC (`getAccountInfo`, parsing the SPL mint layout). The chain read wins over provider labels when available, and the report says which source was used.
- **Address validation.** Pasted addresses are validated as base58 encoding exactly 32 bytes before any API call is spent.
- **Safety model.** The app never asks for a wallet connection, a signature or a seed phrase. It cannot move funds. That is deliberate: a safety tool that asks for signing rights teaches the wrong habit.

## Scoring, in the open

Every token starts at 100. Deductions: live mint authority -25, live freeze authority -25, possible honeypot -40, liquidity under $1,000 / $10,000 / $50,000: -25 / -15 / -7, pool under 1h / 24h / 3 days: -15 / -12 / -6, top-10 holders over 60% / 40% / 25%: -18 / -10 / -5, single wallet over 20% / 10%: -10 / -5, developer holding over 10%: -12, under 100 holders: -8, GT Score under 40: -10, sellers over 75% / 65% / 55% of recent traded value: -12 / -8 / -4. Unknown authority or liquidity data also costs points: unverified is not the same as safe.

Bands: 75+ looks comparatively clean, 50 to 74 proceed only small, 30 to 49 high risk, under 30 avoid. A high score never makes a token safe; it only means the common rug patterns were not found. Not financial advice.

**Maturity scaling.** Some flags mean different things at different scales, so authority, pool-age and concentration penalties scale down as a token proves scale. Live mint/freeze authority on a day-one launch is a rug lever; on a token with hundreds of millions in liquidity and millions of holders it is an issuer-trust question. A deepest pool that is a day old is a launch signal for a small token and a new venue for a huge one. Top-10 concentration across millions of holders mostly reflects exchange and custodian wallets. Maturity is scored 0 to 9 from three independent signals, 0 to 3 points each: liquidity ($50K / $500K / $5M), market cap ($5M / $50M / $500M; FDV is deliberately not used, low-float FDV is easy to inflate) and holders (2,000 / 20,000 / 200,000). Penalty multipliers fall as maturity rises: at 9 points a -25 authority flag costs -3, concentration penalties cost a quarter, and pool age costs nothing, with each flag's text explaining the context. Young or small tokens (0 to 2 points) pay full price with the original wording. Nothing is whitelisted by name or ticker; any token earns the same scaling by reaching the same scale, and every scaled deduction still shows its points. This was added on 12 Dec 2026 after live testing showed USDC scoring 18/100 "Avoid" on technically true but context-free flags; it now scores in the clean band with the issuer-trust caveats shown.

The engine is covered by fixture tests (`npm test`): a rug-pattern token scores 2/100 (Avoid), a healthy token scores 100/100, an established issuer-backed profile modelled on live USDC numbers scores 88/100 with scaled, explained flags, a young token with the same authority flags still scores 0/100 (Avoid), and partial API failures still produce an honest report.

## New-feature disclosure (existing project rule)

SolGuard NG existed before this hackathon. To be exact about what is old and what is new:

**Existed before 1 Dec 2026**
- SolGuard NG wallet safety checker (built November 2026): paste a Solana *wallet* address, get read-only checks for delegates/approvals, frozen accounts, freeze/mint authorities on held tokens, dust and a wallet risk score. Public repo and live page, submitted to the Solana Foundation Nigeria grant.
- Shareable report links for wallet reports (built 10 Dec 2026, separate from this entry).

**New for Long Tail (built from 11 Dec 2026, this repository)**
- The entire Pre-Swap Check: token-level (not wallet-level) checking before a buy.
- All CoinGecko API integration (token info, top pools, top holders, trades). SolGuard had no CoinGecko integration before.
- The pre-swap scoring engine, holder-concentration and sell-pressure factors, and plain-language verdicts.
- The Solana RPC mint-account authority cross-check.
- This phone-first page, demo reports, shareable token report links, backend and deployment setup.

The two tools share a name, a mission and a design language. The hackathon entry is the new pre-swap feature, clearly separate from the earlier wallet checker.

## Setup

Requirements: Node.js 18 or newer. No dependencies to install.

```bash
# 1. Get a CoinGecko Analyst (or above) API key
# 2. Run locally
COINGECKO_API_KEY=your_key_here node server.js
# open http://localhost:8787
```

Without a key the page and demo reports still work; live checks return a clear 503 message instead of a fake score.

Environment variables (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `COINGECKO_API_KEY` | For live checks | CoinGecko Analyst key, server-side only |
| `SOLANA_RPC_URL` | No | Solana RPC endpoint, defaults to public mainnet |
| `PORT` | No | Local/Render port, defaults to 8787 |

Tests (no key needed, fixture-based):

```bash
npm test
```

## Deployment

Primary route is Vercel (static page plus one serverless function at `api/check.js`, environment variable set in the dashboard). A Render fallback is included (`render.yaml`, runs `server.js`).

## Project layout

```text
index.html        phone-first page (demo reports run fully client-side)
score.js          transparent scoring engine (shared by browser and server)
normalize.js      CoinGecko response parsing, concentration and sell pressure
lib/check.js      orchestrates API calls, fallbacks and scoring
lib/handler.js    /api/check validation, cache and error handling
lib/solana.js     Solana RPC mint authority cross-check
api/check.js      Vercel serverless entry
server.js         local / Render server (static allowlist, rate limit)
test/             fixture tests, no API key needed
docs/screenshots/ README screenshots (home, demo and live checks)
```

## Team

Dennis Anthony (Blue), Nigeria. Solo builder. X: @bluenetdown, GitHub: @bluenetdown0.

## Licence

MIT.
