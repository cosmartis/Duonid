import "server-only";
import { db } from "./db";
import { exigerEcriture } from "./ecriture";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import { hashSecret, randomToken, safeEqual } from "./crypto";
import { messageAuAutre } from "./demandes-interne";
import { civilDateInZone, parseCivil, toEpochDay } from "@/lib/dates";
import { computeBalance, convert, currencyDigits, parseMontant, parseTaux, splitShare } from "@/lib/money";
import { nettoyerImage } from "@/lib/images";
import { stockageDepuisEnv, type Stockage } from "@/lib/stockage";

/**
 * Argent (section 6) : dépenses avec accord, solde recalculé depuis les lignes acceptées,
 * remboursements confirmés par celui qui reçoit. Montants en entiers, devise à côté.
 * Le solde n'additionne jamais deux devises : seules les dépenses dans la devise du groupe,
 * ou converties au taux figé à l'acceptation, y entrent.
 */

let stockage: Stockage | null = null;
function getStockage(): Stockage {
  stockage ??= stockageDepuisEnv();
  return stockage;
}

const PARTS_AUTORISEES = new Set([3000, 4000, 5000, 6000, 7000]);
const TICKET_TTL_S = 5 * 60;

async function parentsEtGroupe(groupId: string) {
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  const parents = await db.groupMember.findMany({
    where: { groupId, role: "PARENT", removedAt: null },
    include: { user: { select: { displayName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return { g, parents: parents.map((p) => ({ id: p.id, nom: p.user?.displayName ?? p.invitedName ?? "" })) };
}

/** Lien court et signé vers la photo d'un ticket, lié à la session, valable 5 minutes. */
export function lienTicket(depenseId: string, sessionId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + TICKET_TTL_S;
  return `/tickets/${depenseId}?e=${exp}&s=${hashSecret(`${depenseId}.${exp}.${sessionId}`, "ticket")}`;
}

/** Photo d'un ticket : membre parent du groupe, signature et session vérifiées. */
export async function lireTicket(actor: SessionUser | null, depenseId: string, exp: string, sig: string) {
  if (!actor) throw new UnauthenticatedError();
  const attendu = hashSecret(`${depenseId}.${exp}.${actor.sessionId}`, "ticket");
  if (!safeEqual(sig, attendu) || Number(exp) * 1000 < Date.now()) throw new NotFoundError();
  const d = await db.depense.findUnique({ where: { id: depenseId } });
  if (!d?.ticketCle) throw new NotFoundError();
  await requireMember(actor, d.groupId, "famille.gerer");
  const f = await getStockage().get(d.ticketCle);
  if (!f) throw new NotFoundError();
  return f;
}

/* ------------------------------------------------------------------ */
/* Lecture                                                             */
/* ------------------------------------------------------------------ */

export async function getArgent(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const { g, parents } = await parentsEtGroupe(groupId);
  const autre = parents.find((p) => p.id !== me.id) ?? null;
  const noms = new Map(parents.map((p) => [p.id, p.nom]));
  const [depenses, remboursements] = await Promise.all([
    db.depense.findMany({ where: { groupId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 100 }),
    db.remboursement.findMany({ where: { groupId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50 }),
  ]);
  const acceptees = depenses.filter((d) => d.statut === "ACCEPTEE" && d.deviseGroupe === g.currency && d.montantGroupe !== null);
  const rembAcceptes = remboursements.filter((r) => r.statut === "ACCEPTEE" && r.devise === g.currency);
  const solde = autre
    ? computeBalance(
        [me.id, autre.id],
        acceptees.map((d) => ({ paidBy: d.payeParId, amount: d.montantGroupe!, otherShareBp: d.partAutreBp })),
        rembAcceptes.map((r) => ({ paidBy: r.deId, amount: r.montant })),
      )
    : { debtor: null, creditor: null, amount: 0 };
  return {
    monId: me.id,
    autre,
    devise: g.currency,
    aujourdhui: civilDateInZone(new Date(), g.timeZone),
    solde: { montant: solde.amount, jeDois: solde.debtor === me.id, onMeDoit: solde.creditor === me.id },
    // Détail du calcul : chaque ligne acceptée et son effet sur ce que l'autre me doit.
    detail: [
      ...acceptees.map((d) => {
        const { other } = splitShare(d.montantGroupe!, d.partAutreBp);
        const partDeLAutre = d.payeParId === me.id ? other : -other;
        return { type: "depense" as const, libelle: d.libelle, date: d.date, effet: partDeLAutre };
      }),
      ...rembAcceptes.map((r) => ({ type: "remboursement" as const, libelle: "", date: r.date, effet: r.deId === me.id ? r.montant : -r.montant })),
    ].sort((a, b) => toEpochDay(b.date) - toEpochDay(a.date)),
    depenses: depenses.map((d) => ({
      id: d.id,
      libelle: d.libelle,
      montant: d.montant,
      devise: d.devise,
      montantGroupe: d.montantGroupe,
      taux: d.taux,
      tauxDate: d.tauxDate,
      partAutreBp: d.partAutreBp,
      date: d.date,
      mensuelle: d.mensuelle || Boolean(d.origineId),
      arretee: Boolean(d.arreteeLe),
      origine: !d.origineId && d.mensuelle,
      statut: d.statut,
      deMoi: d.payeParId === me.id,
      payePar: noms.get(d.payeParId) ?? "",
      // Part de la personne qui n'a pas payé, dans la devise d'origine (affichage avant acceptation).
      partAutre: splitShare(d.montantGroupe ?? d.montant, d.partAutreBp).other,
      ticket: d.ticketCle && actor ? lienTicket(d.id, actor.sessionId) : null,
    })),
    remboursements: remboursements.map((r) => ({
      id: r.id,
      montant: r.montant,
      devise: r.devise,
      date: r.date,
      statut: r.statut,
      deMoi: r.deId === me.id,
      pourMoi: r.aId === me.id,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Dépenses                                                            */
/* ------------------------------------------------------------------ */

export interface NouvelleDepense {
  libelle: string;
  montant: string;
  devise: string;
  taux?: string | null;
  partAutreBp: number;
  date: string;
  mensuelle: boolean;
  ticket?: { data: Buffer } | null;
}

export async function ajouterDepense(actor: SessionUser | null, groupId: string, input: NouvelleDepense) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  await exigerEcriture(groupId);
  const { g, parents } = await parentsEtGroupe(groupId);
  const libelle = input.libelle.trim().slice(0, 40);
  if (!libelle) throw new ValidationError("erreurs.libelleRequis");
  const devise = input.devise.toUpperCase();
  try {
    currencyDigits(devise);
  } catch {
    throw new ValidationError("erreurs.invalide");
  }
  const montant = parseMontant(input.montant, devise);
  if (!montant) throw new ValidationError("erreurs.montantInvalide");
  if (!PARTS_AUTORISEES.has(input.partAutreBp)) throw new ValidationError();
  try {
    parseCivil(input.date);
  } catch {
    throw new ValidationError();
  }
  if (toEpochDay(input.date) > toEpochDay(civilDateInZone(new Date(), g.timeZone))) throw new ValidationError("erreurs.dateFuture");
  let taux: string | null = null;
  if (devise !== g.currency) {
    taux = parseTaux(input.taux ?? "");
    if (!taux) throw new ValidationError("erreurs.tauxRequis");
  }
  let ticketCle: string | null = null;
  if (input.ticket && input.ticket.data.length) {
    const img = await nettoyerImage(input.ticket.data);
    if (!img.ok) throw new ValidationError(img.erreur === "taille" ? "erreurs.ticketTaille" : "erreurs.ticketType");
    ticketCle = `tickets/${groupId}/${randomToken().slice(0, 24)}.jpg`;
    await getStockage().put(ticketCle, img.data, img.type);
  }
  const autre = parents.find((p) => p.id !== me.id);
  return db.$transaction(async (tx) => {
    const d = await tx.depense.create({
      data: {
        groupId,
        payeParId: me.id,
        libelle,
        montant,
        devise,
        deviseGroupe: g.currency,
        taux,
        tauxSource: taux ? "saisie" : null,
        tauxDate: taux ? input.date : null,
        partAutreBp: input.partAutreBp,
        date: input.date,
        mensuelle: input.mensuelle,
        ticketCle,
      },
    });
    await appendJournal(tx, groupId, me.id, "depense.proposee", { depense: d.id, montant, devise });
    if (autre) {
      await messageAuAutre(tx, groupId, me.id, "depense", {
        libelle,
        montant,
        devise,
        part: splitShare(montant, input.partAutreBp).other,
      });
    }
    return d.id;
  });
}

/** Accord ou refus par l'autre parent. À l'accord, le montant en devise du groupe est figé. */
export async function repondreDepense(actor: SessionUser | null, depenseId: string, accepte: boolean) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.depense.findUnique({ where: { id: depenseId } });
  if (!d) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  await exigerEcriture(d.groupId);
  if (d.payeParId === me.id) throw new ValidationError("erreurs.reponsePropre");
  if (d.statut !== "PROPOSEE") throw new ValidationError("erreurs.dejaRepondu");
  const montantGroupe = accepte ? (d.devise === d.deviseGroupe ? d.montant : convert(d.montant, d.devise, d.deviseGroupe, d.taux!)) : null;
  await db.$transaction(async (tx) => {
    const r = await tx.depense.updateMany({
      where: { id: d.id, statut: "PROPOSEE" },
      data: { statut: accepte ? "ACCEPTEE" : "REFUSEE", reponduParId: me.id, reponduLe: new Date(), montantGroupe },
    });
    if (r.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, d.groupId, me.id, accepte ? "depense.acceptee" : "depense.refusee", { depense: d.id, montantGroupe });
  });
}

export async function annulerDepense(actor: SessionUser | null, depenseId: string) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.depense.findUnique({ where: { id: depenseId } });
  if (!d) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  if (d.payeParId !== me.id) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    const r = await tx.depense.updateMany({ where: { id: d.id, statut: "PROPOSEE" }, data: { statut: "ANNULEE", annuleeLe: new Date() } });
    if (r.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, d.groupId, me.id, "depense.annulee", { depense: d.id });
  });
}

/** Arrêt d'une dépense mensuelle, par l'un ou l'autre parent : plus d'occurrence après aujourd'hui. */
export async function arreterMensuelle(actor: SessionUser | null, depenseId: string) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.depense.findUnique({ where: { id: depenseId } });
  if (!d || !d.mensuelle || d.origineId) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  await db.$transaction(async (tx) => {
    const r = await tx.depense.updateMany({ where: { id: d.id, arreteeLe: null }, data: { arreteeLe: new Date() } });
    if (r.count) await appendJournal(tx, d.groupId, me.id, "depense.mensuelle_arretee", { depense: d.id });
  });
}

/* ------------------------------------------------------------------ */
/* Remboursements                                                      */
/* ------------------------------------------------------------------ */

/** Remboursement noté à la main par celui qui paie. Il compte quand celui qui reçoit le confirme. */
export async function noterRemboursement(actor: SessionUser | null, groupId: string, input: { montant: string; date: string }) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  await exigerEcriture(groupId);
  const { g, parents } = await parentsEtGroupe(groupId);
  const autre = parents.find((p) => p.id !== me.id);
  if (!autre) throw new ValidationError();
  const montant = parseMontant(input.montant, g.currency);
  if (!montant) throw new ValidationError("erreurs.montantInvalide");
  try {
    parseCivil(input.date);
  } catch {
    throw new ValidationError();
  }
  if (toEpochDay(input.date) > toEpochDay(civilDateInZone(new Date(), g.timeZone))) throw new ValidationError("erreurs.dateFuture");
  return db.$transaction(async (tx) => {
    const r = await tx.remboursement.create({ data: { groupId, deId: me.id, aId: autre.id, montant, devise: g.currency, date: input.date } });
    await appendJournal(tx, groupId, me.id, "remboursement.note", { remboursement: r.id, montant, devise: g.currency });
    await messageAuAutre(tx, groupId, me.id, "remboursement", { montant, devise: g.currency });
    return r.id;
  });
}

export async function confirmerRemboursement(actor: SessionUser | null, remboursementId: string, recu: boolean) {
  if (!actor) throw new UnauthenticatedError();
  const r = await db.remboursement.findUnique({ where: { id: remboursementId } });
  if (!r) throw new NotFoundError();
  const me = await requireMember(actor, r.groupId, "famille.gerer");
  if (r.aId !== me.id) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    const u = await tx.remboursement.updateMany({
      where: { id: r.id, statut: "PROPOSEE" },
      data: { statut: recu ? "ACCEPTEE" : "REFUSEE", reponduLe: new Date() },
    });
    if (u.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, r.groupId, me.id, recu ? "remboursement.confirme" : "remboursement.conteste", { remboursement: r.id });
  });
}
