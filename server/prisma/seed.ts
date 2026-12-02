// `npm run db:seed`: re-apply the seed list (see src/seed.ts for the rules).
import { PrismaClient } from "@prisma/client";
import { upsertProgrammes } from "../src/seed";

const prisma = new PrismaClient();
upsertProgrammes(prisma)
  .then(() => console.log("[Statem] seed: programmes upserted"))
  .finally(() => prisma.$disconnect());
