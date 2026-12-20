import "server-only";
import { db } from "./db";
import { requireMember } from "./access";
import { exigerEcriture } from "./ecriture";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import { appendJournal } from "./journal";
import { messageAuAutre } from "./demandes-interne";
import { env } from "./env";
import { getArgent } from "./argent";
import type { SessionUser } from "./auth";
import { fonctionActive, paiementParentsPossible } from "@/lib/pays";
import { civilDateInZone } from "@/lib/dates";
import { paiementParentsDepuisEnv, type EvenementConnect, type PaiementParents } from "@/lib/paiement-parents";

/**
 * Paiement du solde entre parents (interrupteur PAIEMENT_PARENTS), par Stripe Connect.
 * L'argent va directement sur le compte du parent qui reçoit. Ailleurs, le remboursement reste noté à la main.
 */

let fournisseur: PaiementParents | null = null;
export async function getPaiementParentsFournisseur() {
  return getFournisseur();
}
async function getFournisseur() {
  fournisseur ??= await paiementParentsDepuisEnv();
  return fournisseur;
}
/** Pour les tests : remplacer le fournisseur. */
export function setPaiementParents(p: PaiementParents | null): void {
  fournisseur = p;
}

async function contexte(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  const autre = await db.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: me.id } } });
  const [moi, lui] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: actor!.id }, select: { countryCode: true, email: true } }),
    autre?.userId ? db.user.findUnique({ where: { id: autre.userId }, select: { countryCode: true } }) : null,
  ]);
  const disponible = fonctionActive("PAIEMENT_PARENTS", g.countryCode) && Boolean(autre?.userId) && paiementParentsPossible(moi.countryCode, lui?.countryCode, g.currency);
  return { me, g, autre, moi, disponible };
}

/** Ce que voit un parent dans Argent : possible ou non, son compte, celui de l'autre (prêt ou non), ce qu'il doit. */
export async function getPaiementParents(actor: SessionUser | null, groupId: string) {
  const { me, autre, disponible } = await contexte(actor, groupId);
  if (!disponible) return { disponible: false as const };
  const [monCompte, compteAutre, argent, enAttente] = await Promise.all([
    db.compteReception.findUnique({ where: { userId: actor!.id } }),
    autre?.userId ? db.compteReception.findUnique({ where: { userId: autre.userId } }) : null,
    getArgent(actor, groupId),
    db.paiementParent.findFirst({ where: { groupId, deId: me.id, statut: "EN_ATTENTE" }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    disponible: true as const,
    monCompte: monCompte ? { pret: monCompte.pret } : null,
    autrePeutRecevoir: Boolean(compteAutre?.pret),
    jeDois: argent.solde.jeDois ? argent.solde.montant : 0,
    devise: argent.devise,
    enAttente: enAttente ? { id: enAttente.id, montant: enAttente.montant } : null,
  };
}

/** Ouvre (ou reprend) l'inscription du parent chez le fournisseur, avec vérification d'identité. */
export async function ouvrirCompteReception(actor: SessionUser | null, groupId: string): Promise<string> {
  const { moi, disponible } = await contexte(actor, groupId);
  if (!disponible || !moi.countryCode) throw new NotFoundError();
  const p = await getFournisseur();
  let c = await db.compteReception.findUnique({ where: { userId: actor!.id } });
  if (!c) {
    const { compteId } = await p.creerCompte({ pays: moi.countryCode, email: moi.email });
    c = await db.compteReception.create({ data: { userId: actor!.id, fournisseur: p.nom, fournisseurId: compteId, pays: moi.countryCode } });
  }
  const retour = `${env.appUrl}/argent?${new URLSearchParams({ g: groupId, compte: "retour" }).toString()}`;
  return p.lienInscription(c.fournisseurId, retour, retour);
}

/** Au retour de l'inscription : relit l'état du compte chez le fournisseur. */
export async function actualiserCompteReception(actor: SessionUser | null): Promise<boolean> {
  if (!actor) throw new UnauthenticatedError();
  const c = await db.compteReception.findUnique({ where: { userId: actor.id } });
  if (!c) return false;
  const pret = await (await getFournisseur()).compteEstPret(c.fournisseurId);
  if (pret !== c.pret) await db.compteReception.update({ where: { id: c.id }, data: { pret } });
  return pret;
}

/** Paie son solde à l'autre parent. Le montant exact est montré et accepté avant : s'il a changé, rien ne part. */
export async function payerSolde(actor: SessionUser | null, groupId: string, montantAccepte: number): Promise<string> {
  const { me, g, autre, disponible } = await contexte(actor, groupId);
  if (!disponible || !autre?.userId) throw new NotFoundError();
  await exigerEcriture(groupId);
  const a = await getArgent(actor, groupId);
  if (!a.solde.jeDois || a.solde.montant <= 0) throw new ValidationError("erreurs.paiementParents.rienADevoir");
  if (a.solde.montant !== montantAccepte) throw new ValidationError("erreurs.montantChange");
  const compte = await db.compteReception.findUnique({ where: { userId: autre.userId } });
  if (!compte?.pret) throw new ValidationError("erreurs.paiementParents.compteAutre");
  const p = await getFournisseur();
  const pp = await db.paiementParent.create({ data: { groupId, deId: me.id, aId: autre.id, montant: a.solde.montant, devise: g.currency } });
  const o = await p.ouvrirPaiement({
    compteId: compte.fournisseurId,
    montant: pp.montant,
    devise: pp.devise,
    libelle: `${env.appName}`,
    paiementParentId: pp.id,
    retourUrl: `${env.appUrl}/argent?${new URLSearchParams({ g: groupId }).toString()}`,
  });
  if (o.fournisseurId) await db.paiementParent.update({ where: { id: pp.id }, data: { fournisseurId: o.fournisseurId } });
  return o.url;
}

/** Version factice : le parent qui paie confirme le paiement sur une page de test. */
export async function confirmerPaiementFactice(actor: SessionUser | null, paiementParentId: string): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const pp = await db.paiementParent.findUnique({ where: { id: paiementParentId } });
  if (!pp) throw new NotFoundError();
  const me = await requireMember(actor, pp.groupId, "famille.gerer");
  if (pp.deId !== me.id || (await getFournisseur()).nom !== "factice") throw new NotFoundError();
  await traiterEvenementConnect({ id: `factice-${pp.id}`, type: "paye", paiementParentId: pp.id, fournisseurId: `factice-${pp.id}` });
}

/**
 * Événement du fournisseur, vérifié. Un événement reçu deux fois n'a qu'un effet.
 * Paiement reçu : un remboursement accepté est ajouté, le solde se recalcule depuis le journal.
 */
export async function traiterEvenementConnect(e: EvenementConnect): Promise<boolean> {
  if (e.type === "ignore") return false;
  return db.$transaction(async (tx) => {
    if (await tx.evenementPaiement.findUnique({ where: { id: e.id } })) return false;
    await tx.evenementPaiement.create({ data: { id: e.id, type: `connect.${e.type}` } });
    if (e.type === "compte") {
      const r = await tx.compteReception.updateMany({ where: { fournisseurId: e.compteId }, data: { pret: e.pret } });
      return r.count > 0;
    }
    const pp = await tx.paiementParent.findUnique({ where: { id: e.paiementParentId } });
    if (!pp) return false;
    if (e.type === "echoue") {
      await tx.paiementParent.updateMany({ where: { id: pp.id, statut: "EN_ATTENTE" }, data: { statut: "ECHOUE" } });
      return true;
    }
    const pris = await tx.paiementParent.updateMany({ where: { id: pp.id, statut: { not: "PAYE" } }, data: { statut: "PAYE", payeLe: new Date() } });
    if (!pris.count) return false;
    const g = await tx.coparentGroup.findUniqueOrThrow({ where: { id: pp.groupId } });
    const r = await tx.remboursement.create({
      data: { groupId: pp.groupId, deId: pp.deId, aId: pp.aId, montant: pp.montant, devise: pp.devise, date: civilDateInZone(new Date(), g.timeZone), statut: "ACCEPTEE", reponduLe: new Date() },
    });
    await tx.paiementParent.update({ where: { id: pp.id }, data: { remboursementId: r.id } });
    await appendJournal(tx, pp.groupId, pp.deId, "remboursement.paye", { remboursement: r.id, paiement: pp.id, montant: pp.montant, devise: pp.devise });
    await messageAuAutre(tx, pp.groupId, pp.deId, "paiementRecu", { montant: pp.montant, devise: pp.devise });
    return true;
  });
}
