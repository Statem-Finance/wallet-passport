/** Map with at most `limit` promises in flight. Order of results matches input. */
export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Requests per second allowed to each RPC host (Helius and Alchemy plans cap
// this). Calls queue for the next free slot instead of bursting into 429s.
const RPS = Number(process.env.RPC_RPS ?? "8");
const ALCHEMY_RPS = Number(process.env.ALCHEMY_RPS ?? "25");
const nextSlot = new Map<string, number>();
async function gate(url: string): Promise<void> {
  const host = new URL(url).host;
  const rps = host.includes("alchemy.com") ? ALCHEMY_RPS : RPS;
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, slot + 1000 / rps);
  if (slot > now) await sleep(slot - now);
}

/** POST JSON-RPC with backoff on 429/5xx. Throws on an RPC error object. */
export async function rpc<T>(url: string, method: string, params: unknown[], attempts = 5): Promise<T> {
  let lastErr: unknown;
  for (let a = 0; a < attempts; a++) {
    await gate(url);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`${method} HTTP ${res.status}`);
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error) throw new RpcError(`${method}: ${json.error.message ?? "rpc error"}`);
      return json.result as T;
    } catch (err) {
      lastErr = err;
      if (err instanceof RpcError) throw err;
      await sleep(500 * 2 ** a);
    }
  }
  throw lastErr;
}

export class RpcError extends Error {}
