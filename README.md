# SolGuard Pre-Swap Check

Paste a Solana token address **before** you buy. Get a plain-language risk report in seconds: mint and freeze authority, liquidity, pool age, holder concentration and sell pressure, combined into one transparent score where every deduction is shown.

Read-only throughout. No wallet connection, no signing, no custody. Built phone-first for the people most exposed to rug patterns: retail buyers on mobile, including the Nigerian Solana community SolGuard NG serves.

**Live demo:** [add deployed URL]
**Demo video:** [add video URL]
**Track:** Consumer Apps, Superteam x CoinGecko "Long Tail" hackathon

## What it does

1. You paste a Solana token mint address (or open a shared report link).
2. The backend pulls live market and holder data from the CoinGecko API and cross-checks mint/freeze authority directly on Solana RPC.
3. You get a score out of 100, a plain-language verdict ("Avoid: multiple rug-pattern flags", "Proceed only small, eyes open", "Looks comparatively clean"), a metrics grid, and every flag with the exact points it cost.
4. Copy the report link and send it to whoever is about to buy. Opening the link re-runs the check live.

Two built-in demo reports (rug pattern and healthy token, clearly labelled as sample data) show the format even before live data is switched on.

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

The engine is covered by fixture tests (`npm test`): a rug-pattern token scores 2/100 (Avoid), a healthy token scores 100/100, and partial API failures still produce an honest report.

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

Primary route is Vercel (static page plus one serverless function at `api/check.js`, environment variable set in the dashboard). A Render fallback is included (`render.yaml`, runs `server.js`). Full phone-friendly steps are in `DEPLOY.md`.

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
```

## Team

Dennis Anthony (Blue), Nigeria. Solo builder. X: @bluenetdown, GitHub: @bluenetdown0.

## Licence

MIT.
