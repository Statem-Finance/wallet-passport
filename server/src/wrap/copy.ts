// Every sentence the card and the X post can say. Pure, so it is tested.
// Words that must never appear anywhere: "eligible", "qualifies", "approved".

export interface CopyInput {
  met: number;
  total: number;
  /** Next programme's display name ("Thailand DTV") and country ("Thailand"). */
  nextName: string | null;
  nextCountry: string | null;
  progressPercent: number | null;
  /** Stamps gained since 1 January; null when unknown. */
  yearGain: number | null;
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => WORDS[n] ?? String(n);

export function headline(c: CopyInput): string {
  if (c.met === 0 && c.progressPercent != null) return `My wallet is ${c.progressPercent}% of the way to its first stamp.`;
  return `My wallet met ${c.met} of ${c.total} proof-of-funds thresholds.`;
}

export function progressLine(c: CopyInput): string {
  if (c.nextName == null) return `Every threshold on the list, met.`;
  if (c.met === 0) return `First stamp: ${c.nextName}.`;
  return `Next: ${c.nextName}, ${c.progressPercent}% of the way.`;
}

/** Null means "omit the line" (unknown, or nothing gained). */
export function yearLine(c: CopyInput): string | null {
  if (c.yearGain == null || c.yearGain <= 0) return null;
  return `${c.yearGain} new destination${c.yearGain === 1 ? "" : "s"} in 2026.`;
}

/** Pre-filled X post. `pick` chooses the variant (0–2); callers pass a random int. */
export function xPost(c: CopyInput, link: string, pick: number): string {
  if (c.met === 0) {
    return `My wallet is ${c.progressPercent ?? 0}% of the way to its first stamp. 2027 has work to do. ${link}`;
  }
  const variants = [
    `My wallet met ${c.met} of ${c.total} visa proof-of-funds thresholds in 2026. Where could yours take you? ${link}`,
    c.nextCountry
      ? `Ran my wallet against ${word(c.total)} visa funds thresholds. ${c.met} of ${c.total}. Next stop: ${c.nextCountry}. ${link}`
      : null,
    `2026 wallet passport: ${c.met} stamp${c.met === 1 ? "" : "s"}. Check yours. ${link}`,
  ].filter((v): v is string => v != null);
  return variants[Math.abs(pick) % variants.length];
}

export const DISCLAIMER =
  "This is an unverified check of public wallet data against published funds thresholds. It is not a Statem financial statement, not immigration advice, and not a determination of visa eligibility. Each authority decides what evidence it accepts.";
