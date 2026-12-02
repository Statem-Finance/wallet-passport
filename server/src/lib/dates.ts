// The two instants the wrap is measured at. Fixed for the 2026 edition; the
// cut-off is printed on every card.
export const CUTOFF = new Date("2026-11-30T23:59:59Z");
export const YEAR_START = new Date("2026-01-01T00:00:00Z");

/** "30 NOV 2026" — the form printed in the card footer. */
export function cardDate(d: Date): string {
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "2 December 2026" — the form used in page copy. */
export function longDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export const unix = (d: Date): number => Math.floor(d.getTime() / 1000);
