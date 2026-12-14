// Orchestration: addresses in, a stored result id out. The USD value lives only
// in memory inside this module; it is never written or returned.
import { PrismaClient, Prisma, type Programme, type Result } from "@prisma/client";
import { env } from "../env";
import { truncateAddress, MAX_ADDRESSES, type ParsedAddress } from "../lib/addresses";
import { verifyProof, ProofError, type Proof } from "../proof";
import { hashAddressSet, newResultId } from "../lib/hash";
import { CUTOFF, YEAR_START, cardDate } from "../lib/dates";
import { solanaHoldingsAt } from "../chains/solana";
import { baseHoldingsAt } from "../chains/base";
import { valueHoldings } from "../pricing/value";
import { cgFiatPerUsd } from "../pricing/sources";
import { remember } from "../pricing/store";
import { solPriceNow, solUsdAtCutoff, todayRows, type TodayRow } from "../pricing/live";
import { ProviderError, type Budget, type Holding } from "../chains/types";
import { evaluate, priceLadder } from "./ladder";
import { ladderOrder } from "./programmes";
import * as copy from "./copy";
import type { CardModel } from "../card/template";

export const prisma = new PrismaClient();

/** Replay budgets: the cut-off is recent (cheap); 1 January is a year back (expensive, optional). */
const CUTOFF_BUDGET: Budget = { maxTransactions: 3000 };
const YEAR_BUDGET: Budget = { maxTransactions: 6000 };
/** A pending year line older than this belongs to a process that died; give up on it. */
const YEAR_STALE_MS = 10 * 60 * 1000;

export class InputError extends Error {
  constructor(message: string, public index?: number) {
    super(message);
    this.name = "InputError";
  }
}

/** Verify every signed proof; returns the proven, de-duplicated addresses. */
export async function provenAddresses(raw: unknown): Promise<ParsedAddress[]> {
  if (!Array.isArray(raw) || raw.length === 0) throw new InputError("Connect at least one wallet.");
  if (raw.length > MAX_ADDRESSES) throw new InputError(`Up to ${MAX_ADDRESSES} wallets can be checked together.`);
  const out: ParsedAddress[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i] as Proof;
    try {
      const parsed = await verifyProof(env.addressHashSalt, p ?? ({} as Proof), env.alchemy.baseRpcUrl);
      if (!out.some((o) => o.address === parsed.address)) out.push(parsed);
    } catch (err) {
      if (err instanceof ProofError) throw new InputError(err.message, i);
      throw err;
    }
  }
  return out;
}

// ── FX and ladder ───────────────────────────────────────────────────────────
const fxCache = new Map<number, Promise<Record<string, number>>>();
function fiatPerUsd(at: Date): Promise<Record<string, number>> {
  let p = fxCache.get(at.getTime());
  if (!p) {
    p = remember(`fx:${at.getTime() / 1000}`, async () => {
      const r = await cgFiatPerUsd(at);
      if (!r) throw new ProviderError("coingecko", "no exchange rates yet"); // never cache a missing rate
      return r;
    }).then((r) => {
      if (!r) throw new ProviderError("coingecko", `no exchange rates for ${at.toISOString()}`);
      return r;
    });
    p.catch(() => fxCache.delete(at.getTime()));
    fxCache.set(at.getTime(), p);
  }
  return p;
}

export async function activeProgrammes(): Promise<Programme[]> {
  return prisma.programme.findMany({ where: { active: true } });
}

async function pricedLadder(at: Date) {
  const [programmes, fx] = await Promise.all([activeProgrammes(), fiatPerUsd(at)]);
  return priceLadder(
    programmes.map((p) => ({ id: p.id, currency: p.currency, thresholdAmount: Number(p.thresholdAmount) })),
    fx
  );
}

// ── Valuation ───────────────────────────────────────────────────────────────
async function holdingsAt(addresses: ParsedAddress[], at: Date, budget: Budget): Promise<Holding[]> {
  const lists = await Promise.all(
    addresses.map((a) => (a.chain === "solana" ? solanaHoldingsAt(a.address, at, budget) : baseHoldingsAt(a.address, at)))
  );
  return lists.flat();
}

async function valueAt(addresses: ParsedAddress[], at: Date, budget: Budget): Promise<number> {
  const t0 = Date.now();
  const holdings = await holdingsAt(addresses, at, budget);
  const t1 = Date.now();
  const v = await valueHoldings(holdings, at);
  console.log(
    `[Statem] wrap valued ${addresses.length} address(es) at ${at.toISOString()}: ${v.countedAssets} counted, ${v.skippedAssets} skipped; balances ${t1 - t0}ms, pricing ${Date.now() - t1}ms`
  );
  return v.usd;
}

// ── Create ──────────────────────────────────────────────────────────────────
const inflight = new Map<string, Promise<string>>();

/** Returns the id of the result for this address set, computing it if new. */
export async function createWrap(rawProofs: unknown, showAddress: boolean): Promise<string> {
  const addresses = await provenAddresses(rawProofs);
  const hash = hashAddressSet(env.addressHashSalt, addresses.map((a) => a.address), showAddress);

  const existing = await prisma.result.findUnique({ where: { addressSetHash: hash }, select: { id: true } });
  if (existing) return existing.id;

  let p = inflight.get(hash);
  if (!p) {
    p = compute(addresses, hash, showAddress).finally(() => inflight.delete(hash));
    inflight.set(hash, p);
  }
  return p;
}

async function compute(addresses: ParsedAddress[], hash: string, showAddress: boolean): Promise<string> {
  const [valueUsd, ladder] = await Promise.all([valueAt(addresses, CUTOFF, CUTOFF_BUDGET), pricedLadder(CUTOFF)]);
  const outcome = evaluate(valueUsd, ladder);
  const id = newResultId();
  try {
    await prisma.result.create({
      data: {
        id,
        addressSetHash: hash,
        chains: [...new Set(addresses.map((a) => a.chain))],
        stampsMet: outcome.met,
        ladder: ladder.map((r) => r.id),
        nextProgrammeId: outcome.nextId,
        progressPercent: outcome.progressPercent,
        showAddress,
        // Only the truncated first address, and only when asked for.
        displayAddress: showAddress
          ? truncateAddress(addresses[0].address) + (addresses.length > 1 ? ` +${addresses.length - 1}` : "")
          : null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const row = await prisma.result.findUniqueOrThrow({ where: { addressSetHash: hash } });
      return row.id;
    }
    throw err;
  }
  // The 1 January comparison is the slow step: run it after the result exists.
  void fillYear(id, addresses);
  return id;
}

async function fillYear(id: string, addresses: ParsedAddress[]): Promise<void> {
  try {
    const [valueUsd, ladder] = await Promise.all([valueAt(addresses, YEAR_START, YEAR_BUDGET), pricedLadder(YEAR_START)]);
    const { met } = evaluate(valueUsd, ladder);
    await prisma.result.update({ where: { id }, data: { stampsMetJan: met.length, yearStatus: "done" } });
  } catch (err) {
    console.warn(`[Statem] wrap ${id} year line unavailable: ${(err as Error).message}`);
    await prisma.result.update({ where: { id }, data: { yearStatus: "unavailable" } }).catch(() => undefined);
  }
}

// ── Read ────────────────────────────────────────────────────────────────────
/** The example result. Ids made by newResultId() are longer, so it cannot collide. */
export const SAMPLE_ID = "sample";

/** An invented result built from the live ladder. No wallet is behind it, and it is labelled everywhere. */
function sampleRow(ladder: string[]): Result {
  const stampsMet = ladder.slice(0, 4);
  return {
    id: SAMPLE_ID,
    addressSetHash: "",
    chains: ["solana"],
    stampsMet,
    ladder,
    nextProgrammeId: ladder[4] ?? null,
    progressPercent: ladder[4] ? 62 : null,
    stampsMetJan: Math.max(0, stampsMet.length - 2),
    yearStatus: "done",
    showAddress: false,
    displayAddress: null,
    createdAt: CUTOFF,
  } as Result;
}

export interface Today {
  solUsd: number;
  asOf: string;
  programmes: TodayRow[];
}

/** What each threshold comes to right now. */
export async function today(): Promise<Today> {
  const programmes = await activeProgrammes();
  const rungs = programmes.map((p) => ({ id: p.id, currency: p.currency, thresholdAmount: Number(p.thresholdAmount) }));
  // Live first: the comparison with the cut-off is extra and must not block it.
  const live = await solPriceNow(rungs.map((r) => r.currency));
  const past = Promise.all([solUsdAtCutoff(), fiatPerUsd(CUTOFF)])
    .then(([solUsd, fx]) => (solUsd ? { solUsd, fiatPerUsd: fx } : null))
    .catch(() => null);
  const cutoff = await Promise.race([past, new Promise<null>((r) => setTimeout(() => r(null), 3000).unref())]);
  return { solUsd: live.byCurrency.usd, asOf: live.asOf.toISOString(), programmes: todayRows(rungs, live.byCurrency, cutoff) };
}

export interface PublicResult {
  id: string;
  /** True only for the example at /r/sample. */
  sample: boolean;
  cutoff: string;
  met: number;
  total: number;
  stamps: Array<{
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
  }>;
  next: { id: string; name: string; country: string; progressPercent: number } | null;
  year: { status: "pending" | "done" | "unavailable"; gained: number | null; line: string | null };
  displayAddress: string | null;
  chains: string[];
  copy: { headline: string; progressLine: string };
  createdAt: string;
}

function yearStatus(r: Result): "pending" | "done" | "unavailable" {
  if (r.yearStatus === "pending" && Date.now() - r.createdAt.getTime() > YEAR_STALE_MS) return "unavailable";
  return r.yearStatus as "pending" | "done" | "unavailable";
}

export async function getWrap(id: string): Promise<PublicResult | null> {
  const r =
    id === SAMPLE_ID
      ? sampleRow(ladderOrder(await activeProgrammes()).map((p) => p.id))
      : await prisma.result.findUnique({ where: { id } });
  if (!r) return null;
  const programmes = await prisma.programme.findMany({ where: { id: { in: r.ladder } } });
  const byId = new Map(programmes.map((p) => [p.id, p]));
  const ladder = r.ladder.map((pid) => byId.get(pid)).filter((p): p is Programme => !!p);
  const next = r.nextProgrammeId ? byId.get(r.nextProgrammeId) ?? null : null;
  const status = yearStatus(r);
  const gained = status === "done" && r.stampsMetJan != null ? r.stampsMet.length - r.stampsMetJan : null;
  const c: copy.CopyInput = {
    met: r.stampsMet.length,
    total: ladder.length,
    nextName: next?.name ?? null,
    nextCountry: next?.country ?? null,
    progressPercent: r.progressPercent,
    yearGain: gained,
  };
  return {
    id: r.id,
    sample: r.id === SAMPLE_ID,
    cutoff: CUTOFF.toISOString(),
    met: c.met,
    total: c.total,
    stamps: ladder.map((p) => ({
      id: p.id,
      country: p.country,
      name: p.name,
      label: p.stampLabel,
      met: r.stampsMet.includes(p.id),
      publishedRule: p.publishedRule,
      basisNote: p.basisNote,
      sourceUrl: p.sourceUrl,
      sourceName: p.sourceName,
      verifiedDate: p.verifiedDate.toISOString().slice(0, 10),
      sourceKind: p.sourceKind,
    })),
    next: next && r.progressPercent != null ? { id: next.id, name: next.name, country: next.country, progressPercent: r.progressPercent } : null,
    year: { status, gained, line: copy.yearLine(c) },
    displayAddress: r.displayAddress,
    chains: r.chains,
    copy: { headline: copy.headline(c), progressLine: copy.progressLine(c) },
    createdAt: r.createdAt.toISOString(),
  };
}

export function cardModel(w: PublicResult): CardModel {
  return {
    headline: w.copy.headline,
    progressLine: w.copy.progressLine,
    progressPercent: w.next?.progressPercent ?? null,
    yearLine: w.year.line,
    stamps: w.stamps.map((s) => ({ country: s.country, label: s.label, earned: s.met })),
    met: w.met,
    total: w.total,
    cutoffLabel: cardDate(new Date(w.cutoff)),
    displayAddress: w.displayAddress,
    sample: w.sample,
  };
}

/** Cache key for a card image: changes once, when the year line settles. */
export const cardKey = (w: PublicResult) => `${w.id}-${w.year.status}`;

export function xPostFor(w: PublicResult, link: string): string {
  return copy.xPost(
    {
      met: w.met,
      total: w.total,
      nextName: w.next?.name ?? null,
      nextCountry: w.next?.country ?? null,
      progressPercent: w.next?.progressPercent ?? null,
      yearGain: w.year.gained,
    },
    link,
    Math.floor(Math.random() * 3)
  );
}
