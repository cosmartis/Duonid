import "server-only";
import { db } from "./db";
import { exigerEcriture } from "./ecriture";
import { appendJournal } from "./journal";
import { ValidationError } from "./errors";
import type { Prisma } from "@/generated/prisma/client";
import { annulerEnvois, planifierEnvoiMessage } from "@/worker/envois";

/**
 * Réponse d'un parent à une demande (après vérification de son identité par l'appelant).
 * Jamais celui qui a proposé ; une seule réponse compte, même envoyée deux fois en même temps.
 */
export async function repondreCommeMembre(memberId: string, demandeId: string, accepte: boolean, via: "app" | "lien"): Promise<void> {
  const d = await db.planningDemande.findUnique({ where: { id: demandeId } });
  if (!d) throw new ValidationError("erreurs.lienInvalide");
  if (d.proposeeParId === memberId) throw new ValidationError("erreurs.reponsePropre");
  if (d.statut !== "PROPOSEE") throw new ValidationError("erreurs.dejaRepondu");
  await exigerEcriture(d.groupId);
  const statut = accepte ? "ACCEPTEE" : "REFUSEE";
  await db.$transaction(async (tx) => {
    const r = await tx.planningDemande.updateMany({
      where: { id: d.id, statut: "PROPOSEE" },
      data: { statut, reponduParId: memberId, reponduLe: new Date() },
    });
    if (r.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, d.groupId, memberId, accepte ? "planning.acceptee" : "planning.refusee", { demande: d.id, via });
    await annulerEnvois(tx, d.id);
  });
}

/** Nouveau contact de l'autre parent : tous ses anciens liens sont annulés, les envois prévus aussi. */
export async function annulerLiensDuMembre(memberId: string): Promise<void> {
  await db.reponseLien.updateMany({ where: { memberId, revokedAt: null }, data: { revokedAt: new Date() } });
  await db.envoi.updateMany({ where: { memberId, envoyeLe: null, annuleLe: null }, data: { annuleLe: new Date() } });
  await db.appareilReconnu.deleteMany({ where: { memberId } });
}

/** Envoie un message d'information à l'autre parent (affiché dans l'appli, e-mail si l'adresse est connue). */
export async function messageAuAutre(
  tx: Prisma.TransactionClient,
  groupId: string,
  auteurId: string,
  type: string,
  payload: Prisma.InputJsonObject,
  urgent = false,
) {
  const m = await tx.message.create({ data: { groupId, auteurId, type, payload } });
  const autre = await tx.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: auteurId } } });
  if (autre) await planifierEnvoiMessage(tx, m.id, autre.id, urgent);
  return m;
}
