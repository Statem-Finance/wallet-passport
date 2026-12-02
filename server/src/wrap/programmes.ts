// Version 1 ladder (spec: docs/feature/pyle/where-does-your-wallet-take-you/spec.md).
// This is SEED data: the live list is the `programme` table. Every row was read
// from a SECONDARY source on 2 December 2026 and must be re-checked against the
// official government page before launch (then set sourceKind to "official").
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
}

const SCHENGEN = "https://www.visaverge.com/schengen/schengen-visa-bank-balance-needed-by-country-2026/";

export const PROGRAMMES: ProgrammeSeed[] = [
  { id: "de-schengen", country: "Germany", name: "Germany, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 630, publishedRule: "EUR 45 per day", basisNote: "14-day trip: EUR 630", sourceUrl: SCHENGEN, sourceName: "VisaVerge", verifiedDate: "2026-12-02" },
  { id: "nl-schengen", country: "Netherlands", name: "Netherlands, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 770, publishedRule: "EUR 55 per day", basisNote: "14-day trip: EUR 770", sourceUrl: SCHENGEN, sourceName: "VisaVerge", verifiedDate: "2026-12-02" },
  { id: "fr-schengen", country: "France", name: "France, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 1680, publishedRule: "EUR 120 per day without prepaid accommodation", basisNote: "14-day trip: EUR 1,680", sourceUrl: SCHENGEN, sourceName: "VisaVerge", verifiedDate: "2026-12-02" },
  { id: "es-schengen", country: "Spain", name: "Spain, short stay", stampLabel: "Short stay", currency: "EUR", thresholdAmount: 1709.4, publishedRule: "EUR 122.10 per day, floor of EUR 1,098.90", basisNote: "14-day trip: EUR 1,709.40", sourceUrl: SCHENGEN, sourceName: "VisaVerge", verifiedDate: "2026-12-02" },
  { id: "uk-student", country: "United Kingdom", name: "UK Student, living costs", stampLabel: "Student · living costs", currency: "GBP", thresholdAmount: 10827, publishedRule: "GBP 1,203 per month outside London, up to 9 months", basisNote: "GBP 10,827, tuition excluded", sourceUrl: "https://www.otssolicitors.co.uk/news/student-visa-maintenance-funds-increase-from-30-november-2026/", sourceName: "OTS Solicitors", verifiedDate: "2026-12-02" },
  { id: "th-dtv", country: "Thailand", name: "Thailand DTV", stampLabel: "DTV", currency: "THB", thresholdAmount: 500000, publishedRule: "THB 500,000 in savings", basisNote: "THB 500,000", sourceUrl: "https://thethaiger.com/visas/dtv/", sourceName: "The Thaiger", verifiedDate: "2026-12-02" },
  { id: "ca-study", country: "Canada", name: "Canada study permit, living costs", stampLabel: "Study · living costs", currency: "CAD", thresholdAmount: 23448, publishedRule: "CAD 23,448 for a single applicant outside Quebec", basisNote: "CAD 23,448, tuition and travel excluded", sourceUrl: "https://www.sfu.ca/students/isap/news/newsletters/new-financial-requirements-for-study-permit-application--effecti.html", sourceName: "SFU", verifiedDate: "2026-12-02" },
];
