// GET /r/:id — the public share page. Serves the frontend's index.html with the
// result's link-preview tags filled in (X reads them without running JS), then
// the app renders the result client-side.
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { env } from "../env";
import { DISCLAIMER } from "../wrap/copy";
import { getWrap } from "../wrap/service";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function shareRouter(): Router {
  const r = Router();
  let template: string | null = null;
  const indexHtml = () => {
    if (template == null) {
      const file = path.join(env.webDist, "index.html");
      template = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "<!DOCTYPE html><html><head><!--meta--></head><body></body></html>";
    }
    return template;
  };

  r.get("/r/:id", async (req, res) => {
    const w = /^[0-9A-Za-z]{6,20}$/.test(req.params.id) ? await getWrap(req.params.id) : null;
    if (!w) return void res.status(404).type("html").send(indexHtml());
    const title = w.copy.headline;
    const desc = "2026 Wallet Passport by Statem. Unverified check of public wallet data against seven published visa proof-of-funds thresholds.";
    const image = `${env.publicUrl}/wrap/${w.id}/card.png?v=${w.year.status}`;
    const url = `${env.publicUrl}/r/${w.id}`;
    const meta = [
      `<title>${esc(title)} — Statem</title>`,
      `<meta name="description" content="${esc(desc)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:url" content="${esc(url)}">`,
      `<meta property="og:title" content="${esc(title)}">`,
      `<meta property="og:description" content="${esc(desc)}">`,
      `<meta property="og:image" content="${esc(image)}">`,
      `<meta property="og:image:width" content="1600">`,
      `<meta property="og:image:height" content="900">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${esc(title)}">`,
      `<meta name="twitter:description" content="${esc(desc)}">`,
      `<meta name="twitter:image" content="${esc(image)}">`,
    ].join("\n");
    const html = indexHtml()
      .replace(/<title>[\s\S]*?<\/title>/, "")
      .replace("<!--meta-->", meta)
      .replace("<!--noscript-->", `<noscript><p>${esc(title)}</p><p>${esc(DISCLAIMER)}</p></noscript>`);
    res.set("Cache-Control", "public, max-age=60").type("html").send(html);
  });
  return r;
}
