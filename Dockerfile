# Wallet Passport: one image serving the API, the card renderer, the share
# pages and the built frontend. Build context is wallet-passport/.

# ── 1. Frontend ──────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# Vite inlines VITE_* at build time. Railway passes service variables with these
# names as build args automatically. Without the Reown id, Base wallets are off.
ARG VITE_REOWN_PROJECT_ID=""
ARG VITE_MWA_REMOTE_HOST=""
ENV VITE_REOWN_PROJECT_ID=$VITE_REOWN_PROJECT_ID \
    VITE_MWA_REMOTE_HOST=$VITE_MWA_REMOTE_HOST
RUN npm run build

# ── 2. Server ────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS server
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# Schema first: the postinstall hook runs `prisma generate`.
COPY server/prisma ./prisma
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# ── 3. Runtime ───────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    WEB_DIST=/app/web/dist \
    CARD_DIR=/data/cards
WORKDIR /app/server
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=server /app/server/package.json ./
COPY --from=server /app/server/node_modules ./node_modules
# Headless Chromium (shell only) plus its system libraries, pinned to the installed Playwright.
RUN npx playwright install --with-deps --only-shell chromium && rm -rf /var/lib/apt/lists/*
COPY --from=server /app/server/prisma ./prisma
COPY --from=server /app/server/dist ./dist
COPY server/assets ./assets
COPY --from=web /app/web/dist /app/web/dist
RUN mkdir -p /data/cards
EXPOSE 3002
CMD ["npm", "start"]
