import fs from "node:fs";
import path from "node:path";
import express from "express";
import { env } from "./env";
import { wrapRouter } from "./routes/wrap";
import { pagesRouter } from "./routes/pages";
import { seoRouter } from "./routes/seo";
import { cardKey, cardModel, getWrap, prisma, SAMPLE_ID } from "./wrap/service";
import { cachedCard, closeRenderer } from "./card/render";
import { insertMissingProgrammes } from "./seed";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1); // Railway's proxy; req.ip feeds the rate limiter
  app.disable("x-powered-by");
  app.use(express.json({ limit: "8kb" }));

  app.get("/health", (_req, res) => void res.json({ ok: true }));
  app.use(wrapRouter());
  app.use(seoRouter());
  // "/" and "/r/:id", sent with meta tags and crawler-readable content.
  app.use(pagesRouter());

  // The built frontend's assets, served from the same origin.
  // Hashed bundles are immutable; everything else gets a short cache.
  if (env.webDist && fs.existsSync(path.join(env.webDist, "index.html"))) {
    app.use(
      express.static(env.webDist, {
        index: false,
        setHeaders: (res, file) =>
          res.set("Cache-Control", file.includes(`${path.sep}assets${path.sep}index-`) || /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(file) ? "public, max-age=31536000, immutable" : "public, max-age=3600"),
      })
    );
  }
  return app;
}

async function main() {
  const added = await insertMissingProgrammes(prisma);
  if (added > 0) console.log(`[Statem] seeded ${added} programme row(s)`);
  const server = createApp().listen(env.port, () => {
    console.log(`[Statem] wallet passport listening on :${env.port}`);
    // The landing page shows the sample card: draw it now, not for the first visitor.
    getWrap(SAMPLE_ID)
      .then((w) => w && cachedCard(env.cardDir, cardKey(w), () => cardModel(w)))
      .catch((err) => console.warn(`[Statem] sample card not warmed: ${(err as Error).message}`));
  });
  const shutdown = async () => {
    server.close();
    await closeRenderer();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[Statem] failed to start:", err);
    process.exit(1);
  });
}
