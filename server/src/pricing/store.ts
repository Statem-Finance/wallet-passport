// Durable cache for values that are fixed forever once fetched (prices and FX
// at the cut-off and at 1 January). A definite "no price" (null) is cached
// too; a thrown error is not, so transient failures retry next time.
import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();
const memory = new Map<string, Promise<unknown>>();

export function remember<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  let p = memory.get(key) as Promise<T | null> | undefined;
  if (!p) {
    p = (async () => {
      const row = await prisma.priceCache.findUnique({ where: { key } }).catch(() => null);
      if (row) return (row.value as { v: T | null }).v;
      const v = await load();
      await prisma.priceCache
        .upsert({ where: { key }, create: { key, value: { v } as Prisma.InputJsonValue }, update: {} })
        .catch(() => undefined);
      return v;
    })();
    p.catch(() => memory.delete(key));
    memory.set(key, p);
  }
  return p;
}
