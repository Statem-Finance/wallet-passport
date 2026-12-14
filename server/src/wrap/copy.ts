// Every sentence the card and the X post can say. Pure, so it is tested.
// Words that must never appear anywhere: "eligible", "qualifies", "approved".

export interface CopyInput {
  met: number;
  total: number;
  /** Next programme's display name ("Thailand DTV") and country ("Thailand"). */
  nextName: string | null;
  nextCountry: string | null;
  progressPercent: number | null;
  /** Destinations gained since 1 January; null when unknown. */
  yearGain: number | null;
}

export function headline(c: CopyInput): string {
  // "0% of the way" reads as a put-down; name the first stop instead.
  if (c.met === 0 && !c.progressPercent && c.nextCountry) return `My wallet's first stop is ${c.nextCountry}.`;
  if (c.met === 0 && c.progressPercent != null) return `My wallet is ${c.progressPercent}% of the way to its first destination.`;
  return `My wallet could take me to ${c.met} of ${c.total} destinations.`;
}

export function progressLine(c: CopyInput): string {
  if (c.nextName == null) return `Every funds threshold on the list, met.`;
  if (c.met === 0) return `First stop: ${c.nextName}.`;
  return `Next stop: ${c.nextName}, ${c.progressPercent}% of the way.`;
}

/** Null means "omit the line" (unknown, or nothing gained). */
export function yearLine(c: CopyInput): string | null {
  if (c.yearGain == null || c.yearGain <= 0) return null;
  return `${c.yearGain} new destination${c.yearGain === 1 ? "" : "s"} in 2026.`;
}

/** Pre-filled X post. `pick` chooses the variant (0–2); callers pass a random int. */
export function xPost(c: CopyInput, link: string, pick: number): string {
  if (c.met === 0 && !c.progressPercent && c.nextCountry) {
    return `My wallet's first stop is ${c.nextCountry}. 2027 has work to do. ${link}`;
  }
  if (c.met === 0) {
    return `My wallet is ${c.progressPercent ?? 0}% of the way to its first destination. 2027 has work to do. ${link}`;
  }
  const variants = [
    `Going by visa funds thresholds, my wallet could take me to ${c.met} of ${c.total} destinations. Where could yours take you? ${link}`,
    c.nextCountry
      ? `I wrapped my wallet: ${c.met} of ${c.total} visa funds thresholds met. Next stop: ${c.nextCountry}. ${link}`
      : null,
    `My 2026 wallet wrap: ${c.met} destination${c.met === 1 ? "" : "s"}. Create yours. ${link}`,
  ].filter((v): v is string => v != null);
  return variants[Math.abs(pick) % variants.length];
}

export const DISCLAIMER =
  "This is an unverified check of public wallet data against published funds thresholds. It is not a Statem financial statement, not immigration advice, and not a determination of visa eligibility. Each authority decides what evidence it accepts.";
