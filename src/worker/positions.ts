/** Efface les positions expirées (1 heure) ou abandonnées (page fermée depuis plus de 2 minutes). */
import type { PrismaClient } from "../generated/prisma/client";

export async function effacerPositions(db: PrismaClient, now = new Date()): Promise<number> {
  const r = await db.positionPartagee.deleteMany({
    where: { OR: [{ finLe: { lte: now } }, { majLe: { lt: new Date(now.getTime() - 2 * 60 * 1000) } }] },
  });
  return r.count;
}
