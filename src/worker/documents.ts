/**
 * Documents : effacement réel 30 jours après la mise à la corbeille (fichier et clé détruits,
 * donc illisible aussi dans les sauvegardes), et rappels d'expiration des pièces d'identité partagées.
 */
import type { PrismaClient, Prisma } from "../generated/prisma/client";
import type { Stockage } from "../lib/stockage";
import { civilDateInZone, parseCivil, toEpochDay } from "../lib/dates";
import { planifierEnvoiMessage } from "./envois";

type Db = PrismaClient | Prisma.TransactionClient;
export const CORBEILLE_MS = 30 * 24 * 3600 * 1000;

export async function effacerDocuments(db: PrismaClient, stockage: Stockage, now = new Date()): Promise<number> {
  const docs = await db.document.findMany({ where: { supprimeLe: { lt: new Date(now.getTime() - CORBEILLE_MS) }, effaceLe: null } });
  for (const d of docs) {
    if (d.cleStockage) await stockage.delete(d.cleStockage);
    await db.document.update({ where: { id: d.id }, data: { cleStockage: null, cleChiffree: null, titre: "", expireLe: null, effaceLe: now } });
    await db.documentEvenement.create({ data: { documentId: d.id, memberId: null, action: "efface" } });
  }
  return docs.length;
}

/** Date simple décalée de n mois (fin de mois respectée). */
export function moisAvant(d: string, n: number): string {
  const { y, m, day } = parseCivil(d);
  const total = y * 12 + (m - 1) - n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const fin = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-${String(Math.min(day, fin)).padStart(2, "0")}`;
}

/** Rappel aux deux parents 3 mois puis 1 mois avant l'expiration d'une carte d'identité ou d'un passeport partagé. */
export async function rappelsExpiration(db: PrismaClient, now = new Date()): Promise<number> {
  const docs = await db.document.findMany({
    where: { type: { in: ["cni", "passeport"] }, visibilite: "PARTAGE", supprimeLe: null, effaceLe: null, expireLe: { not: null }, rappel1mLe: null },
  });
  let n = 0;
  for (const d of docs) {
    const g = await db.coparentGroup.findUnique({ where: { id: d.groupId }, select: { timeZone: true } });
    if (!g || !d.expireLe) continue;
    const today = toEpochDay(civilDateInZone(now, g.timeZone));
    if (today > toEpochDay(d.expireLe)) continue;
    const un = today >= toEpochDay(moisAvant(d.expireLe, 1));
    const trois = !d.rappel3mLe && today >= toEpochDay(moisAvant(d.expireLe, 3));
    if (!un && !trois) continue;
    await db.$transaction(async (tx) => {
      const pris = await tx.document.updateMany({
        where: { id: d.id, ...(un ? { rappel1mLe: null } : { rappel3mLe: null }) },
        data: un ? { rappel1mLe: now, rappel3mLe: d.rappel3mLe ?? now } : { rappel3mLe: now },
      });
      if (!pris.count) return;
      await envoyerRappel(tx, d, un ? 1 : 3);
      n++;
    });
  }
  return n;
}

async function envoyerRappel(db: Db, d: { id: string; groupId: string; proprietaireId: string; type: string; childId: string | null; expireLe: string | null }, mois: number) {
  const enfant = d.childId ? ((await db.child.findUnique({ where: { id: d.childId } }))?.displayName ?? null) : null;
  const m = await db.message.create({
    data: { groupId: d.groupId, auteurId: d.proprietaireId, type: "documentExpire", payload: { type: d.type, enfant, le: d.expireLe, mois } },
  });
  const parents = await db.groupMember.findMany({ where: { groupId: d.groupId, role: "PARENT", removedAt: null } });
  for (const p of parents) await planifierEnvoiMessage(db, m.id, p.id, false);
}
