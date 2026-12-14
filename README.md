# Wallet Wrap

**Where could your wallet take you?** Live at https://warp.statem.finance ([example result](https://warp.statem.finance/r/sample), no wallet needed)

You earn in crypto and want to study, work or travel abroad. Visas ask you to show savings, in euros, pounds or baht.
Wallet Wrap turns that into one clear answer:

- **Today, no wallet needed:** what seven visas ask you to show, in local currency, US dollars and SOL at the current price.
- **Your wrap:** connect a Solana (or Base) wallet, sign one free message, and get a card of the destinations whose
  funds threshold your wallet met on 30 November 2026. It never shows a balance.

It is an unverified check against published numbers, not immigration advice or a decision about a visa.

![Landing page](docs/screenshots/landing.png)
![What each visa asks for, in SOL today](docs/screenshots/today.png)
![Example result](docs/screenshots/example-result.png)

## How Coingecko API is used

Every figure depends on it. Calls are in `server/src/pricing/sources.ts`.

| Endpoint | What it does here |
| --- | --- |
| `/simple/price` | SOL in USD, EUR, GBP, THB and CAD in one call. Drives the live "in SOL today" table and the "next stop" figure on each result. Cached for a minute |
| `/coins/{id}/market_chart/range` | SOL and ETH prices at the cut-off and on 1 January 2026 |
| `/coins/{platform}/contract/{address}/market_chart/range` | Historical price of each other token a wallet held |
| `/coins/tether/history` | That day's exchange rates, to convert each visa threshold from its own currency |

A token other than SOL, ETH or a known stablecoin counts only if DefiLlama independently agrees with Coingecko's price
within 25%. That keeps spam airdrops out. Known stablecoins are counted at $1. If prices cannot be read, the check
fails and asks the person to retry; it never shows a lower result as if it were final.

## How Solana is used

- **Wallet connection and sign-in:** Phantom, Solflare, Backpack and others through Wallet Standard, plus Mobile Wallet
  Adapter on Android. The server issues a message, the wallet signs it, and the ed25519 signature is checked
  (`server/src/proof.ts`). No transaction and no fee. A bare address is refused.
- **On-chain balances at a past date:** Solana has no historical balance API, so the server takes today's SOL, SPL,
  Token-2022 and native stake balances and rewinds every transaction since the cut-off (`server/src/chains/solana.ts`).

## Built during the hackathon

This is a new, separate app. Its repository starts on 2 December 2026 and all of its history is in this repo.

- 2 to 4 December: wallet sign-in, Solana rewind, Base support, pricing, card renderer, share pages.
- 13 December: live "today" table, example result, a useful result for empty wallets, official sources for six of the
  seven thresholds.

**What it reuses from Statem**, an existing product by the same team: the visual design system (`web/src/site.css`,
fonts and logo) and the two-source token pricing rule.

## Code layout

| Path | What |
| --- | --- |
| `server/` | Node 22 + Express 5 + Prisma (own Postgres, versioned migrations). API, card renderer (Playwright), `/r/:id` share pages, and serves `web/dist` |
| `web/` | Vite + React 18. Landing/processing screen and result page |

## Run locally

```bash
createdb wallet_passport
cd server && cp .env.example .env   # fill in keys; see below
npm install && npx playwright install chromium
npx prisma migrate dev && npm run db:seed
cd ../web && cp .env.example .env && npm install && npm run build
cd ../server && npm run dev          # http://localhost:3002
```

In `server/.env` you need `DATABASE_URL`, `ADDRESS_HASH_SALT` (any long random string) and `HELIUS_API_KEY`. Add `COINGECKO_DEMO_API_KEY` (free) or `COINGECKO_API_KEY` (paid plans, including Analyst). Without one the app
uses Coingecko's public limits and the first check of a wallet with many tokens is slow.

For frontend work, run `npm run dev` in `web/` too (port 8082, proxies the API). Base wallets need
`VITE_REOWN_PROJECT_ID` in `web/.env` and `ALCHEMY_API_KEY` in `server/.env`; Solana works without them.

Production startup: `npm start` applies migrations, inserts any missing
programme rows (never overwrites existing ones), then serves. Deploying:
see `DEPLOY.md`.

`npm test` in `server/` runs the pure-logic tests (ladder, copy, liquidity rule,
rewind, card contents). `npm run typecheck` / `npm run build` in each folder.

## Endpoints

| | |
| --- | --- |
| `POST /wrap/challenge` | `{ address }` → `{ chain, address, message, token, expiresAt }`. The free message the wallet signs. Stateless: `token` is an HMAC of the message; valid 10 minutes |
| `POST /wrap` | `{ proofs: [{ address, message, token, signature }] (1..5), showAddress?: boolean }` → `{ id }`. **Bare addresses are refused.** Solana signatures are base58 ed25519; Base are 0x hex, checked offline (plain wallets) or via ERC-1271/6492 on Base (smart wallets). Rate-limited per IP. Errors: 400 `invalid_proof` (with `index`), 422 `too_active`, 502 `provider_unavailable` |
| `GET /wrap/:id` | Stamps, count, next threshold + progress, year line state, copy, share links, disclaimer |
| `GET /wrap/:id/card.png` | 1600×900 card. Cached as a file per (id, year-line state) |
| `GET /` | Landing page, sent with meta tags, JSON-LD (WebApplication + FAQPage) and readable content for crawlers that run no JavaScript |
| `GET /r/:id` | Share page: og/twitter `summary_large_image` tags, readable result, `noindex` (fetchable, never a search result) |
| `GET /robots.txt`, `/sitemap.xml`, `/llms.txt`, `/og.png` | Crawl policy (everyone allowed, AI agents named), sitemap, plain-text summary for AI agents, landing preview image |
| `GET /today` | Each threshold in USD and SOL at the current price, with SOL needed at the cut-off. 503 when prices are unavailable |
| `GET /wrap/sample`, `/r/sample` | The example result. Invented, labelled SAMPLE, not stored |
| `GET /programmes` | The live ladder with sources and check dates |

## How a result is computed

1. **Balances at the cut-off.** Base: archive reads at the block for the instant
   (`eth_getBalance`, `balanceOf` on every ERC-20 ever received). Solana: no
   historical balance API, so today's balances are **rewound**: every transaction
   since the instant (wallet + token accounts) is parsed 100 at a time via Helius
   `/v0/transactions` and subtracted. Native stake accounts count if created
   before the instant.
2. **What counts** (same rule as the statement engine's `evm/pricing.ts`): SOL/ETH
   and native stake always; known stablecoins by address at $1; any other token
   only if CoinGecko and DefiLlama both price it, DefiLlama confidence ≥ 0.5, and
   they agree within 25%. Token accounts/contracts that are not stable or liquid
   on DefiLlama today are not even replayed (spam can't change the value).
3. **Thresholds** are stored in local currency in the `programme` table and
   converted at the cut-off-day rate (CoinGecko USDT daily snapshot).
4. **Store** stamp ids, next id and progress %. The USD value is never written.
   Addresses are stored only as an HMAC (`ADDRESS_HASH_SALT`), which is also the
   one-result-per-address-set cache key; the truncated address only if
   "show address" is on.
5. **1 January line** runs after the result exists and updates the row; the page
   polls and the card re-renders. A pending line older than 10 minutes (process
   died) reads as unavailable.

Prices and FX at both instants are cached forever in `price_cache` (a definite
"no price" too). A transient provider failure fails the request with "try
again" — never a silently lower count, because results are cached forever.

## Open items

- [ ] **Coingecko key in production**, so first-time tokens are not throttled.
- [ ] **Germany's EUR 45 per day** still cites a secondary source: the German government sites refuse automated reads.
      Check it by hand, then set `source_kind = 'official'`, the source and `verified_date` on that row.
- [ ] Load test and tune `RPC_RPS` / `ALCHEMY_RPS`.

## Known limits (all can only make a result lower, never higher)

- Solana: a token account opened, funded and closed entirely after the cut-off
  without the wallet in any of those transactions; a stake account created
  before the cut-off and fully withdrawn since; a token liquid at the cut-off but
  dead today.
- Wallets with > 3,000 transactions since the cut-off get "too active" (bots,
  market makers). The 1 January line gives up above 6,000.
- DeFi positions, NFTs and income-based programmes are out of scope for v1.
