-- Six thresholds re-read on official pages on 13 December 2026; amounts unchanged.
-- Only rows still marked secondary with the same amount are touched, so a
-- correction made by hand in the database is kept. No-op on an empty database.
UPDATE "programme" SET "source_url" = 'https://www.netherlandsworldwide.nl/visa-the-netherlands/sponsor-invite-short-stay', "source_name" = 'Government of the Netherlands', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'nl-schengen' AND "source_kind" = 'secondary' AND "threshold_amount" = 770;
UPDATE "programme" SET "source_url" = 'https://www.service-public.gouv.fr/particuliers/vosdroits/F21921?lang=en', "source_name" = 'Service-Public.gouv.fr', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'fr-schengen' AND "source_kind" = 'secondary' AND "threshold_amount" = 1680;
UPDATE "programme" SET "source_url" = 'https://eur-lex.europa.eu/eli/C/2026/2444/oj/eng', "source_name" = 'EU Official Journal', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'es-schengen' AND "source_kind" = 'secondary' AND "threshold_amount" = 1709.4;
UPDATE "programme" SET "source_url" = 'https://www.gov.uk/student-visa/money', "source_name" = 'GOV.UK', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'uk-student' AND "source_kind" = 'secondary' AND "threshold_amount" = 10827;
UPDATE "programme" SET "source_url" = 'https://washingtondc.thaiembassy.org/en/page/dtv-visa', "source_name" = 'Royal Thai Embassy, Washington', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'th-dtv' AND "source_kind" = 'secondary' AND "threshold_amount" = 500000;
UPDATE "programme" SET "source_url" = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html', "source_name" = 'Canada.ca', "verified_date" = '2026-12-13', "source_kind" = 'official'
  WHERE "id" = 'ca-study' AND "source_kind" = 'secondary' AND "threshold_amount" = 23448;
