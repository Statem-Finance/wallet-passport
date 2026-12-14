// HTML → PNG with one shared headless Chromium. Rendered cards are cached as
// files keyed by result id + year-line state, since a result never changes
// once its year line has settled.
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import { renderCardHtml, type CardModel } from "./template";

let browser: Promise<Browser> | null = null;
function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = chromium.launch({ args: ["--no-sandbox", "--font-render-hinting=none"] });
    browser.catch(() => (browser = null));
  }
  return browser;
}

// At most two pages rendering at once; the rest queue.
let active = 0;
const waiting: Array<() => void> = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export async function renderCardPng(model: CardModel): Promise<Buffer> {
  const html = renderCardHtml(model);
  return slot(async () => {
    const b = await getBrowser();
    const page = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    try {
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1600, height: 900 } });
    } finally {
      await page.close();
    }
  });
}

/** Bump when the card's wording or design changes, so cached files are redrawn. */
const CARD_VERSION = 3;

const inflight = new Map<string, Promise<Buffer>>();

/** Cached card for `key`; renders and writes it on first request. */
export async function cachedCard(dir: string, key: string, model: () => CardModel): Promise<Buffer> {
  const file = path.join(dir, `${key}-v${CARD_VERSION}.png`);
  try {
    return await fs.readFile(file);
  } catch {
    /* not cached yet */
  }
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const png = await renderCardPng(model());
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(file, png);
      return png;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

export async function closeRenderer(): Promise<void> {
  if (browser) await (await browser).close().catch(() => undefined);
  browser = null;
}
