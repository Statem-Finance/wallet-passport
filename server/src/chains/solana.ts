// Solana holdings at a past instant, by rewinding from today.
//
// Solana RPC has no "balance at time T". So: read today's balances, collect
// every transaction since T that touched the wallet or one of its token
// accounts, and subtract each transaction's balance change. What is left is the
// balance at T.
//
// Known gaps, all of which can only make the result LOWER (never inflate it):
//   - A token account that was opened, received tokens and was closed entirely
//     after T without the wallet appearing in any of those transactions.
//   - A native stake account created before T and fully withdrawn since.
//
// Only token accounts whose mint could ever be counted (a known stablecoin, or
// liquid on DefiLlama today) are replayed. Airdrop spam cannot change the
// counted value, and real wallets often hold hundreds of spam accounts.
import { env } from "../env";
import { mapPool, rpc, sleep } from "../lib/pool";
import { llamaPricesAt } from "../pricing/sources";
import { isStable, LLAMA_MIN_CONFIDENCE } from "../pricing/value";
import { NATIVE, TooActiveError, type Budget, type Holding } from "./types";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
/** Byte offset of the withdraw authority inside a stake account's data. */
const STAKE_WITHDRAWER_OFFSET = 44;
const MAX_TOKEN_ACCOUNTS = 5000;
/** Token accounts replayed (liquid mints only), largest first by today's value. */
const MAX_REPLAYED_ACCOUNTS = 60;
const MAX_STAKE_ACCOUNTS = 25;

const url = () => env.helius.rpcUrl;

interface TokenAccount {
  pubkey: string;
  mint: string;
  /** Base units, as a bigint-safe string. */
  amountRaw: string;
  decimals: number;
}

interface ParsedTokenAccounts {
  value: Array<{
    pubkey: string;
    account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } };
  }>;
}

async function tokenAccounts(owner: string): Promise<TokenAccount[]> {
  const out: TokenAccount[] = [];
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const res = await rpc<ParsedTokenAccounts>(url(), "getTokenAccountsByOwner", [
      owner,
      { programId },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]);
    for (const a of res.value) {
      const info = a.account.data.parsed.info;
      out.push({
        pubkey: a.pubkey,
        mint: info.mint,
        amountRaw: info.tokenAmount.amount,
        decimals: info.tokenAmount.decimals,
      });
    }
  }
  return out;
}

interface SigInfo {
  signature: string;
  blockTime: number | null;
}

/** Signatures for `address` at or after `sinceUnix`, newest first. */
async function signaturesSince(address: string, sinceUnix: number, cap: number): Promise<SigInfo[]> {
  const out: SigInfo[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await rpc<SigInfo[]>(url(), "getSignaturesForAddress", [
      address,
      { limit: 1000, before, commitment: "confirmed" },
    ]);
    if (page.length === 0) return out;
    for (const s of page) {
      if (s.blockTime != null && s.blockTime < sinceUnix) return out;
      out.push(s);
      if (out.length > cap) return out; // caller turns this into TooActiveError
    }
    if (page.length < 1000) return out;
    before = page[page.length - 1].signature;
  }
}

/** Oldest blockTime among an account's signatures (null when it has none). */
async function firstSeen(address: string): Promise<number | null> {
  let before: string | undefined;
  let oldest: number | null = null;
  for (let pages = 0; pages < 5; pages++) {
    const page = await rpc<SigInfo[]>(url(), "getSignaturesForAddress", [address, { limit: 1000, before }]);
    if (page.length === 0) break;
    oldest = page[page.length - 1].blockTime ?? oldest;
    if (page.length < 1000) break;
    before = page[page.length - 1].signature;
  }
  return oldest;
}

export interface ParsedTx {
  meta: {
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
  transaction: { message: { accountKeys: Array<{ pubkey: string } | string> } };
}

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

/** A transaction's effect on one wallet: lamports, and base units per mint. */
export interface TxDelta {
  lamports: bigint;
  tokens: Map<string, { raw: bigint; decimals: number }>;
}

/** Pure: what a parsed transaction did to `wallet`'s SOL and token balances. */
export function txDelta(tx: ParsedTx, wallet: string): TxDelta {
  const delta: TxDelta = { lamports: 0n, tokens: new Map() };
  if (!tx.meta) return delta;
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const idx = keys.indexOf(wallet);
  if (idx >= 0) delta.lamports = BigInt(tx.meta.postBalances[idx] ?? 0) - BigInt(tx.meta.preBalances[idx] ?? 0);

  const add = (b: TokenBalance, sign: 1n | -1n) => {
    if (b.owner !== wallet) return;
    const cur = delta.tokens.get(b.mint) ?? { raw: 0n, decimals: b.uiTokenAmount.decimals };
    cur.raw += sign * BigInt(b.uiTokenAmount.amount);
    delta.tokens.set(b.mint, cur);
  };
  for (const b of tx.meta.postTokenBalances ?? []) add(b, 1n);
  for (const b of tx.meta.preTokenBalances ?? []) add(b, -1n);
  return delta;
}

/** Helius enhanced transaction, only the fields the rewind reads. */
export interface EnhancedTx {
  signature: string;
  accountData?: Array<{
    account: string;
    nativeBalanceChange?: number;
    tokenBalanceChanges?: Array<{ userAccount?: string; mint: string; rawTokenAmount: { tokenAmount: string; decimals: number } }>;
  }>;
}

/** Pure: the same delta as txDelta, from Helius's parsed form. */
export function enhancedDelta(tx: EnhancedTx, wallet: string): TxDelta {
  const delta: TxDelta = { lamports: 0n, tokens: new Map() };
  for (const ad of tx.accountData ?? []) {
    if (ad.account === wallet) delta.lamports += BigInt(ad.nativeBalanceChange ?? 0);
    for (const c of ad.tokenBalanceChanges ?? []) {
      if (c.userAccount !== wallet) continue;
      const cur = delta.tokens.get(c.mint) ?? { raw: 0n, decimals: c.rawTokenAmount.decimals };
      cur.raw += BigInt(c.rawTokenAmount.tokenAmount);
      delta.tokens.set(c.mint, cur);
    }
  }
  return delta;
}

/** Deltas for many signatures: 100 per Helius call, RPC fallback for any it omits. */
async function deltasFor(sigs: string[], wallet: string): Promise<TxDelta[]> {
  const batches: string[][] = [];
  for (let i = 0; i < sigs.length; i += 100) batches.push(sigs.slice(i, i + 100));
  const parsed = new Map<string, TxDelta>();
  await mapPool(batches, 3, async (batch) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await fetch(`https://api-mainnet.helius-rpc.com/v0/transactions?api-key=${env.helius.apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactions: batch }),
      }).catch(() => null);
      if (res?.ok) {
        for (const tx of (await res.json()) as EnhancedTx[]) parsed.set(tx.signature, enhancedDelta(tx, wallet));
        return;
      }
      await sleep(600 * 2 ** attempt);
    }
  });
  const missing = sigs.filter((s) => !parsed.has(s));
  const fallback = await mapPool(missing, 4, async (sig) => {
    const tx = await rpc<ParsedTx | null>(url(), "getTransaction", [
      sig,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" },
    ]);
    return tx ? txDelta(tx, wallet) : { lamports: 0n, tokens: new Map() };
  });
  return [...parsed.values(), ...fallback];
}

/** Pure: today's balances minus every delta since T = balances at T (whole units). */
export function rewind(
  currentLamports: bigint,
  currentTokens: Map<string, { raw: bigint; decimals: number }>,
  deltas: TxDelta[]
): { lamports: bigint; tokens: Map<string, number> } {
  let lamports = currentLamports;
  const raw = new Map<string, { raw: bigint; decimals: number }>();
  for (const [mint, v] of currentTokens) raw.set(mint, { ...v });
  for (const d of deltas) {
    lamports -= d.lamports;
    for (const [mint, v] of d.tokens) {
      const cur = raw.get(mint) ?? { raw: 0n, decimals: v.decimals };
      cur.raw -= v.raw;
      raw.set(mint, cur);
    }
  }
  const tokens = new Map<string, number>();
  for (const [mint, v] of raw) {
    // A negative remainder means we missed an inflow (see the gaps above): treat as zero.
    if (v.raw > 0n) tokens.set(mint, Number(v.raw) / 10 ** v.decimals);
  }
  return { lamports: lamports > 0n ? lamports : 0n, tokens };
}

async function stakeAt(wallet: string, atUnix: number): Promise<number> {
  const accounts = await rpc<Array<{ pubkey: string; account: { lamports: number } }>>(url(), "getProgramAccounts", [
    STAKE_PROGRAM,
    {
      encoding: "base64",
      dataSlice: { offset: 0, length: 0 },
      filters: [{ memcmp: { offset: STAKE_WITHDRAWER_OFFSET, bytes: wallet } }],
    },
  ]);
  let lamports = 0;
  await mapPool(accounts.slice(0, MAX_STAKE_ACCOUNTS), 4, async (a) => {
    const born = await firstSeen(a.pubkey);
    if (born != null && born <= atUnix) lamports += a.account.lamports;
  });
  return lamports / 1e9;
}

/** Every asset `wallet` held at `at`, in whole units. Zero balances omitted. */
export async function solanaHoldingsAt(wallet: string, at: Date, budget: Budget): Promise<Holding[]> {
  const atUnix = Math.floor(at.getTime() / 1000);

  const [balance, accounts, staked] = await Promise.all([
    rpc<{ value: number }>(url(), "getBalance", [wallet, { commitment: "confirmed" }]),
    tokenAccounts(wallet),
    stakeAt(wallet, atUnix),
  ]);
  if (accounts.length > MAX_TOKEN_ACCOUNTS) {
    throw new TooActiveError("solana", `${accounts.length} token accounts`);
  }

  // Screen mints: only ones that could be counted are worth replaying.
  const mints = [...new Set(accounts.map((a) => a.mint))];
  const liquid = await llamaPricesAt(mints.map((m) => `solana:${m}`), Math.floor(Date.now() / 1000) - 60);
  const worth = (a: TokenAccount) => {
    if (isStable("solana", a.mint)) return Number(a.amountRaw) / 10 ** a.decimals + 1;
    const l = liquid.get(`solana:${a.mint}`);
    return l && l.confidence >= LLAMA_MIN_CONFIDENCE ? (Number(a.amountRaw) / 10 ** a.decimals) * l.price + 1 : 0;
  };
  const replayed = accounts
    .map((a) => ({ a, w: worth(a) }))
    .filter((x) => x.w > 0)
    .sort((x, y) => y.w - x.w)
    .slice(0, MAX_REPLAYED_ACCOUNTS)
    .map((x) => x.a);

  // Collect signatures since T for the wallet and each replayed token account.
  const sigs = new Set<string>();
  const sources = [wallet, ...replayed.map((a) => a.pubkey)];
  await mapPool(sources, 6, async (addr) => {
    const list = await signaturesSince(addr, atUnix, budget.maxTransactions);
    for (const s of list) sigs.add(s.signature);
    if (sigs.size > budget.maxTransactions) {
      throw new TooActiveError("solana", `more than ${budget.maxTransactions} transactions since ${at.toISOString()}`);
    }
  });

  const t0 = Date.now();
  const deltas = await deltasFor([...sigs], wallet);
  console.log(`[Statem] solana rewind to ${at.toISOString()}: ${sigs.size} txs over ${sources.length} accounts, parsed in ${Date.now() - t0}ms`);

  const current = new Map<string, { raw: bigint; decimals: number }>();
  for (const a of accounts) {
    const cur = current.get(a.mint) ?? { raw: 0n, decimals: a.decimals };
    cur.raw += BigInt(a.amountRaw);
    current.set(a.mint, cur);
  }

  const past = rewind(BigInt(balance.value), current, deltas);
  const holdings: Holding[] = [];
  if (past.lamports > 0n) holdings.push({ chain: "solana", asset: NATIVE, amount: Number(past.lamports) / 1e9, kind: "native" });
  if (staked > 0) holdings.push({ chain: "solana", asset: NATIVE, amount: staked, kind: "stake" });
  for (const [mint, amount] of past.tokens) holdings.push({ chain: "solana", asset: mint, amount, kind: "token" });
  return holdings;
}
