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

export async function createWrap(addresses: string[], showAddress: boolean): Promise<string> {
  const res = await fetch("/wrap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ addresses, showAddress }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(json.message ?? "Something went wrong. Try again.", json.error ?? "unknown", json.index ?? null);
  }
  return json.id as string;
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

/** Client-side shape check, mirroring the server (the server decides). */
export function detectChain(raw: string): "Solana" | "Base" | null {
  const s = raw.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return "Base";
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return "Solana";
  return null;
}

export const fmtDate = (iso: string) =>
  new Date(iso + (iso.length === 10 ? "T00:00:00Z" : "")).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
