# Wallet Wrap (wrap.statem.finance)

"Where could your wallet take you?" — connect a Solana or Base wallet and sign
a free message to prove it's yours, then get a wrap: a card of the places your wallet could take you, based on which of
seven published visa proof-of-funds thresholds it met on 30 November 2026. (Formerly "Wallet Passport"; the folder,
service and UTM names keep the old name.) Spec:
`docs/feature/pyle/where-does-your-wallet-take-you/spec.md`.

A separate app and a separate Railway service, so a traffic spike cannot touch
statement generation. Styled with the 2026 Statem site system
(`new statem designs/website/site.css`, copied to `web/src/site.css`).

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
cd ../web && npm install && npm run build
cd ../server && npm run dev          # http://localhost:3002
```

For frontend work, run `npm run dev` in `web/` too (port 8082, proxies the API).
`web/.env` needs `VITE_REOWN_PROJECT_ID` (copy it from `solana-statement-pro/.env`)
for Base wallets; Solana works without it.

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

## Before launch

- [ ] **A working CoinGecko key.** The key in the backend `.env` is a Pro key
      whose subscription is deactivated (HTTP 401, error 10004). Keyless works
      but allows only a few calls a minute, so first-time tokens take minutes.
      A Demo key (`COINGECKO_DEMO_API_KEY`) is enough for 2026 dates.
- [ ] Re-check all seven rows against official government pages, then set
      `source_kind = 'official'` and `verified_date` per row (a data change; the
      seed script never overwrites an official row).
- [ ] Optional: warm `price_cache` with the top liquid Solana/Base tokens before
      launch, so early visitors don't pay the cold-price cost.
- [ ] Deploy: follow `DEPLOY.md` (Dockerfile + `railway.json`, own Postgres,
      `/data` volume, `wrap.statem.finance`). Load test and tune
      `RPC_RPS` / `ALCHEMY_RPS` there.

## Known limits (all can only make a result lower, never higher)

- Solana: a token account opened, funded and closed entirely after the cut-off
  without the wallet in any of those transactions; a stake account created
  before the cut-off and fully withdrawn since; a token liquid at the cut-off but
  dead today.
- Wallets with > 3,000 transactions since the cut-off get "too active" (bots,
  market makers). The 1 January line gives up above 6,000.
- DeFi positions, NFTs and income-based programmes are out of scope for v1.
