// Base holdings at a past instant. Alchemy serves archive state, so unlike
// Solana there is no rewind: find the block at T and read balances at it.
import { env } from "../env";
import { mapPool, rpc, RpcError } from "../lib/pool";
import { llamaPricesAt } from "../pricing/sources";
import { isStable, LLAMA_MIN_CONFIDENCE } from "../pricing/value";
import { NATIVE, ProviderError, type Holding } from "./types";

/** Base block 0 timestamp; Base produces a block every 2 seconds. */
const BASE_GENESIS_UNIX = 1686789347;
const BLOCK_TIME_S = 2;
const MAX_TRANSFER_PAGES = 5;
const MAX_CONTRACTS = 200;

const url = () => {
  if (!env.alchemy.baseRpcUrl) throw new ProviderError("alchemy", "Base is not configured on this server");
  return env.alchemy.baseRpcUrl;
};
const hex = (n: number) => "0x" + n.toString(16);

/** Last block at or before `atUnix`. Estimated from the 2s cadence, then corrected. */
export async function blockAt(atUnix: number): Promise<number> {
  let n = Math.floor((atUnix - BASE_GENESIS_UNIX) / BLOCK_TIME_S);
  for (let i = 0; i < 6; i++) {
    const b = await rpc<{ timestamp: string } | null>(url(), "eth_getBlockByNumber", [hex(n), false]);
    if (!b) throw new ProviderError("alchemy", `block ${n} not found`);
    const drift = parseInt(b.timestamp, 16) - atUnix;
    if (drift <= 0 && drift > -BLOCK_TIME_S) return n;
    n -= Math.ceil(drift / BLOCK_TIME_S) || 1;
  }
  return n;
}

interface Transfer {
  rawContract: { address: string | null; decimal: string | null };
}

/** ERC-20 contracts the address had received by `block`. */
async function receivedContracts(address: string, block: number): Promise<Map<string, number>> {
  const contracts = new Map<string, number>();
  let pageKey: string | undefined;
  for (let page = 0; page < MAX_TRANSFER_PAGES; page++) {
    const res = await rpc<{ transfers: Transfer[]; pageKey?: string }>(url(), "alchemy_getAssetTransfers", [
      {
        toAddress: address,
        toBlock: hex(block),
        category: ["erc20"],
        excludeZeroValue: true,
        maxCount: "0x3e8",
        ...(pageKey ? { pageKey } : {}),
      },
    ]);
    for (const t of res.transfers) {
      const c = t.rawContract.address?.toLowerCase();
      const d = t.rawContract.decimal ? parseInt(t.rawContract.decimal, 16) : NaN;
      if (c && Number.isFinite(d)) contracts.set(c, d);
    }
    if (!res.pageKey) break;
    pageKey = res.pageKey;
  }
  return contracts;
}

/** Every asset `address` held at `at`, in whole units. Zero balances omitted. */
export async function baseHoldingsAt(address: string, at: Date): Promise<Holding[]> {
  const block = await blockAt(Math.floor(at.getTime() / 1000));
  const [wei, contracts] = await Promise.all([
    rpc<string>(url(), "eth_getBalance", [address, hex(block)]),
    receivedContracts(address, block),
  ]);

  const holdings: Holding[] = [];
  const eth = Number(BigInt(wei)) / 1e18;
  if (eth > 0) holdings.push({ chain: "base", asset: NATIVE, amount: eth, kind: "native" });

  // balanceOf(address) at the block, for every contract it ever received.
  const data = "0x70a08231" + address.slice(2).padStart(64, "0");
  // Only contracts that could be counted (stablecoin, or liquid on DefiLlama
  // today) are worth a balanceOf; the rest are airdrop spam.
  const all = [...contracts.keys()];
  const liquid = await llamaPricesAt(all.map((c) => `base:${c}`), Math.floor(Date.now() / 1000) - 60);
  const entries = [...contracts.entries()]
    .filter(([c]) => isStable("base", c) || (liquid.get(`base:${c}`)?.confidence ?? 0) >= LLAMA_MIN_CONFIDENCE)
    .slice(0, MAX_CONTRACTS);
  await mapPool(entries, 8, async ([contract, decimals]) => {
    try {
      const out = await rpc<string>(url(), "eth_call", [{ to: contract, data }, hex(block)]);
      if (!out || out === "0x") return;
      const raw = BigInt(out.slice(0, 66));
      if (raw > 0n) holdings.push({ chain: "base", asset: contract, amount: Number(raw) / 10 ** decimals, kind: "token" });
    } catch (err) {
      // A contract that reverts on balanceOf (or did not exist yet) holds nothing we
      // can value. Anything else (rate limit, outage) must fail the check, not undercount.
      if (!(err instanceof RpcError)) throw err;
    }
  });
  return holdings;
}
