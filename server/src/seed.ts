// Programme seeding, compiled into the image so production needs no tsx.
import type { PrismaClient } from "@prisma/client";
import { PROGRAMMES } from "./wrap/programmes";

const rows = () => PROGRAMMES.map((p) => ({ ...p, verifiedDate: new Date(p.verifiedDate) }));

/**
 * Boot-time: insert any programme row that does not exist yet, touch nothing
 * else. Corrections made in the database (thresholds, sources, `official`
 * flags, deactivations) survive every deploy.
 */
export async function insertMissingProgrammes(prisma: PrismaClient): Promise<number> {
  const { count } = await prisma.programme.createMany({ data: rows(), skipDuplicates: true });
  return count;
}

/**
 * Dev / explicit re-seed: overwrite seed fields, but never a row already marked
 * "official" and never re-activate a row someone switched off.
 */
export async function upsertProgrammes(prisma: PrismaClient): Promise<void> {
  for (const data of rows()) {
    const existing = await prisma.programme.findUnique({ where: { id: data.id } });
    if (existing?.sourceKind === "official") continue;
    const { active: _keep, ...update } = { ...data, active: existing?.active ?? true };
    await prisma.programme.upsert({ where: { id: data.id }, create: data, update });
  }
}
