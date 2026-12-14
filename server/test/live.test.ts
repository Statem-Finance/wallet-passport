import { afterEach, describe, expect, it, vi } from "vitest";
import { solPriceNow, todayRows } from "../src/pricing/live";
import { PROGRAMMES } from "../src/wrap/programmes";
import { renderCardHtml } from "../src/card/template";
import * as copy from "../src/wrap/copy";

const PRICE = { usd: 50, eur: 45, gbp: 40, thb: 2000, cad: 70 };
const thb = { id: "th-dtv", currency: "THB", thresholdAmount: 500000 };

describe("today's thresholds", () => {
  it("converts a local threshold through the SOL price in that currency", () => {
    const [row] = todayRows([thb], PRICE, { solUsd: 100, fiatPerUsd: { thb: 40 } });
    expect(row).toEqual({ id: "th-dtv", usd: 12500, sol: 250, solAtCutoff: 125 });
  });
  it("rounds SOL up, never below the threshold, without inflating exact values", () => {
    const at = (thresholdAmount: number) => todayRows([{ id: "x", currency: "USD", thresholdAmount }], PRICE, null)[0].sol;
    expect(at(501)).toBe(10.1);
    expect(at(505)).toBe(10.1);
    for (const r of todayRows(PROGRAMMES, PRICE, null)) {
      const p = PROGRAMMES.find((x) => x.id === r.id)!;
      expect(r.sol * PRICE[p.currency.toLowerCase() as keyof typeof PRICE]).toBeGreaterThanOrEqual(p.thresholdAmount - 0.01);
    }
  });
  it("leaves the cut-off figure empty when it is unknown, and refuses a missing live price", () => {
    expect(todayRows([thb], PRICE, null)[0].solAtCutoff).toBeNull();
    expect(() => todayRows([thb], { usd: 50 }, null)).toThrow(/THB/);
  });
});

describe("live price cache", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("shares one CoinGecko call between visitors", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ solana: { usd: 50, thb: 2000, last_updated_at: 1797151925 } })));
    vi.stubGlobal("fetch", f);
    const [a, b] = await Promise.all([solPriceNow(["THB"]), solPriceNow(["THB"])]);
    await solPriceNow(["THB"]);
    expect(a).toEqual(b);
    expect(a.byCurrency).toEqual({ thb: 2000, usd: 50 });
    expect(f).toHaveBeenCalledTimes(1);
  }, 10_000);
});

describe("sample and empty-wallet wording", () => {
  it("prints SAMPLE only on the example card", () => {
    const m = { headline: "h", progressLine: "p", progressPercent: null, yearLine: null, stamps: [], met: 4, total: 7, cutoffLabel: "30 NOV 2026", displayAddress: null };
    expect(renderCardHtml({ ...m, sample: true })).toContain(">SAMPLE<");
    expect(renderCardHtml(m)).not.toContain(">SAMPLE<");
  });
  it("never tells an empty wallet it is 0% of the way", () => {
    const c: copy.CopyInput = { met: 0, total: 7, nextName: "Germany, short stay", nextCountry: "Germany", progressPercent: 0, yearGain: null };
    expect(copy.headline(c)).toBe("My wallet's first stop is Germany.");
    expect(copy.xPost(c, "L", 0)).not.toContain("0%");
  });
});
