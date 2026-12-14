// Today's SOL price in every currency the ladder uses, from CoinGecko's
// /simple/price. One call covers the whole page, so it is cached for a minute
// and shared by every visitor. Nothing about a wallet goes in or comes out.
import { CUTOFF, unix } from "../lib/dates";
import { cgCoinPriceAt, cgSimplePrice } from "./sources";
import { remember } from "./store";

const FRESH_MS = 60_000;
/** During an outage, keep showing the last price this long; its time is on the page. */
const STALE_MS = 30 * 60_000;

export interface SolPrice {
  /** Price of 1 SOL by lowercase currency code. Always includes usd. */
  byCurrency: Record<string, number>;
  /** When CoinGecko last updated it. */
  asOf: Date;
}

export interface TodayRow {
  id: string;
  usd: number;
  /** SOL needed now, rounded up to 0.1 so it never understates the threshold. */
  sol: number;
  /** SOL needed on the wrap's cut-off date; null while that price is unavailable. */
  solAtCutoff: number | null;
}

const ceil1 = (n: number) => Math.ceil(Number((n * 10).toFixed(6))) / 10;

/** Pure: what each threshold comes to at these SOL prices. */
export function todayRows(
  rungs: Array<{ id: string; currency: string; thresholdAmount: number }>,
  price: Record<string, number>,
  cutoff: { solUsd: number; fiatPerUsd: Record<string, number> } | null
): TodayRow[] {
  return rungs.map((r) => {
    const ccy = r.currency.toLowerCase();
    if (!(price[ccy] > 0) || !(price.usd > 0)) throw new Error(`No ${r.currency} price for SOL`);
    const sol = r.thresholdAmount / price[ccy];
    const rate = ccy === "usd" ? 1 : cutoff?.fiatPerUsd[ccy];
    return {
      id: r.id,
      usd: sol * price.usd,
      sol: ceil1(sol),
      solAtCutoff: cutoff && rate ? ceil1(r.thresholdAmount / rate / cutoff.solUsd) : null,
    };
  });
}

let last: { at: number; key: string; value: SolPrice } | null = null;
let inflight: Promise<SolPrice> | null = null;

export async function solPriceNow(currencies: string[]): Promise<SolPrice> {
  const ccys = [...new Set(["usd", ...currencies.map((c) => c.toLowerCase())])].sort();
  const key = ccys.join(",");
  const age = last?.key === key ? Date.now() - last.at : Infinity;
  if (last && age < FRESH_MS) return last.value;
  inflight ??= cgSimplePrice("solana", ccys)
    .then((value) => {
      last = { at: Date.now(), key, value };
      return value;
    })
    .finally(() => (inflight = null));
  // A recent price answers at once while the new one loads.
  if (last && age < STALE_MS) {
    inflight.catch((err) => console.warn(`[Statem] live price refresh failed: ${(err as Error).message}`));
    return last.value;
  }
  return inflight;
}

/** SOL/USD at the cut-off. Same cache key as the valuation, so it is fetched once ever. */
export function solUsdAtCutoff(): Promise<number | null> {
  return remember<number>(`coin:solana:${unix(CUTOFF)}`, async () => {
    const v = await cgCoinPriceAt("solana", unix(CUTOFF));
    if (v == null) throw new Error("no solana price at the cut-off"); // never cache a missing native
    return v;
  });
}
