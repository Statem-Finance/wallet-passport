// Discovery for search engines and AI agents: robots.txt, sitemap.xml,
// llms.txt and the landing page's preview image.
//
// Policy: everything public is crawlable by everyone, AI agents included.
// Personal result pages (/r/:id) can be FETCHED by any bot (X previews, "read
// this link" requests from ChatGPT/Claude/Grok) but carry `noindex`, so they
// never become search results. That is done with a meta tag, not robots.txt:
// a robots.txt Disallow would stop agents from reading a link someone shares.
import { Router } from "express";
import { env } from "../env";
import { cachedCard } from "../card/render";
import { cardDate, CUTOFF, longDate } from "../lib/dates";
import { DISCLAIMER } from "../wrap/copy";
import { activeProgrammes } from "../wrap/service";
import { ladderOrder } from "../wrap/programmes";

/**
 * Crawlers named explicitly so the intent is unambiguous. Every one of them is
 * also covered by the `*` group; a bot missing from this list is still allowed.
 * xAI (Grok) and DeepSeek do not publish one stable crawler token, so the names
 * seen in the wild are listed and the wildcard covers the rest.
 */
export const AI_CRAWLERS = [
  // OpenAI (training, ChatGPT search, ChatGPT browsing on a user's request)
  "GPTBot", "OAI-SearchBot", "ChatGPT-User",
  // Anthropic (training, Claude search, Claude fetching on a user's request)
  "ClaudeBot", "Claude-SearchBot", "Claude-User", "Claude-Web", "anthropic-ai",
  // xAI / Grok
  "GrokBot", "xAI-Bot", "Grok",
  // DeepSeek
  "DeepSeekBot", "DeepSeek",
  // Perplexity
  "PerplexityBot", "Perplexity-User",
  // Google: Googlebot feeds Search and AI Overviews; Google-Extended is the
  // Gemini token; the rest are Gemini/NotebookLM/Vertex fetchers.
  "Googlebot", "Google-Extended", "GoogleOther", "Gemini-Deep-Research", "Google-NotebookLM", "Google-CloudVertexBot",
  // Apple, Microsoft, Meta
  "Applebot", "Applebot-Extended", "Bingbot", "meta-externalagent", "Meta-ExternalFetcher",
  // Others
  "Amazonbot", "MistralAI-User", "Diffbot", "PetalBot", "DuckAssistBot", "cohere-ai", "YouBot", "CCBot", "Bytespider",
];

export function robotsTxt(publicUrl: string): string {
  return [
    "# Statem Wallet Wrap. Everything here may be crawled, including by AI agents.",
    "# Personal result pages (/r/...) are fetchable but marked noindex in their HTML.",
    "",
    "User-agent: *",
    "Allow: /",
    "",
    ...AI_CRAWLERS.flatMap((ua) => [`User-agent: ${ua}`]),
    "Allow: /",
    "",
    `Sitemap: ${publicUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

export function sitemapXml(publicUrl: string, lastmod: string): string {
  const urls = [
    { loc: `${publicUrl}/`, priority: "1.0" },
    { loc: `${publicUrl}/llms.txt`, priority: "0.3" },
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>${u.priority}</priority></url>`).join("\n")}
</urlset>
`;
}

export interface ProgrammeLine {
  name: string;
  publishedRule: string;
  basisNote: string;
  sourceName: string;
  sourceUrl: string;
  verifiedDate: string;
}

export function llmsTxt(publicUrl: string, programmes: ProgrammeLine[]): string {
  return `# Statem Wallet Wrap

> A free tool from Statem (https://statem.finance). A person connects their own Solana or Base wallet, signs a free message to prove they own it, and gets a wrap: a card of the destinations their wallet could take them to. A destination is counted when the wallet met its published visa proof-of-funds threshold on ${longDate(CUTOFF)} (23:59 UTC). There are seven. The wrap never shows a balance.

## What it does

- Connect a Solana or Base wallet (up to five, valued together) and sign a gasless message. No transaction, no fee, no account.
- The wallet's counted value at the cut-off is compared with each threshold. A destination is counted when the value is at or above its threshold.
- Counted: SOL, ETH on Base, known stablecoins, staked SOL and liquid staking tokens, and other tokens only when two independent price sources (CoinGecko and DefiLlama) agree on a liquid price. Not counted: NFTs, illiquid or unpriced tokens, DeFi positions.
- Thresholds are stored in local currency and converted at the cut-off date's exchange rate.
- The result is a shareable card image and a link. No balances or raw addresses are stored.

## The seven destinations

${programmes.map((p) => `- ${p.name}: ${p.publishedRule}. Basis on the wrap: ${p.basisNote}. Source: [${p.sourceName}](${p.sourceUrl}), checked ${p.verifiedDate}.`).join("\n")}

The four Schengen rows assume a 14-day trip. The UK and Canada rows cover living costs only, not tuition.

## What it is not

${DISCLAIMER} Real applications usually require funds held over a period (for example about three months for the Thailand DTV); this check looks at a single date.

For a document an embassy, landlord or bank can verify, Statem issues KYC-bound, cryptographically sealed financial statements for on-chain wallets: https://statem.finance

## Links

- Create a wrap: ${publicUrl}/
- Example result (invented, no real wallet): ${publicUrl}/r/sample
- What each threshold comes to in USD and SOL right now (JSON): ${publicUrl}/today
- Price data by Coingecko: https://www.coingecko.com
- Statem: https://statem.finance
`;
}

// Stable lastmod: the day this build started, not "today" on every request
// (search engines learn to ignore a lastmod that always changes).
const STARTED = new Date().toISOString().slice(0, 10);

export const SAMPLE_CARD_ID = "og-sample";
/** The public host, printed on the sample card; part of its cache key so a domain change redraws it. */
const HOST = env.publicUrl.replace(/^https?:\/\//, "");

export function seoRouter(): Router {
  const r = Router();

  r.get("/robots.txt", (_req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt(env.publicUrl));
  });

  r.get("/sitemap.xml", (_req, res) => {
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(sitemapXml(env.publicUrl, STARTED));
  });

  r.get("/favicon.ico", (_req, res) => void res.redirect(301, "/assets/statem-mark.png"));

  r.get("/llms.txt", async (_req, res) => {
    const list = await activeProgrammes();
    const sorted = ladderOrder(list);
    res
      .type("text/plain; charset=utf-8")
      .set("Cache-Control", "public, max-age=3600")
      .send(
        llmsTxt(
          env.publicUrl,
          sorted.map((p) => ({ ...p, verifiedDate: p.verifiedDate.toISOString().slice(0, 10) }))
        )
      );
  });

  // Preview image for the landing page: a sample card, rendered once.
  r.get("/og.png", async (_req, res) => {
    const list = await activeProgrammes();
    const png = await cachedCard(env.cardDir, `${SAMPLE_CARD_ID}-${HOST.replace(/[^a-z0-9.-]/gi, "_")}`, () => ({
      headline: "Where could your wallet take you?",
      progressLine: "Seven destinations, by visa funds threshold.",
      progressPercent: null,
      yearLine: `Create your wrap at ${HOST}`,
      stamps: ladderOrder(list).slice(0, 7).map((p, i) => ({ country: p.country, label: p.stampLabel, earned: i < 4 })),
      met: 4,
      total: list.length,
      cutoffLabel: cardDate(CUTOFF),
      displayAddress: null,
      sample: true,
    }));
    res.type("image/png").set("Cache-Control", "public, max-age=86400").send(png);
  });

  return r;
}
