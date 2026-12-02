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
with the bundled fonts, and served the share page's `og:image` tag.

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
```

| Variable | Notes |
|---|---|
| `DATABASE_URL` | The reference form keeps it in sync with the database service |
| `PUBLIC_URL` | **Required in production; the server will not boot without it.** Share links and the X preview image are built from it. Until DNS is ready, use the Railway domain from step 4, then switch. |
| `ADDRESS_HASH_SALT` | Generate once with `openssl rand -hex 32` and **never change it**. Changing it breaks the one-result-per-wallet cache and orphans every stored result. Keep a copy in your password manager. |
| `COINGECKO_*` | A Demo key goes in `COINGECKO_DEMO_API_KEY`, a Pro key in `COINGECKO_API_KEY`. Putting a Pro key in the Demo slot gives HTTP 400s (the log names the cause). |
| `RPC_RPS` / `ALCHEMY_RPS` | Requests per second to Helius and Alchemy. Raise them to match your plans. |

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

## 5. Check the deploy

```bash
U=https://wrap.statem.finance
curl -s $U/health                                   # {"ok":true}
curl -s $U/programmes | head -c 200                 # 7 rows
curl -s -X POST $U/wrap -H 'content-type: application/json' \
  -d '{"addresses":["<a Solana or Base wallet you own>"]}'   # {"id":"…"}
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

## 6. Before the public launch (15 December)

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
