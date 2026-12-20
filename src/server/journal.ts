import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Types d'événements du journal . */
export type JournalType =
  | "groupe.cree"
  | "parent.invite"
  | "parent.prenom_saisi"
  | "parent.contact_modifie"
  | "parent.rejoint"
  | "enfant.ajoute"
  | "enfant.renomme"
  | "enfant.archive"
  | "proche.invite"
  | "proche.retire"
  | "planning.demande"
  | "planning.acceptee"
  | "planning.refusee"
  | "planning.annulee"
  | "groupe.region_scolaire"
  | "planning.relance"
  | "planning.lien_partage"
  | "parent.email_verifie"
  | "activite.ajoutee"
  | "activite.retiree"
  | "devoir.ajoute"
  | "devoir.fait"
  | "devoir.rouvert"
  | "info.modifiee"
  | "message.envoye"
  | "depense.proposee"
  | "depense.acceptee"
  | "depense.refusee"
  | "depense.annulee"
  | "depense.mensuelle_arretee"
  | "depense.occurrence"
  | "remboursement.note"
  | "remboursement.paye"
  | "agenda.lien"
  | "agenda.coupe"
  | "remboursement.confirme"
  | "remboursement.conteste"
  | "abonnement.partage_propose"
  | "abonnement.passage_annuel"
  | "abonnement.reprise_famille"
  | "abonnement.arret_demande"
  | "abonnement.repris"
  | "position.partagee"
  | "position.arretee"
  | "vacances.ajoutees"
  | "vacances.importees";

/** Ajoute une ligne au journal. Il n'existe aucune fonction pour en modifier ou en effacer une. */
export async function appendJournal(
  tx: Prisma.TransactionClient,
  groupId: string,
  actorId: string | null,
  type: JournalType,
  payload: Prisma.InputJsonObject,
): Promise<void> {
  await tx.journalEntry.create({ data: { groupId, actorId, type, payload } });
}
