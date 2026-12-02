import type { ChainId } from "../lib/addresses";

export const NATIVE = "native";

/** One asset an address held at an instant, in whole units (not base units). */
export interface Holding {
  chain: ChainId;
  /** Mint (Solana) / lowercased contract (Base), or NATIVE. */
  asset: string;
  amount: number;
  /** Native stake accounts are valued as SOL but kept distinct for logging. */
  kind: "native" | "token" | "stake";
}

/** The wallet has too much activity between the instant and now to rewind within budget. */
export class TooActiveError extends Error {
  constructor(public chain: ChainId, public detail: string) {
    super(`Too much activity to rewind on ${chain}: ${detail}`);
    this.name = "TooActiveError";
  }
}

/** A data provider failed in a way the person cannot fix by retrying their input. */
export class ProviderError extends Error {
  constructor(public provider: string, message: string) {
    super(`${provider}: ${message}`);
    this.name = "ProviderError";
  }
}

export interface Budget {
  /** Max distinct transactions to replay (Solana rewind). */
  maxTransactions: number;
}
