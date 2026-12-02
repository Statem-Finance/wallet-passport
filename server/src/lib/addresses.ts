import bs58 from "bs58";

export type ChainId = "solana" | "base";

export interface ParsedAddress {
  chain: ChainId;
  /** Canonical form: base58 as given for Solana, lowercased hex for Base. */
  address: string;
}

export const MAX_ADDRESSES = 5;

/** Detect the chain from the address shape. Returns null for anything else. */
export function parseAddress(raw: string): ParsedAddress | null {
  const s = raw.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { chain: "base", address: s.toLowerCase() };
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) {
    try {
      if (bs58.decode(s).length === 32) return { chain: "solana", address: s };
    } catch {
      /* not base58 */
    }
  }
  return null;
}

/** First and last four characters: "7xKP…mVz4" (Base keeps its 0x prefix). */
export function truncateAddress(address: string): string {
  const head = address.startsWith("0x") ? address.slice(0, 6) : address.slice(0, 4);
  return `${head}…${address.slice(-4)}`;
}
