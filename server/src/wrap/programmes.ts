// Version 1 ladder (spec: docs/feature/pyle/where-does-your-wallet-take-you/spec.md).
// This is SEED data: the live list is the `programme` table. Rows marked
// "official" were read on a government, embassy or EU Official Journal page on
// the verified date. Germany is still "secondary": its government sites refuse
// automated reads, so a person must check the EUR 45 figure there.
// Existing databases get the same change from migration 20261213090000.
// The four Schengen rows use an assumed 14-day trip.
export interface ProgrammeSeed {
  id: string;
  country: string;
  name: string;
  stampLabel: string;
  currency: string;
  thresholdAmount: number;
  publishedRule: string;
  basisNote: string;
  sourceUrl: string;
  sourceName: string;
  verifiedDate: string;
  sourceKind: "official" | "secondary";
}

const VISAVERGE = "https://www.visaverge.com/schengen/schengen-visa-bank-balance-needed-by-country-2026/";

export const PROGRAMMES: ProgrammeSeed[] = [
  { id: "de-schengen", country: "Germany", name: "Germany, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 630, publishedRule: "EUR 45 per day", basisNote: "14-day trip: EUR 630", sourceUrl: VISAVERGE, sourceName: "VisaVerge", verifiedDate: "2026-12-02", sourceKind: "secondary" },
  { id: "nl-schengen", country: "Netherlands", name: "Netherlands, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 770, publishedRule: "EUR 55 per day", basisNote: "14-day trip: EUR 770", sourceUrl: "https://www.netherlandsworldwide.nl/visa-the-netherlands/sponsor-invite-short-stay", sourceName: "Government of the Netherlands", verifiedDate: "2026-12-13", sourceKind: "official" },
  { id: "fr-schengen", country: "France", name: "France, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 1680, publishedRule: "EUR 120 per day without prepaid accommodation", basisNote: "14-day trip: EUR 1,680", sourceUrl: "https://www.service-public.gouv.fr/particuliers/vosdroits/F21921?lang=en", sourceName: "Service-Public.gouv.fr", verifiedDate: "2026-12-13", sourceKind: "official" },
  { id: "es-schengen", country: "Spain", name: "Spain, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 1709.4, publishedRule: "EUR 122.10 per day, floor of EUR 1,098.90", basisNote: "14-day trip: EUR 1,709.40", sourceUrl: "https://eur-lex.europa.eu/eli/C/2026/2444/oj/eng", sourceName: "EU Official Journal", verifiedDate: "2026-12-13", sourceKind: "official" },
  { id: "uk-student", country: "United Kingdom", name: "UK Student, living costs", stampLabel: "Student · living costs", currency: "GBP", thresholdAmount: 10827, publishedRule: "GBP 1,203 per month outside London, up to 9 months", basisNote: "GBP 10,827, tuition excluded", sourceUrl: "https://www.gov.uk/student-visa/money", sourceName: "GOV.UK", verifiedDate: "2026-12-13", sourceKind: "official" },
  { id: "th-dtv", country: "Thailand", name: "Thailand DTV", stampLabel: "DTV", currency: "THB", thresholdAmount: 500000, publishedRule: "THB 500,000 in savings", basisNote: "THB 500,000", sourceUrl: "https://washingtondc.thaiembassy.org/en/page/dtv-visa", sourceName: "Royal Thai Embassy, Washington", verifiedDate: "2026-12-13", sourceKind: "official" },
  { id: "ca-study", country: "Canada", name: "Canada study permit, living costs", stampLabel: "Study · living costs", currency: "CAD", thresholdAmount: 23448, publishedRule: "CAD 23,448 for a single applicant outside Quebec", basisNote: "CAD 23,448, tuition and travel excluded", sourceUrl: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html", sourceName: "Canada.ca", verifiedDate: "2026-12-13", sourceKind: "official" },
];

/** Cheapest-first, the order the card uses. */
export function ladderOrder<T extends { id: string }>(list: T[]): T[] {
  const idx = (id: string) => {
    const i = PROGRAMMES.findIndex((p) => p.id === id);
    return i < 0 ? 999 : i;
  };
  return [...list].sort((a, b) => idx(a.id) - idx(b.id));
}
