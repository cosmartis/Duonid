/**
 * Affiliation (interrupteur AFFILIATION) : calculs partagés par le serveur web et le worker.
 * - Commission sur le hors taxes réellement encaissé, au taux fixé le jour du rattachement.
 * - Dernier lien d'affilié suivi dans les 30 jours avant le premier paiement ; rattachement définitif.
 * - Payable 30 jours après le paiement ; un remboursement l'annule, ou la retire du versement suivant.
 * Aucune donnée personnelle des familles n'est exposée à l'affilié.
 */
import type { PrismaClient, Prisma } from "../../generated/prisma/client";
import regles from "../../../config/affiliation.json";
import { fonctionActive } from "../pays";

type Db = PrismaClient | Prisma.TransactionClient;
const JOUR = 24 * 3600 * 1000;

export const REGLES = regles as {
  tauxBp: number;
  dureeMois: number | null;
  attributionJours: number;
  validationJours: number;
  seuilVersement: Record<string, number>;
  conditionsVersion: string;
};

/** Commission arrondie à la plus petite unité (moitié vers le haut), sur des entiers. */
export function calculCommission(baseHT: number, tauxBp: number): number {
  if (!Number.isInteger(baseHT) || !Number.isInteger(tauxBp)) throw new Error("Montants entiers attendus");
  const signe = baseHT < 0 ? -1 : 1;
  return signe * Math.floor((Math.abs(baseHT) * tauxBp + 5000) / 10000);
}

function ajouterMois(d: Date, n: number): Date {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
}

/** Rattachement de l'abonné qui paie, ou de son coparent pour un abonnement partagé. */
async function attribution(db: Db, p: { id: string; abonnementId: string; montant: number }, now: Date) {
  const a = await db.abonnement.findUniqueOrThrow({ where: { id: p.abonnementId } });
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: a.groupId }, select: { countryCode: true } });
  if (!fonctionActive("AFFILIATION", g.countryCode)) return null;
  const membre = await db.groupMember.findUniqueOrThrow({ where: { id: a.memberId } });
  if (!membre.userId) return null;
  const userId = membre.userId;
  const existant = await db.abonneAffilie.findUnique({ where: { userId } });
  if (existant) return existant;
  if (a.formule === "PARENT_MENSUEL") {
    // Partage à deux : même affilié pour les deux moitiés.
    const autre = await db.groupMember.findFirst({ where: { groupId: a.groupId, role: "PARENT", id: { not: membre.id }, userId: { not: null } } });
    const duCoparent = autre?.userId ? await db.abonneAffilie.findUnique({ where: { userId: autre.userId } }) : null;
    if (duCoparent) return duCoparent;
  }
  if (p.montant <= 0) return null;
  // Seul le premier paiement réel peut rattacher.
  const mesMembres = (await db.groupMember.findMany({ where: { userId }, select: { id: true } })).map((m) => m.id);
  const avant = await db.paiementAbonnement.count({
    where: { montant: { gt: 0 }, abonnement: { memberId: { in: mesMembres } }, id: { not: p.id } },
  });
  if (avant > 0) return null;
  const visite = await db.visiteAffilie.findUnique({ where: { userId } });
  if (!visite || visite.le.getTime() < now.getTime() - REGLES.attributionJours * JOUR) return null;
  const affilie = await db.affilie.findUnique({ where: { id: visite.affilieId } });
  if (!affilie || affilie.statut !== "VALIDE") return null;
  // Se recommander soi-même ou sa propre famille : aucune commission.
  if (affilie.userId === userId) return null;
  const familleDeLAffilie = await db.groupMember.findFirst({ where: { groupId: a.groupId, userId: affilie.userId } });
  if (familleDeLAffilie) return null;
  const memeIp = Boolean(affilie.ipHash && visite.ipHash && affilie.ipHash === visite.ipHash);
  return db.abonneAffilie.create({
    data: {
      userId,
      affilieId: affilie.id,
      tauxBp: affilie.tauxBp ?? REGLES.tauxBp,
      dureeMois: affilie.dureeMois ?? REGLES.dureeMois,
      bloque: memeIp,
      raison: memeIp ? "meme_ip" : null,
      rattacheLe: now,
    },
  });
}

/** Après un paiement encaissé : commission due à l'affilié, s'il y en a un. Rejouable sans double effet. */
export async function commissionPaiement(db: Db, paiementId: string, now = new Date()): Promise<boolean> {
  if (await db.commissionAffilie.findUnique({ where: { cle: paiementId } })) return false;
  const p = await db.paiementAbonnement.findUniqueOrThrow({ where: { id: paiementId } });
  if (p.montant <= 0) {
    await attribution(db, p, now);
    return false;
  }
  const att = await attribution(db, p, now);
  if (!att || att.bloque) return false;
  const affilie = await db.affilie.findUnique({ where: { id: att.affilieId } });
  if (!affilie || affilie.statut !== "VALIDE") return false;
  if (att.dureeMois !== null && now > ajouterMois(att.rattacheLe, att.dureeMois)) return false;
  const baseHT = p.montant - p.taxe;
  const montant = calculCommission(baseHT, att.tauxBp);
  if (montant <= 0) return false;
  await db.commissionAffilie.create({
    data: { cle: p.id, affilieId: affilie.id, paiementId: p.id, baseHT, devise: p.devise, tauxBp: att.tauxBp, montant, payableLe: new Date(now.getTime() + REGLES.validationJours * JOUR) },
  });
  return true;
}

/** Remboursement ou contestation : la commission est annulée, ou retirée du versement suivant si elle est déjà versée. */
export async function corrigerCommission(db: Db, paiementId: string, r: { reference: string; montant: number }, now = new Date()): Promise<void> {
  const c = await db.commissionAffilie.findUnique({ where: { cle: paiementId } });
  if (!c) return;
  const p = await db.paiementAbonnement.findUniqueOrThrow({ where: { id: paiementId } });
  const total = r.montant >= p.montant;
  if (total && (c.statut === "EN_ATTENTE" || (c.statut === "PAYABLE" && !c.versementId))) {
    await db.commissionAffilie.update({ where: { id: c.id }, data: { statut: "ANNULEE", raison: "remboursement" } });
    return;
  }
  if (c.statut === "ANNULEE") return;
  const cle = `${paiementId}:${r.reference}`;
  if (await db.commissionAffilie.findUnique({ where: { cle } })) return;
  // Part remboursée de la commission, arrondie à l'unité.
  const retrait = total ? c.montant : Math.floor((c.montant * r.montant + Math.floor(p.montant / 2)) / p.montant);
  if (retrait <= 0) return;
  await db.commissionAffilie.create({
    data: { cle, affilieId: c.affilieId, paiementId, correctionDe: c.id, baseHT: 0, devise: c.devise, tauxBp: c.tauxBp, montant: -retrait, statut: "PAYABLE", payableLe: now, raison: "remboursement" },
  });
}

/** Chaque jour : les commissions de plus de 30 jours deviennent payables. */
export async function rendrePayables(db: Db, now = new Date()): Promise<number> {
  const r = await db.commissionAffilie.updateMany({ where: { statut: "EN_ATTENTE", payableLe: { lte: now } }, data: { statut: "PAYABLE" } });
  return r.count;
}

/**
 * Prépare les versements du mois : par affilié et par devise, total des commissions payables
 * (corrections comprises), si le seuil est atteint. Rejouable : un seul versement par mois et par devise.
 */
export async function preparerVersements(db: PrismaClient, mois: string): Promise<number> {
  const lignes = await db.commissionAffilie.groupBy({ by: ["affilieId", "devise"], where: { statut: "PAYABLE", versementId: null }, _sum: { montant: true } });
  let n = 0;
  for (const l of lignes) {
    const seuil = REGLES.seuilVersement[l.devise];
    const total = l._sum.montant ?? 0;
    if (seuil === undefined || total < seuil) continue;
    const affilie = await db.affilie.findUnique({ where: { id: l.affilieId } });
    if (!affilie || affilie.statut !== "VALIDE" || !affilie.paiementChiffre) continue;
    await db.$transaction(async (tx) => {
      if (await tx.versementAffilie.findUnique({ where: { affilieId_mois_devise: { affilieId: l.affilieId, mois, devise: l.devise } } })) return;
      const v = await tx.versementAffilie.create({ data: { affilieId: l.affilieId, mois, devise: l.devise, montant: 0 } });
      const r = await tx.commissionAffilie.updateMany({ where: { affilieId: l.affilieId, devise: l.devise, statut: "PAYABLE", versementId: null }, data: { versementId: v.id } });
      const somme = await tx.commissionAffilie.aggregate({ where: { versementId: v.id }, _sum: { montant: true } });
      await tx.versementAffilie.update({ where: { id: v.id }, data: { montant: somme._sum.montant ?? 0 } });
      if (r.count) n++;
    });
  }
  return n;
}

export async function marquerVersementPaye(db: PrismaClient, versementId: string, reference: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    const v = await tx.versementAffilie.findUniqueOrThrow({ where: { id: versementId } });
    if (v.payeLe) return;
    await tx.versementAffilie.update({ where: { id: v.id }, data: { payeLe: now, reference } });
    await tx.commissionAffilie.updateMany({ where: { versementId: v.id }, data: { statut: "VERSEE" } });
  });
}
