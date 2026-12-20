/**
 * Abonnement : règles d'accès et traitement des événements de paiement.
 * Partagé par le serveur web (webhook, version factice) et le worker (échéances).
 *
 * Règles (CLAUDE.md section 7 et décisions de Hamid) :
 * - un abonnement couvre un groupe : formule famille (mensuelle ou annuelle) payée par un parent,
 *   ou deux formules « parent » à moitié prix, une par parent ;
 * - un prélèvement n'augmente jamais sans l'accord de celui qui paie ;
 * - un changement de formule commence à la fin de la période payée : jamais de double paiement ;
 * - sans abonnement, les deux parents gardent la lecture et l'export.
 */
import { commissionPaiement, corrigerCommission } from "../affiliation";
import type { FormuleAbonnement, Prisma, PrismaClient } from "../../generated/prisma/client";
import { ajouterPeriode, type EvenementPaiement, type Intervalle, type Paiement } from "../paiement";
import { planifierEnvoiMessage } from "../../worker/envois";

type Db = PrismaClient | Prisma.TransactionClient;

export type EtatAcces = "abonne" | "essai" | "lecture";

export interface AboPourAcces {
  memberId: string;
  formule: FormuleAbonnement;
  statut: string;
  finPeriode: Date | null;
  remplaceId?: string | null;
}

export function intervalleDe(f: FormuleAbonnement): Intervalle {
  return f === "FAMILLE_ANNUEL" ? "year" : "month";
}

export function estActif(a: AboPourAcces, now: Date): boolean {
  return a.statut === "ACTIF" && (a.finPeriode === null || a.finPeriode > now);
}

/** Le groupe est-il couvert par un abonnement, en essai, ou en lecture seule ? */
export function etatAcces(abos: AboPourAcces[], essaiFin: Date | null, now: Date): EtatAcces {
  const actifs = abos.filter((a) => estActif(a, now));
  if (actifs.some((a) => a.formule !== "PARENT_MENSUEL")) return "abonne";
  const payeurs = new Set(actifs.filter((a) => a.formule === "PARENT_MENSUEL").map((a) => a.memberId));
  if (payeurs.size >= 2) return "abonne";
  // Un parent seul à moitié prix qui a accepté de reprendre la formule famille reste couvert jusqu'au passage.
  if (payeurs.size === 1 && abos.some((a) => a.statut === "PROGRAMME" && a.formule === "FAMILLE_MENSUEL" && payeurs.has(a.memberId))) return "abonne";
  if (essaiFin && essaiFin > now) return "essai";
  return "lecture";
}

/** Prix annuel comparé à douze mois : « 65 € au lieu de 84 € ». */
export function prixComparaison(mensuelFamille: number, annuelFamille: number) {
  return { annuel: annuelFamille, douzeMois: mensuelFamille * 12, economie: mensuelFamille * 12 - annuelFamille };
}

/** Message d'information à l'autre parent (dans sa langue à l'affichage), avec e-mail si l'adresse est connue. */
export async function messageAbonnement(db: Db, groupId: string, auteurId: string, payload: Prisma.InputJsonObject) {
  const m = await db.message.create({ data: { groupId, auteurId, type: "abonnement", payload } });
  const autre = await db.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: auteurId } } });
  if (autre) await planifierEnvoiMessage(db, m.id, autre.id, false);
}

async function journal(db: Db, groupId: string, actorId: string | null, type: string, payload: Prisma.InputJsonObject) {
  await db.journalEntry.create({ data: { groupId, actorId, type, payload } });
}

async function trouver(db: Db, e: { abonnementId: string | null; fournisseurId: string | null }) {
  if (e.abonnementId) {
    const a = await db.abonnement.findUnique({ where: { id: e.abonnementId } });
    if (a) return a;
  }
  if (e.fournisseurId) return db.abonnement.findUnique({ where: { fournisseurId: e.fournisseurId } });
  return null;
}

/**
 * Traite un événement de paiement vérifié. Un événement déjà vu n'a aucun effet.
 * Retourne false si l'événement était déjà traité ou ne concerne aucun abonnement.
 */
export async function traiterEvenement(db: PrismaClient, paiement: Paiement, e: EvenementPaiement, now = new Date()): Promise<boolean> {
  if (e.type === "ignore") return false;
  const suites: (() => Promise<void>)[] = [];
  const fait = await db.$transaction(async (tx) => {
    const deja = await tx.evenementPaiement.findUnique({ where: { id: e.id } });
    if (deja) return false;
    await tx.evenementPaiement.create({ data: { id: e.id, type: e.type } });
    if (e.type === "rembourse") {
      // Une nouvelle ligne : le paiement d'origine n'est jamais réécrit.
      const p = e.paiementReference ? await tx.paiementAbonnement.findUnique({ where: { reference: e.paiementReference } }) : null;
      if (!p || (await tx.remboursementAbonnement.findUnique({ where: { reference: e.reference } }))) return false;
      await tx.remboursementAbonnement.create({ data: { paiementId: p.id, reference: e.reference, montant: e.montant, motif: e.motif } });
      const a = await tx.abonnement.findUniqueOrThrow({ where: { id: p.abonnementId } });
      await journal(tx, a.groupId, null, "abonnement.rembourse", { abonnement: a.id, montant: e.montant, motif: e.motif });
      await corrigerCommission(tx, p.id, { reference: e.reference, montant: e.montant }, now);
      return true;
    }
    const a = await trouver(tx, e);
    if (!a) return false;

    switch (e.type) {
      case "souscrit":
        await tx.abonnement.update({ where: { id: a.id }, data: { clientId: e.clientId ?? a.clientId, fournisseurId: e.fournisseurId ?? a.fournisseurId } });
        return true;

      case "paye": {
        const existe = await tx.paiementAbonnement.findUnique({ where: { reference: e.reference } });
        if (existe) return false;
        const pa = await tx.paiementAbonnement.create({
          data: { abonnementId: a.id, montant: e.montant, taxe: e.taxe, devise: e.devise, reference: e.reference, periodeDebut: e.debut, periodeFin: e.fin },
        });
        await commissionPaiement(tx, pa.id, now);
        const premier = a.statut !== "ACTIF";
        await tx.abonnement.update({
          where: { id: a.id },
          data: {
            statut: "ACTIF",
            debutPeriode: e.debut,
            finPeriode: e.fin,
            fournisseurId: e.fournisseurId ?? a.fournisseurId,
            ...(a.finPeriode?.getTime() !== e.fin.getTime() ? { preavisEnvoyeLe: null } : {}),
          },
        });
        await journal(tx, a.groupId, a.memberId, "abonnement.paye", { abonnement: a.id, montant: e.montant, devise: e.devise });
        if (premier) {
          // Le payeur a déjà une autre formule active : elle s'arrête à la fin de sa période.
          const autresDuPayeur = await tx.abonnement.findMany({
            where: { groupId: a.groupId, memberId: a.memberId, statut: "ACTIF", id: { not: a.id }, arretFinPeriode: false },
          });
          for (const x of autresDuPayeur) {
            await tx.abonnement.update({ where: { id: x.id }, data: { arretFinPeriode: true, arretDemandeLe: now } });
            suites.push(() => paiement.arreterFinPeriode(x.fournisseurId));
          }
          if (a.formule === "PARENT_MENSUEL" && !a.remplaceId) {
            // Partage accepté : la formule famille de l'autre parent passe à moitié prix à sa prochaine échéance.
            const famille = await tx.abonnement.findFirst({
              where: { groupId: a.groupId, memberId: { not: a.memberId }, statut: "ACTIF", formule: "FAMILLE_MENSUEL", partageProposeLe: { not: null }, arretFinPeriode: false },
            });
            if (famille) {
              const moitie = await tx.abonnement.create({
                data: {
                  groupId: a.groupId,
                  memberId: famille.memberId,
                  formule: "PARENT_MENSUEL",
                  montant: a.devise === famille.devise ? a.montant : Math.round(famille.montant / 2),
                  devise: famille.devise,
                  pays: famille.pays,
                  statut: "PROGRAMME",
                  debutPrevu: famille.finPeriode,
                  remplaceId: famille.id,
                  fournisseur: famille.fournisseur,
                  clientId: famille.clientId,
                },
              });
              await tx.abonnement.update({ where: { id: famille.id }, data: { arretFinPeriode: true, arretDemandeLe: now } });
              await messageAbonnement(tx, a.groupId, a.memberId, { cas: "moitie", montant: moitie.montant, devise: moitie.devise, le: famille.finPeriode?.toISOString() ?? null });
              suites.push(async () => {
                await paiement.arreterFinPeriode(famille.fournisseurId);
                if (famille.clientId && famille.finPeriode) {
                  const r = await paiement.programmer({
                    abonnementId: moitie.id,
                    libelle: "DuoNid",
                    clientId: famille.clientId,
                    montant: moitie.montant,
                    devise: moitie.devise,
                    intervalle: "month",
                    debut: famille.finPeriode,
                  });
                  if (r.fournisseurId) await db.abonnement.update({ where: { id: moitie.id }, data: { fournisseurId: r.fournisseurId } });
                }
              });
            }
          }
        }
        return true;
      }

      case "echec":
        await journal(tx, a.groupId, a.memberId, "abonnement.echec", { abonnement: a.id });
        return true;

      case "arret":
        if (a.arretFinPeriode !== e.finPeriode) {
          await tx.abonnement.update({ where: { id: a.id }, data: { arretFinPeriode: e.finPeriode, arretDemandeLe: e.finPeriode ? now : null } });
          await journal(tx, a.groupId, a.memberId, e.finPeriode ? "abonnement.arret_demande" : "abonnement.repris", { abonnement: a.id });
          if (e.finPeriode && a.formule === "PARENT_MENSUEL") await messageAbonnement(tx, a.groupId, a.memberId, { cas: "arrete" });
        }
        return true;

      case "termine":
        if (a.statut === "TERMINE") return false;
        await tx.abonnement.update({ where: { id: a.id }, data: { statut: "TERMINE", termineLe: now } });
        await journal(tx, a.groupId, a.memberId, "abonnement.termine", { abonnement: a.id });
        if (a.formule === "PARENT_MENSUEL") {
          // L'autre moitié ne continue pas seule sans accord : elle s'arrête à sa fin de période,
          // sauf si ce parent a choisi de reprendre la formule famille.
          const reste = await tx.abonnement.findMany({ where: { groupId: a.groupId, memberId: { not: a.memberId }, statut: "ACTIF", formule: "PARENT_MENSUEL", arretFinPeriode: false } });
          for (const r of reste) {
            const repris = await tx.abonnement.findFirst({ where: { remplaceId: r.id, statut: "PROGRAMME" } });
            if (repris) continue;
            await tx.abonnement.update({ where: { id: r.id }, data: { arretFinPeriode: true, arretDemandeLe: now } });
            suites.push(() => paiement.arreterFinPeriode(r.fournisseurId));
          }
        }
        return true;
    }
  });
  for (const s of suites) await s();
  return fait;
}

/**
 * Échéances, chaque heure : fin des abonnements arrêtés, début des formules programmées,
 * et pour la version factice, renouvellement comme le ferait le fournisseur.
 */
export async function appliquerEcheances(db: PrismaClient, paiement: Paiement, now = new Date(), groupId?: string): Promise<number> {
  let n = 0;
  const g = groupId ? { groupId } : {};
  const finis = await db.abonnement.findMany({ where: { statut: "ACTIF", finPeriode: { lte: now }, ...g } });
  for (const a of finis) {
    if (a.arretFinPeriode) {
      if (await traiterEvenement(db, paiement, { id: `echeance-fin-${a.id}`, type: "termine", abonnementId: a.id, fournisseurId: null }, now)) n++;
    } else if (a.fournisseur === "factice" && a.finPeriode) {
      const fin = ajouterPeriode(a.finPeriode, intervalleDe(a.formule));
      const ref = `factice-${a.id}-${a.finPeriode.toISOString()}`;
      if (await traiterEvenement(db, paiement, { id: ref, type: "paye", abonnementId: a.id, fournisseurId: null, reference: ref, montant: a.montant, taxe: 0, devise: a.devise, debut: a.finPeriode, fin }, now)) n++;
    }
  }
  const programmes = await db.abonnement.findMany({ where: { statut: "PROGRAMME", fournisseur: "factice", debutPrevu: { lte: now }, ...g } });
  for (const a of programmes) {
    const debut = a.debutPrevu!;
    const ref = `factice-${a.id}-${debut.toISOString()}`;
    const fin = ajouterPeriode(debut, intervalleDe(a.formule));
    if (await traiterEvenement(db, paiement, { id: ref, type: "paye", abonnementId: a.id, fournisseurId: null, reference: ref, montant: a.montant, taxe: 0, devise: a.devise, debut, fin }, now)) n++;
  }
  return n;
}

/**
 * E-mail avant chaque renouvellement annuel : date, montant et lien pour arrêter,
 * dans la fenêtre légale du pays du payeur (config/pays, champ « renouvellement »).
 * Sans délai vérifié pour ce pays, on prévient 30 jours avant.
 */
export async function envoyerPreavis(
  db: PrismaClient,
  envoyer: (v: { to: string; locale: string; montant: number; devise: string; le: Date; timeZone: string; abonnementId: string }) => Promise<void>,
  delais: (pays: string) => { min: number; max: number } | null,
  now = new Date(),
  groupId?: string,
): Promise<number> {
  const abos = await db.abonnement.findMany({
    where: { statut: "ACTIF", formule: "FAMILLE_ANNUEL", arretFinPeriode: false, preavisEnvoyeLe: null, finPeriode: { gt: now }, ...(groupId ? { groupId } : {}) },
    include: { group: { select: { timeZone: true } } },
  });
  let n = 0;
  for (const a of abos) {
    const d = delais(a.pays);
    // Au milieu de la fenêtre légale ; plus tard si l'abonnement a commencé trop tard pour cela.
    const joursAvant = d ? Math.floor((d.min + d.max) / 2) : 30;
    const jours = (a.finPeriode!.getTime() - now.getTime()) / 86_400_000;
    if (jours > joursAvant) continue;
    const m = await db.groupMember.findUnique({ where: { id: a.memberId }, include: { user: { select: { email: true, locale: true, timeZone: true } } } });
    if (!m?.user) continue;
    const r = await db.abonnement.updateMany({ where: { id: a.id, preavisEnvoyeLe: null }, data: { preavisEnvoyeLe: now } });
    if (r.count !== 1) continue;
    try {
      await envoyer({ to: m.user.email, locale: m.user.locale, montant: a.montant, devise: a.devise, le: a.finPeriode!, timeZone: m.user.timeZone ?? a.group.timeZone, abonnementId: a.id });
      await journal(db, a.groupId, a.memberId, "abonnement.preavis", { abonnement: a.id });
      n++;
    } catch (e) {
      // Nouvel essai à la prochaine tâche.
      await db.abonnement.update({ where: { id: a.id }, data: { preavisEnvoyeLe: null } });
      throw e;
    }
  }
  return n;
}
