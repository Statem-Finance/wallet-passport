// Upsert the version 1 ladder. Safe to re-run: it overwrites seed fields but
// never re-activates a row someone switched off, and never downgrades a row
// already marked "official".
import { PrismaClient } from "@prisma/client";
import { PROGRAMMES } from "../src/wrap/programmes";

const prisma = new PrismaClient();

async function main() {
  for (const p of PROGRAMMES) {
    const data = { ...p, verifiedDate: new Date(p.verifiedDate) };
    const existing = await prisma.programme.findUnique({ where: { id: p.id } });
    if (existing?.sourceKind === "official") {
      console.log(`[Statem] seed: ${p.id} already verified against the official page, left alone`);
      continue;
    }
    await prisma.programme.upsert({ where: { id: p.id }, create: data, update: data });
  }
  console.log(`[Statem] seed: ${PROGRAMMES.length} programmes`);
}

main().finally(() => prisma.$disconnect());
