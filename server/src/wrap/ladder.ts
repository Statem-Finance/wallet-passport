// Pure qualification logic. One rule for every programme: a stamp is earned
// when the counted value at the cut-off is at or above the threshold.

export interface Rung {
  id: string;
  currency: string;
  thresholdAmount: number;
}

export interface PricedRung extends Rung {
  thresholdUsd: number;
}

export interface LadderOutcome {
  /** Ids met, cheapest first. */
  met: string[];
  /** Cheapest unmet programme, or null when every rung is met. */
  nextId: string | null;
  /** value / next threshold, rounded down to a whole percent (0–99). */
  progressPercent: number | null;
}

/** Convert each threshold to USD and sort cheapest first. `fiatPerUsd` keys are lowercase. */
export function priceLadder(rungs: Rung[], fiatPerUsd: Record<string, number>): PricedRung[] {
  return rungs
    .map((r) => {
      const rate = r.currency.toLowerCase() === "usd" ? 1 : fiatPerUsd[r.currency.toLowerCase()];
      if (!rate || rate <= 0) throw new Error(`No ${r.currency} rate at the cut-off`);
      return { ...r, thresholdUsd: r.thresholdAmount / rate };
    })
    .sort((a, b) => a.thresholdUsd - b.thresholdUsd);
}

export function evaluate(valueUsd: number, ladder: PricedRung[]): LadderOutcome {
  const met = ladder.filter((r) => valueUsd >= r.thresholdUsd).map((r) => r.id);
  const next = ladder.find((r) => valueUsd < r.thresholdUsd) ?? null;
  return {
    met,
    nextId: next?.id ?? null,
    progressPercent: next ? Math.min(99, Math.max(0, Math.floor((valueUsd / next.thresholdUsd) * 100))) : null,
  };
}
