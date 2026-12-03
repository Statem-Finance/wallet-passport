import { describe, expect, it } from "vitest";
import { evaluate, priceLadder } from "../src/wrap/ladder";
import * as copy from "../src/wrap/copy";
import { corroboratedPrice } from "../src/pricing/value";
import { parseAddress, truncateAddress } from "../src/lib/addresses";
import { hashAddressSet } from "../src/lib/hash";
import { enhancedDelta, rewind, txDelta, type ParsedTx } from "../src/chains/solana";
import { PROGRAMMES } from "../src/wrap/programmes";
import { renderCardHtml } from "../src/card/template";

// Rough late-2026 rates: units of currency per USD.
const FX = { eur: 0.92, gbp: 0.79, thb: 32.5, cad: 1.4 };
const ladder = priceLadder(PROGRAMMES.map((p) => ({ id: p.id, currency: p.currency, thresholdAmount: p.thresholdAmount })), FX);

describe("ladder", () => {
  it("sorts cheapest first and converts to USD", () => {
    expect(ladder[0].id).toBe("de-schengen");
    expect(ladder[0].thresholdUsd).toBeCloseTo(630 / 0.92);
    expect(ladder.at(-1)!.id).toBe("ca-study");
  });

  it("meets a threshold at exactly the threshold", () => {
    const o = evaluate(ladder[0].thresholdUsd, ladder);
    expect(o.met).toEqual(["de-schengen"]);
    expect(o.nextId).toBe("nl-schengen");
  });

  it("rounds progress down and caps at 99", () => {
    const o = evaluate(ladder[0].thresholdUsd * 0.409, ladder);
    expect(o.met).toEqual([]);
    expect(o.progressPercent).toBe(40);
    expect(evaluate(ladder[0].thresholdUsd - 0.0001, ladder).progressPercent).toBe(99);
  });

  it("reports no next rung when everything is met", () => {
    const o = evaluate(1e9, ladder);
    expect(o.met).toHaveLength(7);
    expect(o.nextId).toBeNull();
    expect(o.progressPercent).toBeNull();
  });

  it("refuses to price a ladder without a rate", () => {
    expect(() => priceLadder([{ id: "x", currency: "JPY", thresholdAmount: 1 }], FX)).toThrow(/JPY/);
  });
});

describe("copy", () => {
  const base: copy.CopyInput = { met: 5, total: 7, nextName: "Thailand DTV", nextCountry: "Thailand", progressPercent: 62, yearGain: 2 };
  it("says where the wallet could go", () => {
    expect(copy.headline(base)).toBe("My wallet could take me to 5 of 7 destinations.");
    expect(copy.progressLine(base)).toBe("Next stop: Thailand DTV, 62% of the way.");
    expect(copy.yearLine(base)).toBe("2 new destinations in 2026.");
    expect(copy.xPost(base, "L", 1)).toBe("I wrapped my wallet: 5 of 7 visa funds thresholds met. Next stop: Thailand. L");
  });
  it("has a self-aware zero state", () => {
    const zero = { ...base, met: 0, nextName: "Germany, short stay", nextCountry: "Germany", progressPercent: 40, yearGain: 0 };
    expect(copy.headline(zero)).toBe("My wallet is 40% of the way to its first destination.");
    expect(copy.xPost(zero, "L", 0)).toBe("My wallet is 40% of the way to its first destination. 2027 has work to do. L");
    expect(copy.yearLine(zero)).toBeNull();
  });
  it("never uses the forbidden words in anything a card or post can say", () => {
    const states = [base, { ...base, met: 7, nextName: null, nextCountry: null, progressPercent: null }, { ...base, met: 0 }, { ...base, yearGain: 1 }];
    for (const s of states) {
      const text = [copy.headline(s), copy.progressLine(s), copy.yearLine(s), ...[0, 1, 2].map((i) => copy.xPost(s, "L", i))].join(" ");
      expect(text).not.toMatch(/eligible|qualif|approved/i);
    }
  });
});

describe("liquidity floor (two-source corroboration)", () => {
  it("counts a token only when both sources agree within 25%", () => {
    expect(corroboratedPrice(1.0, { price: 1.2, confidence: 0.9 })).toBe(1.0);
    expect(corroboratedPrice(1.0, { price: 1.3, confidence: 0.9 })).toBeNull();
    expect(corroboratedPrice(1.0, { price: 1.0, confidence: 0.3 })).toBeNull();
    expect(corroboratedPrice(null, { price: 1.0, confidence: 0.9 })).toBeNull();
    expect(corroboratedPrice(1.0, undefined)).toBeNull();
  });
});

describe("addresses", () => {
  it("detects chains and rejects junk", () => {
    expect(parseAddress("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")?.chain).toBe("solana");
    expect(parseAddress(" 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 ")).toEqual({ chain: "base", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" });
    expect(parseAddress("hello")).toBeNull();
    expect(parseAddress("0x123")).toBeNull();
  });
  it("truncates to first and last four", () => {
    expect(truncateAddress("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")).toBe("7xKX…gAsU");
  });
  it("hashes order-insensitively, salted, and separates the show-address flag", () => {
    const a = hashAddressSet("s", ["b", "a"], false);
    expect(a).toBe(hashAddressSet("s", ["a", "b"], false));
    expect(a).not.toBe(hashAddressSet("t", ["a", "b"], false));
    expect(a).not.toBe(hashAddressSet("s", ["a", "b"], true));
  });
});

describe("solana rewind", () => {
  const W = "Wallet1111111111111111111111111111111111111";
  const tx = (pre: number, post: number, tokens: Array<[string, string, string, string]>): ParsedTx => ({
    meta: {
      preBalances: [pre],
      postBalances: [post],
      preTokenBalances: tokens.map(([mint, owner, preAmt]) => ({ accountIndex: 1, mint, owner, uiTokenAmount: { amount: preAmt, decimals: 6 } })),
      postTokenBalances: tokens.map(([mint, owner, , postAmt]) => ({ accountIndex: 1, mint, owner, uiTokenAmount: { amount: postAmt, decimals: 6 } })),
    },
    transaction: { message: { accountKeys: [{ pubkey: W }] } },
  });

  it("subtracts every change since T from today's balance", () => {
    const received = txDelta(tx(1_000_000_000, 3_000_000_000, [["USDC", W, "0", "5000000"]]), W); // +2 SOL, +5 USDC
    const ignored = txDelta(tx(0, 0, [["USDC", "someoneElse", "0", "9000000"]]), W);
    const past = rewind(5_000_000_000n, new Map([["USDC", { raw: 7_000_000n, decimals: 6 }]]), [received, ignored]);
    expect(Number(past.lamports) / 1e9).toBe(3);
    expect(past.tokens.get("USDC")).toBe(2);
  });

  it("brings back a token spent since T and never goes negative", () => {
    const spent = txDelta(tx(0, 0, [["BONK", W, "4000000", "0"]]), W);
    const past = rewind(0n, new Map(), [spent]);
    expect(past.tokens.get("BONK")).toBe(4);
    const inflow = txDelta(tx(0, 9, []), W);
    expect(rewind(0n, new Map(), [inflow]).lamports).toBe(0n);
  });
});

describe("card", () => {
  it("never prints an amount or currency, and carries the footer", () => {
    const html = renderCardHtml({
      headline: "My wallet could take me to 5 of 7 destinations.",
      progressLine: "Next stop: Thailand DTV, 62% of the way.",
      progressPercent: 62,
      yearLine: null,
      stamps: PROGRAMMES.map((p, i) => ({ country: p.country, label: p.stampLabel, earned: i < 5 })),
      met: 5,
      total: 7,
      cutoffLabel: "30 NOV 2026",
      displayAddress: null,
    });
    const text = html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/src="data:[^"]+"/g, "");
    expect(text).toContain("UNVERIFIED CHECK. AS OF 30 NOV 2026.");
    expect(text).toContain("STATEM.FINANCE");
    expect(text).not.toMatch(/\$|USD|EUR|GBP|THB|CAD|SOL\b|ETH\b/);
  });
});

describe("solana enhanced delta", () => {
  it("matches the raw-transaction delta for the wallet only", () => {
    const W = "Wallet1111111111111111111111111111111111111";
    const d = enhancedDelta(
      {
        signature: "s",
        accountData: [
          { account: W, nativeBalanceChange: -5000, tokenBalanceChanges: [] },
          { account: "ata", nativeBalanceChange: 0, tokenBalanceChanges: [
            { userAccount: W, mint: "USDC", rawTokenAmount: { tokenAmount: "2500000", decimals: 6 } },
            { userAccount: "other", mint: "USDC", rawTokenAmount: { tokenAmount: "-2500000", decimals: 6 } },
          ] },
        ],
      },
      W
    );
    expect(d.lamports).toBe(-5000n);
    expect(d.tokens.get("USDC")).toEqual({ raw: 2500000n, decimals: 6 });
  });
});
