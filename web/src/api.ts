// All calls to the Wallet Passport API. Same origin in production; proxied by
// Vite in dev.

export interface Stamp {
  id: string;
  country: string;
  name: string;
  label: string;
  met: boolean;
  publishedRule: string;
  basisNote: string;
  sourceUrl: string;
  sourceName: string;
  verifiedDate: string;
  sourceKind: string;
}

export interface Wrap {
  id: string;
  /** The example at /r/sample: invented, not a real wallet. */
  sample: boolean;
  cutoff: string;
  met: number;
  total: number;
  stamps: Stamp[];
  next: { id: string; name: string; country: string; progressPercent: number } | null;
  year: { status: "pending" | "done" | "unavailable"; gained: number | null; line: string | null };
  displayAddress: string | null;
  copy: { headline: string; progressLine: string };
  share: { url: string; xPost: string; cardUrl: string };
  statemUrl: string;
  disclaimer: string;
}

export interface Programme {
  id: string;
  country: string;
  name: string;
  currency: string;
  thresholdAmount: number;
  publishedRule: string;
  basisNote: string;
  sourceUrl: string;
  sourceName: string;
  verifiedDate: string;
  sourceKind: string;
}

export class ApiError extends Error {
  constructor(message: string, public code: string, public index: number | null = null) {
    super(message);
  }
}

export interface Proof {
  address: string;
  message: string;
  token: string;
  signature: string;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.message ?? "Something went wrong. Try again.", json.error ?? "unknown", json.index ?? null);
  return json as T;
}

/** The free message a wallet signs to prove it is yours. */
export const getChallenge = (address: string) =>
  post<{ chain: string; address: string; message: string; token: string; expiresAt: string }>("/wrap/challenge", { address });

export async function createWrap(proofs: Proof[], showAddress: boolean): Promise<string> {
  return (await post<{ id: string }>("/wrap", { proofs, showAddress })).id;
}

export async function getWrap(id: string): Promise<Wrap | null> {
  const res = await fetch(`/wrap/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError("Could not load this result.", "load_failed");
  return res.json();
}

export async function getProgrammes(): Promise<Programme[]> {
  const res = await fetch("/programmes");
  return res.ok ? res.json() : [];
}

export interface Today {
  solUsd: number;
  asOf: string;
  programmes: Array<{ id: string; usd: number; sol: number; solAtCutoff: number | null }>;
}

/** What each threshold comes to now; null when prices are unavailable. */
export async function getToday(): Promise<Today | null> {
  try {
    const res = await fetch("/today");
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export const fmtUsd = (n: number, digits = 0) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const fmtSol = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })} SOL`;
export const fmtLocal = (p: { currency: string; thresholdAmount: number }) =>
  `${p.currency} ${p.thresholdAmount.toLocaleString("en-US", { minimumFractionDigits: p.thresholdAmount % 1 ? 2 : 0 })}`;

export const fmtDate = (iso: string) =>
  new Date(iso + (iso.length === 10 ? "T00:00:00Z" : "")).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
