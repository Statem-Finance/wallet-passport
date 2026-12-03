// HTML pages: the landing page (/) and personal share pages (/r/:id).
//
// The frontend is a client-rendered React app, and most AI crawlers (GPTBot,
// ClaudeBot, PerplexityBot, …) and X's link previewer do not run JavaScript. So
// each page is sent with its meta tags, structured data and a readable version
// of its content already inside #root. React replaces that content when it
// mounts; crawlers read it as-is.
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import type { Programme } from "@prisma/client";
import { env } from "../env";
import { cardDate, CUTOFF } from "../lib/dates";
import { DISCLAIMER } from "../wrap/copy";
import { PROGRAMMES } from "../wrap/programmes";
import { activeProgrammes, getWrap, type PublicResult } from "../wrap/service";

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SITE_NAME = "Statem Wallet Wrap";
const LANDING_TITLE = "Where could your wallet take you? 2026 Wallet Wrap by Statem";
const LANDING_DESC =
  "Create a wrap from your Solana or Base wallet and see where it could take you, based on seven published visa proof-of-funds thresholds: Schengen short stays, UK Student, Thailand DTV and Canada study permit. Free, one signature, no balances shown.";

/** Cheapest-first, the order the card uses. */
export function ladderOrder<T extends { id: string }>(list: T[]): T[] {
  const idx = (id: string) => {
    const i = PROGRAMMES.findIndex((p) => p.id === id);
    return i < 0 ? 999 : i;
  };
  return [...list].sort((a, b) => idx(a.id) - idx(b.id));
}

const FAQ: Array<[string, string]> = [
  [
    "What is a Wallet Wrap?",
    "A shareable card of the places your wallet could take you. It compares the value your wallet held on 30 November 2026 at 23:59 UTC with seven published, savings-based visa proof-of-funds thresholds, and shows the destinations whose threshold was met.",
  ],
  [
    "Does it show my balance?",
    "No. Your wrap shows destinations and a count only: never a balance, an amount or a token name. The value is computed in memory and not stored. Note that a destination does reveal a floor: Thailand DTV on your wrap means the wallet held at least THB 500,000.",
  ],
  [
    "Why do I have to sign a message?",
    "Signing proves the wallet is yours, so nobody can create a wrap of someone else's wallet. The signature is free: it does not send a transaction or move any funds.",
  ],
  [
    "Which wallets and chains work?",
    "Solana wallets (Phantom, Solflare, Backpack and others, including Mobile Wallet Adapter on Android) and Base wallets through WalletConnect, including smart wallets such as Coinbase Smart Wallet. Up to five wallets can be valued together.",
  ],
  [
    "Is this proof that I qualify for a visa?",
    "No. It is an unverified check against one published number per programme, on a single date. Each authority decides what evidence it accepts, and most ask for funds held over a period. For a document an authority can verify, Statem issues sealed, KYC-bound financial statements.",
  ],
];

function jsonLd(objects: object[]): string {
  // JSON inside <script>: escape "<" so a value can never close the tag.
  return objects
    .map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`)
    .join("\n");
}

interface Meta {
  title: string;
  description: string;
  url: string;
  image: string;
  imageAlt: string;
  robots: string;
  ld?: object[];
}

function metaTags(m: Meta): string {
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    `<meta name="robots" content="${m.robots}">`,
    `<link rel="canonical" href="${esc(m.url)}">`,
    `<meta name="theme-color" content="#0D1117">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:locale" content="en_GB">`,
    `<meta property="og:url" content="${esc(m.url)}">`,
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:image" content="${esc(m.image)}">`,
    `<meta property="og:image:width" content="1600">`,
    `<meta property="og:image:height" content="900">`,
    `<meta property="og:image:alt" content="${esc(m.imageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${esc(m.image)}">`,
    `<meta name="twitter:image:alt" content="${esc(m.imageAlt)}">`,
    `<link rel="alternate" type="text/plain" title="Summary for AI agents" href="${env.publicUrl}/llms.txt">`,
    m.ld ? jsonLd(m.ld) : "",
  ].join("\n");
}

function programmeRows(list: Programme[]): string {
  return ladderOrder(list)
    .map(
      (p) =>
        `<tr><td>${esc(p.name)}</td><td>${esc(p.publishedRule)}</td><td>${esc(p.basisNote)}</td><td><a href="${esc(p.sourceUrl)}">${esc(p.sourceName)}</a>, checked ${p.verifiedDate.toISOString().slice(0, 10)}</td></tr>`
    )
    .join("");
}

/** Readable landing content for crawlers; replaced by the React app on load. */
export function landingBody(list: Programme[]): string {
  return `<main class="frame" data-prerender>
<section class="row pad-lg stack gap-24">
<p class="eyebrow">2026 Wallet Wrap</p>
<h1 class="h1">Where could your wallet take you?</h1>
<p class="lede">Create a wrap from your Solana or Base wallet and see where it could take you. We compare what it held on 30 November 2026 with the funds seven visas ask for. Your wrap shows destinations, never a balance. One free signature proves the wallet is yours: no transaction, no fee, no account.</p>
</section>
<section class="row pad-lg stack gap-16">
<h2 class="h2">How it works</h2>
<ol class="body">
<li>Connect a Solana or Base wallet (up to five, valued together) and sign a free message.</li>
<li>Statem reads the wallet's public on-chain balances as of 30 November 2026, 23:59 UTC, and prices them at that day's close.</li>
<li>Each of seven thresholds is converted from its local currency at the same date's rate. A destination makes your wrap when the counted value is at or above its threshold.</li>
<li>You get your wrap as an image and a link to share on X.</li>
</ol>
<p class="body">Counted: SOL, ETH on Base, stablecoins, staked SOL and liquid staking tokens, and other tokens with a corroborated, liquid price. Not counted: NFTs, illiquid tokens and DeFi positions.</p>
</section>
<section class="row pad-lg stack gap-16">
<h2 class="h2">Seven places your wallet could take you</h2>
<table class="tbl"><thead><tr><th>Destination</th><th>Published threshold</th><th>Basis on your wrap</th><th>Source</th></tr></thead><tbody>${programmeRows(list)}</tbody></table>
<p class="small">The four Schengen rows assume a 14-day trip. The UK and Canada rows cover living costs only.</p>
</section>
<section class="row pad-lg stack gap-16">
<h2 class="h2">Questions</h2>
${FAQ.map(([q, a]) => `<h3 class="h3">${esc(q)}</h3><p class="body">${esc(a)}</p>`).join("\n")}
</section>
<section class="row pad-lg"><p class="fine">${esc(DISCLAIMER)}</p><p class="body"><a href="https://statem.finance">Get a verified Statem financial statement</a></p></section>
</main>`;
}

function landingLd(list: Programme[]): object[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: SITE_NAME,
      url: `${env.publicUrl}/`,
      description: LANDING_DESC,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "Statem", url: "https://statem.finance" },
      about: ladderOrder(list).map((p) => ({ "@type": "Thing", name: `${p.name} proof of funds (${p.publishedRule})` })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
}

/** Readable result for bots that fetch a shared link. */
export const cardUrlFor = (w: PublicResult) => `${env.publicUrl}/wrap/${w.id}/card.png?v=${w.year.status}`;

export function resultBody(w: PublicResult): string {
  return `<main class="frame" data-prerender>
<section class="row pad-lg stack gap-16">
<p class="eyebrow">2026 Wallet Wrap · as of ${cardDate(new Date(w.cutoff))}</p>
<h1 class="h1 md">${esc(w.copy.headline)}</h1>
<img src="${esc(cardUrlFor(w))}" alt="${esc(`${w.copy.headline} ${w.copy.progressLine}`)}" width="1600" height="900" style="max-width:100%;height:auto">
<p class="body">${esc(w.copy.progressLine)}${w.year.line ? ` ${esc(w.year.line)}` : ""}</p>
<ul class="body">${w.stamps.map((s) => `<li>${esc(s.name)}: ${s.met ? "met" : "not met"} (${esc(s.publishedRule)})</li>`).join("")}</ul>
<p class="fine">${esc(DISCLAIMER)}</p>
<p class="body"><a href="${env.publicUrl}/">Create your own wrap</a> · <a href="https://statem.finance">Get a verified Statem statement</a></p>
</section>
</main>`;
}

export function pagesRouter(): Router {
  const r = Router();
  let template: string | null = null;
  const indexHtml = () => {
    if (template == null) {
      const file = path.join(env.webDist, "index.html");
      template = fs.existsSync(file)
        ? fs.readFileSync(file, "utf8")
        : '<!DOCTYPE html><html lang="en"><head><!--meta--></head><body><div id="root"></div></body></html>';
    }
    return template;
  };
  const render = (meta: string, body: string) =>
    indexHtml()
      .replace(/<title>[\s\S]*?<\/title>/, "")
      .replace("<!--meta-->", meta)
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`);

  r.get("/", async (_req, res) => {
    const list = await activeProgrammes();
    const html = render(
      metaTags({
        title: LANDING_TITLE,
        description: LANDING_DESC,
        url: `${env.publicUrl}/`,
        image: `${env.publicUrl}/og.png`,
        imageAlt: "A sample Statem Wallet Wrap showing destinations by visa proof-of-funds threshold",
        robots: "index, follow, max-image-preview:large",
        ld: landingLd(list),
      }),
      landingBody(list)
    );
    res.set("Cache-Control", "public, max-age=300").type("html").send(html);
  });

  r.get("/r/:id", async (req, res) => {
    const w = /^[0-9A-Za-z]{6,20}$/.test(req.params.id) ? await getWrap(req.params.id) : null;
    if (!w) {
      const meta = metaTags({
        title: "Wrap not found | Statem Wallet Wrap",
        description: LANDING_DESC,
        url: `${env.publicUrl}/`,
        image: `${env.publicUrl}/og.png`,
        imageAlt: "Statem Wallet Wrap",
        robots: "noindex, follow",
      });
      return void res.status(404).type("html").send(render(meta, ""));
    }
    const shareUrl = `${env.publicUrl}/r/${w.id}`;
    const html = render(
      metaTags({
        title: `${w.copy.headline} | ${SITE_NAME}`,
        description: `${w.copy.progressLine} An unverified check of public wallet data against seven published visa proof-of-funds thresholds. Create yours at ${env.publicUrl.replace(/^https?:\/\//, "")}.`,
        url: shareUrl,
        image: cardUrlFor(w),
        imageAlt: `${w.copy.headline} ${w.copy.progressLine}`,
        // Fetchable by every bot (previews, "read this link"), never a search result.
        robots: "noindex, follow, max-image-preview:large",
      }),
      resultBody(w)
    );
    res.set("Cache-Control", "public, max-age=60").type("html").send(html);
  });

  return r;
}
