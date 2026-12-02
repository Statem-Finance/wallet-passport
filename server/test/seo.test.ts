import { describe, expect, it } from "vitest";
import { AI_CRAWLERS, llmsTxt, robotsTxt, sitemapXml } from "../src/routes/seo";
import { landingBody, ladderOrder, resultBody } from "../src/routes/pages";
import { PROGRAMMES } from "../src/wrap/programmes";
import type { PublicResult } from "../src/wrap/service";

const U = "https://wrap.statem.finance";
const programmes = PROGRAMMES.map((p) => ({ ...p, thresholdAmount: p.thresholdAmount as never, verifiedDate: new Date(p.verifiedDate), sourceKind: "secondary", active: true }));

describe("robots.txt", () => {
  const txt = robotsTxt(U);
  it("allows every crawler and names the major AI agents", () => {
    expect(txt).toMatch(/User-agent: \*\nAllow: \//);
    for (const ua of ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "DeepSeekBot", "GrokBot"]) {
      expect(AI_CRAWLERS).toContain(ua);
      expect(txt).toContain(`User-agent: ${ua}`);
    }
    expect(txt).not.toMatch(/Disallow:\s*\//);
    expect(txt).toContain(`Sitemap: ${U}/sitemap.xml`);
  });
});

describe("sitemap.xml", () => {
  it("lists the landing page, never personal results", () => {
    const xml = sitemapXml(U, "2026-12-02");
    expect(xml).toContain(`<loc>${U}/</loc>`);
    expect(xml).not.toContain("/r/");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
});

describe("llms.txt", () => {
  it("summarises the tool, lists every threshold with its source, and carries the disclaimer", () => {
    const txt = llmsTxt(U, ladderOrder(programmes).map((p) => ({ ...p, verifiedDate: "2026-12-02" })));
    expect(txt.startsWith("# Statem Wallet Passport")).toBe(true);
    for (const p of PROGRAMMES) expect(txt).toContain(p.name);
    expect(txt).toContain("not a determination of visa eligibility");
    expect(txt).not.toMatch(/qualifies|approved/i);
  });
});

describe("crawler-readable pages", () => {
  it("landing content has the headline, all thresholds cheapest first, and the FAQ", () => {
    const html = landingBody(programmes as never);
    expect(html).toContain("<h1");
    expect(html).toContain("Where could your wallet take you?");
    const de = html.indexOf("Germany, short stay");
    const ca = html.indexOf("Canada study permit");
    expect(de).toBeGreaterThan(0);
    expect(ca).toBeGreaterThan(de);
    expect(html).toContain("Why do I have to sign a message?");
  });

  it("result content escapes text and links back to the landing page", () => {
    const w = {
      id: "abc123XYZ",
      cutoff: "2026-11-30T23:59:59.000Z",
      met: 1,
      total: 7,
      stamps: [{ id: "x", name: "<script>alert(1)</script>", met: true, publishedRule: "r" }],
      next: null,
      year: { status: "done", gained: null, line: null },
      displayAddress: null,
      chains: ["solana"],
      copy: { headline: "My wallet met 1 of 7 proof-of-funds thresholds.", progressLine: "Next: x." },
      createdAt: "",
    } as unknown as PublicResult;
    const html = resultBody(w);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain(`href="${U}/"`);
    expect(html).toContain(`${U}/wrap/abc123XYZ/card.png?v=done`);
  });
});
