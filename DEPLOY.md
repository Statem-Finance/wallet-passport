# Deploying Wallet Passport to Railway

This puts Wallet Passport on Railway as **one service plus its own Postgres**,
served at `wrap.statem.finance`. That one service runs the API, the card
renderer, the `/r/:id` share pages and the built frontend.

**What's already in the repo**

| File | What it does |
|---|---|
| `Dockerfile` | Three stages: builds `web/`, compiles `server/`, then a slim runtime with Playwright's headless Chromium and its system libraries. About 430 MB. |
| `railway.json` | Dockerfile builder, health check on `/health`, 1 replica, restart on failure |
| `.dockerignore` | Keeps `node_modules`, `.env`, `dist` and cached cards out of the build |

**Tested locally (2 December 2026):** on a `linux/amd64` build against an empty
Postgres 16, the container applied both migrations, seeded 7 programmes,
answered `/health`, served the frontend and `/programmes`, rendered a card PNG
with the bundled fonts, and served the share page's `og:image` tag. After
wallet connect and SEO were added: `/robots.txt`, `/sitemap.xml`, `/llms.txt`,
`/og.png`, `/` and `/wrap/challenge` all answer 200 in the container, the canonical
URL comes from `PUBLIC_URL`, and the Reown id is baked into the bundle.

**What happens on every start** (`npm start`):
1. `prisma migrate deploy` applies new migrations. It never runs `db push`.
2. Any of the seven programmes **missing** from the table is inserted. Existing
   rows are never touched, so threshold corrections and the `official` flag made
   in the database survive every deploy.
3. The server listens on `$PORT`.

---

## 0. What you need

| Item | Notes |
|---|---|
| Railway account | Use the project that holds the statement backend, or a new one. The app doesn't talk to the backend, so either works. |
| Railway CLI | Only for option A in step 1: `npm i -g @railway/cli`, then `railway login`. It isn't installed on this machine yet. |
| Helius API key | Same key as the backend |
| Alchemy API key | Same key as the backend (Base mainnet must be enabled on the app) |
| **A working CoinGecko key** | The key in the backend's `.env` is a deactivated Pro key, so don't reuse it. A new free Demo key (starts with `CG-`) is enough. |
| Reown project id | Same `VITE_REOWN_PROJECT_ID` as the main site (Base wallets connect through it) |
| DNS access for `statem.finance` | For the `wrap` CNAME in step 4 |

---

## 1. Get the code to Railway

The build context is the **`wallet-passport/` folder**. It holds the Dockerfile
and both `server/` and `web/`.

**Option A, upload from your machine:**
```bash
cd "wallet-passport"
railway link                                  # choose the project and environment
railway up --service wallet-passport          # after creating the service in step 2
```

**Option B, from GitHub (continuous deploys):** `wallet-passport/` is already a
git repository. Push it to a private repo and connect that repo to the service in
step 2. Before pushing, check that `git status --ignored` lists `server/.env` as
ignored.

---

## 2. Create the database and the service

1. **New → Database → PostgreSQL.** Name it `wallet-passport-db`. Don't reuse the
   backend's database. (Neon also works, as the spec suggests; then use its
   pooled connection string as `DATABASE_URL`.)
2. **New → Empty service** (option A) or **GitHub repo** (option B). Name it
   `wallet-passport`. Railway reads `railway.json` and builds with the Dockerfile,
   so leave the build and start commands empty.
3. **Volume:** in the service, **New → Volume**, mount path **`/data`**. Rendered
   cards are cached in `/data/cards`. Without a volume they still work, but every
   deploy throws the cache away and cards re-render on first view.
4. **Replicas: keep 1.** The card cache volume can only attach to one replica,
   and duplicate requests are combined in memory. One instance renders a card in
   about 2.5 s on first view, and serves it from disk after that.

---

## 3. Variables

Set these on the `wallet-passport` service (**Variables → Raw editor**):

```bash
DATABASE_URL=${{wallet-passport-db.DATABASE_URL}}
PUBLIC_URL=https://wrap.statem.finance
ADDRESS_HASH_SALT=<openssl rand -hex 32>
HELIUS_API_KEY=<same as backend>
ALCHEMY_API_KEY=<same as backend>
COINGECKO_DEMO_API_KEY=<new CG- demo key>     # or COINGECKO_API_KEY=<working Pro key>
WRAP_RATE_LIMIT=20
RPC_RPS=8
ALCHEMY_RPS=25
VITE_REOWN_PROJECT_ID=<same as solana-statement-pro>
# VITE_MWA_REMOTE_HOST=<optional, same as the main site>
```

| Variable | Notes |
|---|---|
| `DATABASE_URL` | The reference form keeps it in sync with the database service |
| `PUBLIC_URL` | **Required in production; the server will not boot without it.** Share links and the X preview image are built from it. Until DNS is ready, use the Railway domain from step 4, then switch. |
| `ADDRESS_HASH_SALT` | Generate once with `openssl rand -hex 32` and **never change it**. Changing it breaks the one-result-per-wallet cache and orphans every stored result. Keep a copy in your password manager. |
| `COINGECKO_*` | A Demo key goes in `COINGECKO_DEMO_API_KEY`, a Pro key in `COINGECKO_API_KEY`. Putting a Pro key in the Demo slot gives HTTP 400s (the log names the cause). |
| `RPC_RPS` / `ALCHEMY_RPS` | Requests per second to Helius and Alchemy. Raise them to match your plans. |
| `VITE_REOWN_PROJECT_ID` | **Build-time.** Vite bakes it into the frontend, so changing it needs a redeploy (a rebuild), not just a restart. Railway passes it to the Docker build automatically. Without it, the Base button is disabled and Solana still works. |
| `VITE_MWA_REMOTE_HOST` | Optional, build-time. Enables the Solana Mobile QR flow on desktop/iOS, as on the main site. |

Already set by the image: `NODE_ENV=production`, `WEB_DIST`, `CARD_DIR=/data/cards`
and `PLAYWRIGHT_BROWSERS_PATH`. Railway sets `PORT`.

---

## 4. Domain

1. Service → **Settings → Networking → Generate domain** (for a first test) and
   **Custom domain → `wrap.statem.finance`**.
2. Add the CNAME Railway shows at your DNS provider for `statem.finance`.
3. When the certificate is issued, set `PUBLIC_URL=https://wrap.statem.finance`
   and redeploy.

---

### Reown domain allowlist

Reown only serves its modal to listed domains. In https://dashboard.reown.com →
the project → **Domains**, add `https://wrap.statem.finance` (and the Railway
domain while testing). Without this, **Connect Base wallet** opens an error
instead of the wallet list.

---

## 5. Check the deploy

```bash
U=https://wrap.statem.finance
curl -s $U/health                                   # {"ok":true}
curl -s $U/programmes | head -c 200                 # 7 rows
curl -s -X POST $U/wrap/challenge -H 'content-type: application/json' \
  -d '{"address":"<any Solana or Base address>"}'    # a message to sign
curl -s -X POST $U/wrap -H 'content-type: application/json' \
  -d '{"addresses":["<address>"]}'                   # 400: bare addresses are refused
```

Then make a real card **in a browser**: connect your own Solana wallet, sign,
and do the same with a Base wallet (and a Coinbase Smart Wallet if you have
one; that path is coded but has not been tested against a live smart wallet).
Then:

```bash
curl -s -o card.png -w "%{http_code}\n" $U/wrap/<id>/card.png
curl -s $U/r/<id> | grep -o 'twitter:card[^>]*'     # summary_large_image
```

Then:
- Open `$U/r/<id>` in a browser and check the card, the share buttons and the
  disclaimer.
- Paste the `/r/<id>` link into a draft post on X and check that the large image
  preview appears. X caches previews, so check a new id after each change.
- In the logs, the first check should show `seeded 7 programme row(s)` and a line
  like `wrap valued 1 address(es) … balances …ms, pricing …ms`.

---

## 6. Search engines and AI agents

Already built in: `/robots.txt` (allows everyone, names the major AI crawlers),
`/sitemap.xml`, `/llms.txt` (a plain-text summary for AI agents), a preview
image at `/og.png`, and pages that arrive as readable HTML with meta tags and
structured data, so crawlers that run no JavaScript (GPTBot, ClaudeBot,
PerplexityBot and most others) see the full content. Personal results
(`/r/…`) can be read by any bot (X previews, "summarise this link") but are
marked `noindex`, so they never appear in search results.

Do once, after the domain is live:
- [ ] Check what a crawler sees:
      `curl -s -A "GPTBot" $U/ | grep -o '<h1[^>]*>[^<]*'` and
      `curl -s $U/robots.txt`.
- [ ] **Google Search Console:** add `wrap.statem.finance` (a DNS TXT record),
      then submit `https://wrap.statem.finance/sitemap.xml`.
- [ ] **Bing Webmaster Tools:** add the site and submit the same sitemap. Bing's
      index feeds ChatGPT search and Copilot.
- [ ] Validate the structured data at https://search.google.com/test/rich-results
      and the preview at https://www.opengraph.xyz.
- [ ] **If you put Cloudflare in front of Railway:** turn **off** "Block AI
      bots" / "AI Scrapers and Crawlers" and check Bot Fight Mode. Those settings
      block GPTBot and ClaudeBot at the edge whatever robots.txt says. Railway on
      its own blocks nothing.

---

## 7. Before the public launch (15 December)

- [ ] **Warm the price cache.** The first wallet to hold a given token pays for
      CoinGecko lookups at both dates. After that, prices come from `price_cache`
      forever. Run 20–30 real wallets during the 13 December soft launch.
- [ ] **Re-check the seven thresholds** against official government pages. For
      each row, in the database:
      `update programme set source_url='…', source_name='…', verified_date='2026-12-…', source_kind='official' where id='…';`
      The page then stops labelling it "secondary source". No deploy needed.
- [ ] **Load test** `POST /wrap` against already-cached wallets (that measures
      the app; a cold wallet measures CoinGecko). Raise `WRAP_RATE_LIMIT` if the
      soft launch shows real users hitting it.
- [ ] **Corrections later** are data changes: `update programme …`. To retire a
      row, set `active=false`. Results already stored keep the ladder they were
      drawn from.

## Rolling back

**Deployments → previous deployment → Redeploy.** Both migrations so far only
add tables, so an older image runs fine against the newer database.
