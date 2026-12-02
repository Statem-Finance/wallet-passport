// Turn holdings at an instant into one USD figure, using the statement
// engine's rule for what counts (services/evm/pricing.ts in the backend):
//
//   - Native SOL / ETH and native stake: always counted, CoinGecko close.
//   - Known USD stablecoins, matched by ADDRESS only: counted at $1.
//   - Any other token: counted only when CoinGecko and DefiLlama both price it,
//     DefiLlama's confidence is at least 0.5, and the two agree within 25%.
//     That two-source rule is the liquidity floor: a spam airdrop with a
//     CoinGecko listing almost never has a matching liquid DEX price.
//   - Everything else (NFTs, unpriced and illiquid tokens) is not counted.
import type { ChainId } from "../lib/addresses";
import { NATIVE, ProviderError, type Holding } from "../chains/types";
import { remember } from "./store";
import { cgCoinPriceAt, cgContractPriceAt, llamaPricesAt, type LlamaPrice } from "./sources";

export const LLAMA_MIN_CONFIDENCE = 0.5;
export const PRICE_AGREEMENT_BAND = 0.25;
/** Tokens worth less than this (on DefiLlama's mark) are not worth a CoinGecko call. */
const DUST_USD = 1;
/** At most this many non-stable tokens are priced per wallet, largest first. */
const MAX_PRICED_TOKENS = 25;

const STABLES: Record<ChainId, Set<string>> = {
  solana: new Set([
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
    "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD (listed as USDG in the backend's table)
    "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  ]),
  base: new Set([
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", // USDC
    "0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca", // USDbC
    "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2", // USDT
    "0x50c5725949a6f0c72e6c4a641f24049a917db0cb", // DAI
  ]),
};

/** Known USD stablecoin, matched by address only (a ticker can be spoofed). */
export const isStable = (chain: ChainId, asset: string) => STABLES[chain].has(asset);

const NATIVE_COIN: Record<ChainId, string> = { solana: "solana", base: "ethereum" };
const LLAMA_CHAIN: Record<ChainId, string> = { solana: "solana", base: "base" };

/** Pure: the counted USD price for a token given both sources, or null. */
export function corroboratedPrice(cg: number | null, llama: LlamaPrice | undefined): number | null {
  if (cg == null || cg <= 0 || !llama || llama.price <= 0) return null;
  if (llama.confidence < LLAMA_MIN_CONFIDENCE) return null;
  const gap = Math.abs(cg - llama.price) / Math.min(cg, llama.price);
  return gap <= PRICE_AGREEMENT_BAND ? cg : null;
}

// The instants are fixed for the edition, so a price once fetched never changes.
const cached = (key: string, load: () => Promise<number | null>) => remember<number>(key, load);

export interface Valuation {
  usd: number;
  countedAssets: number;
  skippedAssets: number;
}

/** USD value of `holdings` at `at`. Throws ProviderError if a native asset cannot be priced. */
export async function valueHoldings(holdings: Holding[], at: Date): Promise<Valuation> {
  const atUnix = Math.floor(at.getTime() / 1000);
  let usd = 0;
  let counted = 0;
  let skipped = 0;

  const tokens: Holding[] = [];
  for (const h of holdings) {
    if (h.asset === NATIVE) {
      const coin = NATIVE_COIN[h.chain];
      const p = await cached(`coin:${coin}:${atUnix}`, async () => {
        const v = await cgCoinPriceAt(coin, atUnix);
        if (v == null) throw new ProviderError("coingecko", `no ${coin} price yet`); // never cache a missing native
        return v;
      });
      if (p == null) throw new ProviderError("coingecko", `no ${coin} price at ${at.toISOString()}`);
      usd += h.amount * p;
      counted++;
    } else if (isStable(h.chain, h.asset)) {
      usd += h.amount;
      counted++;
    } else {
      tokens.push(h);
    }
  }
  if (tokens.length === 0) return { usd, countedAssets: counted, skippedAssets: skipped };

  // DefiLlama first: one batched call screens out everything illiquid or dust, so
  // CoinGecko (rate-limited, one call per token) is only asked about real assets.
  const key = (h: Holding) => `${LLAMA_CHAIN[h.chain]}:${h.asset}`;
  const llama = await llamaPricesAt([...new Set(tokens.map(key))], atUnix);
  const candidates = tokens
    .map((h) => ({ h, l: llama.get(key(h)) }))
    .filter(({ l, h }) => l && l.confidence >= LLAMA_MIN_CONFIDENCE && l.price * h.amount >= DUST_USD)
    .sort((a, b) => b.l!.price * b.h.amount - a.l!.price * a.h.amount);
  skipped += tokens.length - Math.min(candidates.length, MAX_PRICED_TOKENS);

  for (const { h, l } of candidates.slice(0, MAX_PRICED_TOKENS)) {
    const cg = await cached(`contract:${h.chain}:${h.asset}:${atUnix}`, () =>
      cgContractPriceAt(h.chain, h.asset, atUnix)
    );
    const price = corroboratedPrice(cg, l);
    if (price == null) {
      skipped++;
      continue;
    }
    usd += h.amount * price;
    counted++;
  }
  return { usd, countedAssets: counted, skippedAssets: skipped };
}
