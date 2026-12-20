import "server-only";
import { db } from "./db";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import type { Abonnement, FormuleAbonnement } from "@/generated/prisma/client";
import { getPays } from "@/lib/pays";
import { ajouterPeriode, paiementDepuisEnv, type Paiement } from "@/lib/paiement";
import { estActif, etatAcces, intervalleDe, messageAbonnement, prixComparaison, traiterEvenement } from "@/lib/abonnement";
import { randomToken } from "./crypto";
import { env } from "./env";

/**
 * Abonnement d'un groupe (section 7). Seuls les parents y ont accès.
 * L'autre parent garde tout l'accès même s'il ne paie pas ; sans abonnement,
 * les deux parents gardent la lecture et l'export.
 */

let paiement: Promise<Paiement> | null = null;
export function getPaiement(): Promise<Paiement> {
  paiement ??= paiementDepuisEnv();
  return paiement;
}

function prixPour(paysCode: string | null | undefined) {
  const p = getPays(paysCode);
  if (!p?.prix || !p.devise) return null;
  return { pays: p.code, devise: p.devise, ...p.prix, comparaison: prixComparaison(p.prix.mensuelFamille, p.prix.annuelFamille) };
}

/** Prix du pays de résidence du payeur ; à défaut, celui du groupe. */
async function prixDuPayeur(actor: SessionUser, groupId: string) {
  if (actor.countryCode) return prixPour(actor.countryCode);
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId }, select: { countryCode: true } });
  return prixPour(g.countryCode);
}

async function abosDuGroupe(groupId: string) {
  return db.abonnement.findMany({ where: { groupId, statut: { in: ["ACTIF", "PROGRAMME"] } }, orderBy: { createdAt: "asc" } });
}

export async function getAbonnement(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const now = new Date();
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId }, select: { essaiFin: true } });
  const abos = await abosDuGroupe(groupId);
  const autre = await db.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: me.id } } });
  const vue = (a: Abonnement) => ({
    id: a.id,
    formule: a.formule,
    montant: a.montant,
    devise: a.devise,
    statut: a.statut,
    finPeriode: a.finPeriode?.toISOString() ?? null,
    debutPrevu: a.debutPrevu?.toISOString() ?? null,
    arret: a.arretFinPeriode,
    partagePropose: Boolean(a.partageProposeLe),
  });
  const mien = abos.find((a) => a.memberId === me.id && estActif(a, now)) ?? null;
  const monProgramme = abos.find((a) => a.memberId === me.id && a.statut === "PROGRAMME") ?? null;
  const sien = abos.find((a) => a.memberId !== me.id && estActif(a, now)) ?? null;
  const prix = await prixDuPayeur(actor!, groupId);
  return {
    etat: etatAcces(abos, g.essaiFin, now),
    essaiFin: g.essaiFin?.toISOString() ?? null,
    prix,
    mien: mien ? vue(mien) : null,
    monProgramme: monProgramme ? vue(monProgramme) : null,
    // De l'abonnement de l'autre parent, seulement ce qui sert à décider : la formule, sa part, une proposition.
    sien: sien ? { formule: sien.formule, montant: sien.montant, devise: sien.devise, partagePropose: Boolean(sien.partageProposeLe), arret: sien.arretFinPeriode } : null,
    autreAUnCompte: Boolean(autre?.userId),
    fournisseur: (await getPaiement()).nom,
  };
}

/** Ouvre la page de paiement d'une formule. Retourne l'adresse où envoyer la personne. */
export async function souscrire(actor: SessionUser | null, groupId: string, formule: FormuleAbonnement): Promise<string> {
  const me = await requireMember(actor, groupId, "famille.gerer");
  if (!["FAMILLE_MENSUEL", "PARENT_MENSUEL", "FAMILLE_ANNUEL"].includes(formule)) throw new ValidationError();
  const prix = await prixDuPayeur(actor!, groupId);
  if (!prix) throw new ValidationError("erreurs.paysSansPrix");
  const now = new Date();
  const abos = await abosDuGroupe(groupId);
  if (abos.some((a) => a.memberId === me.id && !(a.statut === "ACTIF" && a.arretFinPeriode && a.formule === "PARENT_MENSUEL"))) {
    throw new ValidationError("erreurs.dejaAbonne");
  }
  const sien = abos.filter((a) => a.memberId !== me.id && estActif(a, now));
  if (formule === "PARENT_MENSUEL") {
    // La moitié n'existe qu'à deux : l'autre parent a proposé le partage, ou paie déjà sa moitié.
    const ok = sien.some((a) => (a.formule === "FAMILLE_MENSUEL" && a.partageProposeLe && !a.arretFinPeriode) || (a.formule === "PARENT_MENSUEL" && !a.arretFinPeriode));
    if (!ok) throw new ValidationError("erreurs.partageNonPropose");
  } else if (sien.some((a) => a.formule !== "PARENT_MENSUEL" && !a.arretFinPeriode)) {
    throw new ValidationError("erreurs.dejaCouvert");
  }
  const montant = formule === "FAMILLE_ANNUEL" ? prix.annuelFamille : formule === "PARENT_MENSUEL" ? prix.mensuelParent : prix.mensuelFamille;
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId }, select: { essaiFin: true } });
  const p = await getPaiement();
  // On ne garde qu'une ouverture en attente par personne et par groupe.
  await db.abonnement.deleteMany({ where: { groupId, memberId: me.id, statut: "EN_ATTENTE" } });
  const a = await db.abonnement.create({
    data: { groupId, memberId: me.id, formule, montant, devise: prix.devise, pays: prix.pays, fournisseur: p.nom },
  });
  const appUrl = env.appUrl;
  const r = await p.ouvrir({
    abonnementId: a.id,
    libelle: env.appName,
    montant,
    devise: prix.devise,
    intervalle: intervalleDe(formule),
    email: actor!.email,
    locale: actor!.locale,
    premierPaiementLe: g.essaiFin && g.essaiFin > now ? g.essaiFin : null,
    clientId: (await db.abonnement.findFirst({ where: { memberId: me.id, clientId: { not: null } }, select: { clientId: true } }))?.clientId ?? null,
    retourUrl: `${appUrl}/argent?${new URLSearchParams({ g: groupId, abonnement: "ok" })}`,
    annulUrl: `${appUrl}/argent?${new URLSearchParams({ g: groupId })}`,
  });
  return r.url;
}

/** Version factice : confirme le paiement, comme le ferait le fournisseur. Jamais disponible avec Stripe. */
export async function payerFactice(actor: SessionUser | null, abonnementId: string) {
  if (!actor) throw new UnauthenticatedError();
  const p = await getPaiement();
  const a = await db.abonnement.findUnique({ where: { id: abonnementId } });
  if (!a || p.nom !== "factice" || a.fournisseur !== "factice") throw new NotFoundError();
  const me = await requireMember(actor, a.groupId, "famille.gerer");
  if (a.memberId !== me.id || a.statut !== "EN_ATTENTE") throw new NotFoundError();
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: a.groupId }, select: { essaiFin: true } });
  const now = new Date();
  const essai = g.essaiFin && g.essaiFin > now ? g.essaiFin : null;
  const ref = `factice-${a.id}-${randomToken().slice(0, 8)}`;
  // Pendant l'essai, rien n'est prélevé : une facture à zéro jusqu'à la fin de l'essai, comme chez Stripe.
  await traiterEvenement(db, p, {
    id: ref,
    type: "paye",
    abonnementId: a.id,
    fournisseurId: null,
    reference: ref,
    montant: essai ? 0 : a.montant,
    taxe: 0,
    devise: a.devise,
    debut: now,
    fin: essai ?? ajouterPeriode(now, intervalleDe(a.formule)),
  });
}

/** Le payeur de la formule famille mensuelle propose 3,50 € chacun. */
export async function proposerPartage(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const a = await db.abonnement.findFirst({ where: { groupId, memberId: me.id, statut: "ACTIF", formule: "FAMILLE_MENSUEL", arretFinPeriode: false } });
  if (!a) throw new ValidationError("erreurs.partageMensuel");
  if (a.partageProposeLe) return;
  const prix = prixPour(a.pays);
  await db.$transaction(async (tx) => {
    await tx.abonnement.update({ where: { id: a.id }, data: { partageProposeLe: new Date() } });
    await appendJournal(tx, groupId, me.id, "abonnement.partage_propose", { abonnement: a.id });
    await messageAbonnement(tx, groupId, me.id, { cas: "propose", montant: prix?.mensuelParent ?? Math.round(a.montant / 2), devise: a.devise });
  });
}

/** Montant et date exacts du passage à l'annuel, affichés avant l'accord. */
export async function apercuAnnuel(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const a = await db.abonnement.findFirst({ where: { groupId, memberId: me.id, statut: "ACTIF", arretFinPeriode: false } });
  if (!a) throw new ValidationError("erreurs.pasAbonne");
  if (a.formule === "PARENT_MENSUEL") throw new ValidationError("erreurs.arreterPartageAvant");
  if (a.formule !== "FAMILLE_MENSUEL") throw new ValidationError();
  const prix = prixPour(a.pays);
  if (!prix) throw new ValidationError("erreurs.paysSansPrix");
  return { abonnement: a, montant: prix.annuelFamille, devise: prix.devise, le: a.finPeriode! };
}

/** Passage à l'annuel : commence à la fin du mois déjà payé, sans double paiement. */
export async function passerAnnuel(actor: SessionUser | null, groupId: string, montantAccepte: number) {
  const ap = await apercuAnnuel(actor, groupId);
  if (ap.montant !== montantAccepte) throw new ValidationError("erreurs.montantChange");
  const a = ap.abonnement;
  const p = await getPaiement();
  const nouveau = await db.$transaction(async (tx) => {
    const n = await tx.abonnement.create({
      data: {
        groupId,
        memberId: a.memberId,
        formule: "FAMILLE_ANNUEL",
        montant: ap.montant,
        devise: ap.devise,
        pays: a.pays,
        statut: "PROGRAMME",
        debutPrevu: ap.le,
        remplaceId: a.id,
        fournisseur: a.fournisseur,
        clientId: a.clientId,
      },
    });
    await tx.abonnement.update({ where: { id: a.id }, data: { arretFinPeriode: true, arretDemandeLe: new Date() } });
    await appendJournal(tx, groupId, a.memberId, "abonnement.passage_annuel", { de: a.id, vers: n.id, montant: ap.montant, devise: ap.devise });
    return n;
  });
  await p.arreterFinPeriode(a.fournisseurId);
  if (a.clientId) {
    const r = await p.programmer({ abonnementId: nouveau.id, libelle: env.appName, clientId: a.clientId, montant: ap.montant, devise: ap.devise, intervalle: "year", debut: ap.le });
    if (r.fournisseurId) await db.abonnement.update({ where: { id: nouveau.id }, data: { fournisseurId: r.fournisseurId } });
  }
}

/** Après l'arrêt du partage par l'autre parent : reprendre seul la formule famille, avec son accord. */
export async function reprendreFamille(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const a = await db.abonnement.findFirst({ where: { groupId, memberId: me.id, statut: "ACTIF", formule: "PARENT_MENSUEL" } });
  if (!a) throw new ValidationError("erreurs.pasAbonne");
  const prix = prixPour(a.pays);
  if (!prix) throw new ValidationError("erreurs.paysSansPrix");
  if (await db.abonnement.findFirst({ where: { remplaceId: a.id, statut: "PROGRAMME" } })) return;
  const p = await getPaiement();
  const n = await db.$transaction(async (tx) => {
    const n = await tx.abonnement.create({
      data: {
        groupId,
        memberId: me.id,
        formule: "FAMILLE_MENSUEL",
        montant: prix.mensuelFamille,
        devise: prix.devise,
        pays: a.pays,
        statut: "PROGRAMME",
        debutPrevu: a.finPeriode,
        remplaceId: a.id,
        fournisseur: a.fournisseur,
        clientId: a.clientId,
      },
    });
    await tx.abonnement.update({ where: { id: a.id }, data: { arretFinPeriode: true, arretDemandeLe: new Date() } });
    await appendJournal(tx, groupId, me.id, "abonnement.reprise_famille", { de: a.id, vers: n.id });
    return n;
  });
  await p.arreterFinPeriode(a.fournisseurId);
  if (a.clientId && a.finPeriode) {
    const r = await p.programmer({ abonnementId: n.id, libelle: env.appName, clientId: a.clientId, montant: n.montant, devise: n.devise, intervalle: "month", debut: a.finPeriode });
    if (r.fournisseurId) await db.abonnement.update({ where: { id: n.id }, data: { fournisseurId: r.fournisseurId } });
  }
}

/** Résiliation en ligne : l'accès complet reste jusqu'à la fin de la période payée, puis lecture seule. */
export async function arreterAbonnement(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const abos = await db.abonnement.findMany({ where: { groupId, memberId: me.id, statut: { in: ["ACTIF", "PROGRAMME"] } } });
  if (!abos.length) throw new ValidationError("erreurs.pasAbonne");
  const p = await getPaiement();
  for (const a of abos) {
    if (a.statut === "PROGRAMME") {
      await db.abonnement.update({ where: { id: a.id }, data: { statut: "TERMINE", termineLe: new Date() } });
      await p.annulerProgramme(a.fournisseurId);
      continue;
    }
    if (a.arretFinPeriode) continue;
    await db.$transaction(async (tx) => {
      await tx.abonnement.update({ where: { id: a.id }, data: { arretFinPeriode: true, arretDemandeLe: new Date() } });
      await appendJournal(tx, groupId, me.id, "abonnement.arret_demande", { abonnement: a.id });
      if (a.formule === "PARENT_MENSUEL") {
        const prix = prixPour(a.pays);
        await messageAbonnement(tx, groupId, me.id, { cas: "arrete", montant: prix?.mensuelFamille ?? a.montant * 2, devise: a.devise });
      }
    });
    await p.arreterFinPeriode(a.fournisseurId);
  }
}

/** Annule un arrêt demandé, tant que la période payée n'est pas finie. Le partage ne se reprend pas ainsi. */
export async function reprendreAbonnement(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const a = await db.abonnement.findFirst({ where: { groupId, memberId: me.id, statut: "ACTIF", arretFinPeriode: true, finPeriode: { gt: new Date() } } });
  if (!a || a.formule === "PARENT_MENSUEL") throw new ValidationError("erreurs.pasAbonne");
  if (await db.abonnement.findFirst({ where: { remplaceId: a.id, statut: "PROGRAMME" } })) throw new ValidationError("erreurs.dejaProgramme");
  await db.$transaction(async (tx) => {
    await tx.abonnement.update({ where: { id: a.id }, data: { arretFinPeriode: false, arretDemandeLe: null } });
    await appendJournal(tx, groupId, me.id, "abonnement.repris", { abonnement: a.id });
  });
  await (await getPaiement()).reprendre(a.fournisseurId);
}

/** Portail du fournisseur : moyen de paiement et factures. Null avec la version factice. */
export async function portailClient(actor: SessionUser | null, groupId: string): Promise<string | null> {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const a = await db.abonnement.findFirst({ where: { memberId: me.id, clientId: { not: null } }, orderBy: { createdAt: "desc" } });
  if (!a?.clientId) return null;
  return (await getPaiement()).portail(a.clientId, `${env.appUrl}/argent?${new URLSearchParams({ g: groupId })}`);
}
