// HTTP clients for the two price sources the statement engine already uses:
// CoinGecko (the mark) and DefiLlama (the liquidity corroborator). Both are
// queried at a past instant. Failures return empty results; the valuation step
// decides what an unpriced asset means.
import { env } from "../env";
import { sleep } from "../lib/pool";
import { ProviderError } from "../chains/types";

// CoinGecko Demo allows ≈30 req/min; space calls so a burst of wraps degrades
// to slower rather than to 429s.
const CG_SPACING_MS = env.coingecko.header === "x-cg-pro-api-key" ? 120 : 2100;
let cgChain: Promise<unknown> = Promise.resolve();

async function cgGet<T>(path: string): Promise<T | null> {
  const run = cgChain.then(async () => {
    await sleep(CG_SPACING_MS);
    const headers: Record<string, string> = env.coingecko.key ? { [env.coingecko.header]: env.coingecko.key } : {};
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${env.coingecko.host}${path}`, { headers });
      if (res.status === 429 || res.status >= 500) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      // 404 = CoinGecko does not list it: a real, permanent "no price".
      if (res.status === 404) return null;
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        // 10010: a Pro key sent to the Demo host. 10004: subscription deactivated.
        const hint = body.includes("10010")
          ? " (a Pro key is in COINGECKO_DEMO_API_KEY: move it to COINGECKO_API_KEY, or remove it)"
          : body.includes("10004")
            ? " (CoinGecko subscription deactivated: replace or remove the key)"
            : "";
        throw new ProviderError("coingecko", `${path.split("?")[0]} HTTP ${res.status}${hint}`);
      }
      return (await res.json()) as T;
    }
    // Never turn a rate limit into "no price": the result is cached forever.
    throw new ProviderError("coingecko", `${path.split("?")[0]} still rate-limited after retries`);
  });
  cgChain = run.catch(() => undefined);
  return run;
}

/** Closest daily price to `atUnix` from a market_chart/range response. */
function closest(prices: Array<[number, number]> | undefined, atUnix: number): number | null {
  if (!prices?.length) return null;
  let best: [number, number] | null = null;
  for (const p of prices) {
    if (!best || Math.abs(p[0] / 1000 - atUnix) < Math.abs(best[0] / 1000 - atUnix)) best = p;
  }
  // Refuse a point more than 36h from the instant (the asset was not trading then).
  return best && Math.abs(best[0] / 1000 - atUnix) <= 36 * 3600 && best[1] > 0 ? best[1] : null;
}

/** USD close nearest `atUnix` for a CoinGecko coin id (e.g. "solana"). */
export async function cgCoinPriceAt(coinId: string, atUnix: number): Promise<number | null> {
  const json = await cgGet<{ prices?: Array<[number, number]> }>(
    `/coins/${coinId}/market_chart/range?vs_currency=usd&from=${atUnix - 86400}&to=${atUnix + 86400}`
  );
  return closest(json?.prices, atUnix);
}

/** USD close nearest `atUnix` for a contract on a CoinGecko platform ("solana", "base"). */
export async function cgContractPriceAt(platform: string, contract: string, atUnix: number): Promise<number | null> {
  const json = await cgGet<{ prices?: Array<[number, number]> }>(
    `/coins/${platform}/contract/${contract}/market_chart/range?vs_currency=usd&from=${atUnix - 86400}&to=${atUnix + 86400}`
  );
  return closest(json?.prices, atUnix);
}

/**
 * Units of each currency one USD bought on the day of `at` (CoinGecko daily
 * snapshot of USDT, which carries every fiat rate). Keys lowercased.
 */
export async function cgFiatPerUsd(at: Date): Promise<Record<string, number> | null> {
  // CoinGecko's daily snapshot for date D is taken at 00:00 UTC of D, i.e. the
  // close of D-1. Ask for the day after the instant.
  const next = new Date(at.getTime() + 1000);
  const d = `${String(next.getUTCDate()).padStart(2, "0")}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${next.getUTCFullYear()}`;
  const json = await cgGet<{ market_data?: { current_price?: Record<string, number> } }>(
    `/coins/tether/history?date=${d}&localization=false`
  );
  const p = json?.market_data?.current_price;
  if (!p?.usd) return null;
  const out: Record<string, number> = {};
  for (const [ccy, v] of Object.entries(p)) out[ccy] = v / p.usd;
  return out;
}

/** Current price of one coin in several currencies, with CoinGecko's own update time. */
export async function cgSimplePrice(
  coinId: string,
  currencies: string[]
): Promise<{ byCurrency: Record<string, number>; asOf: Date }> {
  const json = await cgGet<Record<string, Record<string, number>>>(
    `/simple/price?ids=${coinId}&vs_currencies=${currencies.join(",")}&include_last_updated_at=true`
  );
  const row = json?.[coinId];
  if (!row || currencies.some((c) => !(row[c] > 0)) || !row.last_updated_at) {
    throw new ProviderError("coingecko", `incomplete current ${coinId} price`);
  }
  return {
    byCurrency: Object.fromEntries(currencies.map((c) => [c, row[c]])),
    asOf: new Date(row.last_updated_at * 1000),
  };
}

export interface LlamaPrice {
  price: number;
  confidence: number;
}

/** DefiLlama historical prices, keyed by the coin string asked for ("solana:<mint>"). */
export async function llamaPricesAt(coins: string[], atUnix: number): Promise<Map<string, LlamaPrice>> {
  const out = new Map<string, LlamaPrice>();
  for (let i = 0; i < coins.length; i += 60) {
    const batch = coins.slice(i, i + 60);
    try {
      const res = await fetch(
        `https://coins.llama.fi/prices/historical/${atUnix}/${batch.join(",")}?searchWidth=12h`
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { coins?: Record<string, { price?: number; confidence?: number }> };
      for (const [k, v] of Object.entries(json.coins ?? {})) {
        if (typeof v.price === "number" && v.price > 0) out.set(k, { price: v.price, confidence: v.confidence ?? 0 });
      }
    } catch (err) {
      console.warn(`[Statem] defillama historical error: ${(err as Error).message}`);
    }
  }
  return out;
}
