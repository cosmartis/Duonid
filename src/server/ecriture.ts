import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { LectureSeuleError } from "./errors";
import { etatAcces } from "@/lib/abonnement";

/**
 * Sans abonnement ni essai, le groupe passe en lecture seule pour les deux parents :
 * on peut tout lire, exporter, annuler, arrêter, retirer un accès ; on ne crée plus rien
 * et on ne répond plus aux demandes. L'arrêt de l'abonnement ne coupe jamais l'accès aux données.
 */
export async function exigerEcriture(groupId: string, tx: Prisma.TransactionClient | typeof db = db): Promise<void> {
  const g = await tx.coparentGroup.findUnique({ where: { id: groupId }, select: { essaiFin: true } });
  if (!g) return;
  const abos = await tx.abonnement.findMany({ where: { groupId, statut: { in: ["ACTIF", "PROGRAMME"] } } });
  if (etatAcces(abos, g.essaiFin, new Date()) === "lecture") throw new LectureSeuleError();
}
