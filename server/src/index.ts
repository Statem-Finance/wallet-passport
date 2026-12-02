import fs from "node:fs";
import path from "node:path";
import express from "express";
import { env } from "./env";
import { wrapRouter } from "./routes/wrap";
import { shareRouter } from "./routes/share";
import { prisma } from "./wrap/service";
import { closeRenderer } from "./card/render";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1); // Railway's proxy; req.ip feeds the rate limiter
  app.disable("x-powered-by");
  app.use(express.json({ limit: "8kb" }));

  app.get("/health", (_req, res) => void res.json({ ok: true }));
  app.use(wrapRouter());
  app.use(shareRouter());

  // The built frontend, served from the same origin (wrap.statem.finance).
  if (env.webDist && fs.existsSync(path.join(env.webDist, "index.html"))) {
    app.use(express.static(env.webDist, { index: false, maxAge: "1h" }));
    const index = fs.readFileSync(path.join(env.webDist, "index.html"), "utf8");
    app.get("/", (_req, res) => void res.type("html").send(index));
  }
  return app;
}

if (require.main === module) {
  const server = createApp().listen(env.port, () => console.log(`[Statem] wallet passport listening on :${env.port}`));
  const shutdown = async () => {
    server.close();
    await closeRenderer();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
