import "server-only";
import { z } from "zod";
import type { PlanningDemande } from "@/generated/prisma/client";
import { db } from "./db";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import { addDays, civilDateInZone, countNights, parseCivil, toEpochDay, type CivilDate } from "@/lib/dates";
import { cycleDuRythme, rupturesDeParite, TYPES_RYTHME, type Cote, type TypeRythme } from "@/lib/planning/rythmes";
import {
  chevauche,
  relaisMilieu,
  resoudrePlage,
  type EchangeAccepte,
  type PeriodeAcceptee,
  type RythmeAccepte,
} from "@/lib/planning/resolution";
import { couleursValides } from "@/lib/planning/couleurs";
import { periodesDepuisIcal } from "@/lib/planning/vacances";

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */

const civil = z.string().refine((s) => {
  try {
    parseCivil(s);
    return true;
  } catch {
    return false;
  }
}, "date");

function requireActor(a: SessionUser | null): SessionUser {
  if (!a) throw new UnauthenticatedError();
  return a;
}

/** Aujourd'hui dans le fuseau du groupe (jamais celui du serveur). */
async function aujourdhui(groupId: string): Promise<CivilDate> {
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId }, select: { timeZone: true } });
  return civilDateInZone(new Date(), g.timeZone);
}

async function parentsDuGroupe(groupId: string) {
  const parents = await db.groupMember.findMany({
    where: { groupId, role: "PARENT", removedAt: null },
    include: { user: { select: { displayName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return parents.map((p) => ({ id: p.id, nom: p.user?.displayName ?? p.invitedName ?? "", userId: p.userId }));
}

function verifierFutur(nuit: CivilDate, today: CivilDate) {
  if (toEpochDay(nuit) < toEpochDay(today)) throw new ValidationError("erreurs.datePassee");
}

/* ------------------------------------------------------------------ */
/* Lecture                                                             */
/* ------------------------------------------------------------------ */

async function donneesAcceptees(groupId: string) {
  const acceptees = await db.planningDemande.findMany({
    where: { groupId, statut: "ACCEPTEE" },
    orderBy: { reponduLe: "asc" },
  });
  const parents = await parentsDuGroupe(groupId);
  const rythmes: RythmeAccepte[] = [];
  const periodes: PeriodeAcceptee[] = [];
  const echanges: EchangeAccepte[] = [];
  for (const d of acceptees) {
    if (d.type === "RYTHME" && d.debut && d.rythmeType && d.parentAId) {
      const b = parents.find((p) => p.id !== d.parentAId);
      if (!b) continue;
      rythmes.push({
        id: d.id,
        type: d.rythmeType as TypeRythme,
        debut: d.debut,
        impairesPourA: d.impairesPourA ?? undefined,
        jours: d.jours.length ? (d.jours as Cote[]) : undefined,
        parentA: d.parentAId,
        parentB: b.id,
      });
    } else if (d.type === "PERIODE" && d.premiereNuit && d.derniereNuit && d.parentId && d.mode) {
      const autre = parents.find((p) => p.id !== d.parentId);
      if (!autre) continue;
      periodes.push({
        id: d.id,
        premiereNuit: d.premiereNuit,
        derniereNuit: d.derniereNuit,
        mode: d.mode as "entiere" | "moitie",
        parent: d.parentId,
        autre: autre.id,
        relais: d.relais,
      });
    } else if (d.type === "ECHANGE" && d.nuit && d.parentId) {
      echanges.push({ id: d.id, nuit: d.nuit, parent: d.parentId });
    }
  }
  return { rythmes, periodes, echanges, parents };
}

export interface JourPlanning {
  nuit: CivilDate;
  parentId: string | null;
  parentNom: string | null;
  /** Je suis ce parent (vrai pour moi, faux pour l'autre, null pour un proche ou une nuit sans parent). */
  estMoi: boolean | null;
  source: "echange" | "periode" | "rythme" | null;
  enAttente: boolean;
}

/** Planning d'un groupe entre deux nuits (incluses). Accessible aux parents et aux proches. */
export async function getPlanning(actor: SessionUser | null, groupId: string, de: CivilDate, a: CivilDate) {
  const me = await requireMember(actor, groupId, "planning.voir");
  if (!civil.safeParse(de).success || !civil.safeParse(a).success) throw new ValidationError();
  if (countNights(de, a) > 120) throw new ValidationError();
  const data = await donneesAcceptees(groupId);
  const enAttente = await db.planningDemande.findMany({ where: { groupId, statut: "PROPOSEE" } });
  const touchees = new Set<string>();
  for (const d of enAttente) {
    const [x, y] =
      d.type === "ECHANGE" ? [d.nuit, d.nuit] : d.type === "PERIODE" ? [d.premiereNuit, d.derniereNuit] : [d.debut, d.debut];
    if (!x || !y) continue;
    for (let n = x; toEpochDay(n) <= toEpochDay(y); n = addDays(n, 1)) touchees.add(n);
  }
  const noms = new Map(data.parents.map((p) => [p.id, p.nom]));
  const jours: JourPlanning[] = resoudrePlage(de, a, data).map((n) => ({
    nuit: n.nuit,
    parentId: n.parent,
    parentNom: n.parent ? (noms.get(n.parent) ?? null) : null,
    estMoi: me.role === "PARENT" && n.parent ? n.parent === me.id : null,
    source: n.source,
    enAttente: touchees.has(n.nuit),
  }));
  const g = await db.coparentGroup.findUniqueOrThrow({
    where: { id: groupId },
    include: { children: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } } },
  });
  const rythmeCourant = [...data.rythmes].reverse().find((r) => toEpochDay(r.debut) <= toEpochDay(a)) ?? null;
  const ruptures = rythmeCourant ? rupturesDeParite(rythmeCourant, de, a) : [];
  return {
    groupId,
    monId: me.id,
    role: me.role,
    timeZone: g.timeZone,
    countryCode: g.countryCode,
    aujourdhui: civilDateInZone(new Date(), g.timeZone),
    enfants: g.children.map((c) => c.displayName),
    parents: data.parents.map((p) => ({ id: p.id, nom: p.nom })),
    aUnRythme: data.rythmes.length > 0,
    rupturesParite: ruptures,
    jours,
  };
}

/** Prochain changement de maison à partir d'aujourd'hui (pour « Ce soir »). */
export async function getCeSoir(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "planning.voir");
  const today = await aujourdhui(groupId);
  const plan = await getPlanning(actor, groupId, today, addDays(today, 60));
  const ceSoir = plan.jours[0];
  const prochain = plan.jours.find((j) => j.parentId !== ceSoir.parentId) ?? null;
  const dernierRythme = await db.planningDemande.findFirst({
    where: { groupId, type: "RYTHME", statut: "ACCEPTEE" },
    orderBy: { reponduLe: "desc" },
    select: { relaisHeure: true, relaisLieu: true },
  });
  return {
    role: me.role,
    aujourdhui: today,
    ceSoir,
    prochainRelais: prochain?.nuit ?? null,
    relaisHeure: dernierRythme?.relaisHeure ?? null,
    relaisLieu: dernierRythme?.relaisLieu ?? null,
    semaine: plan.jours.slice(0, 7),
    enfants: plan.enfants,
  };
}

/** Demandes du groupe : en attente, et les 20 dernières réponses. Réservé aux parents. */
export async function listDemandes(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const [attente, recentes, parents] = await Promise.all([
    db.planningDemande.findMany({ where: { groupId, statut: "PROPOSEE" }, orderBy: { createdAt: "asc" } }),
    db.planningDemande.findMany({
      where: { groupId, statut: { not: "PROPOSEE" } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    parentsDuGroupe(groupId),
  ]);
  const noms = new Map(parents.map((p) => [p.id, p.nom]));
  const plage = (d: PlanningDemande): [string, string] | null =>
    d.type === "ECHANGE" && d.nuit
      ? [d.nuit, d.nuit]
      : d.type === "PERIODE" && d.premiereNuit && d.derniereNuit
        ? [d.premiereNuit, d.derniereNuit]
        : null;
  const vue = (d: PlanningDemande) => {
    const p = plage(d);
    const chevauchements = p
      ? attente.filter((o) => o.id !== d.id && plage(o) && chevauche(p[0], p[1], plage(o)![0], plage(o)![1])).length
      : 0;
    return {
      id: d.id,
      type: d.type,
      statut: d.statut,
      deMoi: d.proposeeParId === me.id,
      proposeePar: noms.get(d.proposeeParId) ?? "",
      parentNom: d.parentId ? (noms.get(d.parentId) ?? "") : d.parentAId ? (noms.get(d.parentAId) ?? "") : "",
      parentEstMoi: (d.parentId ?? d.parentAId) === me.id,
      rythmeType: d.rythmeType,
      debut: d.debut,
      nuit: d.nuit,
      premiereNuit: d.premiereNuit,
      derniereNuit: d.derniereNuit,
      mode: d.mode,
      relais: d.relais,
      libelle: d.libelle,
      relaisHeure: d.relaisHeure,
      relaisLieu: d.relaisLieu,
      relances: d.relances,
      chevauchements,
    };
  };
  return { enAttente: attente.map(vue), recentes: recentes.map(vue) };
}

/* ------------------------------------------------------------------ */
/* Demandes                                                            */
/* ------------------------------------------------------------------ */

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const rythmeSchema = z.object({
  type: z.enum(TYPES_RYTHME),
  debut: civil,
  parentAId: z.string().min(1),
  impairesPourA: z.boolean().optional(),
  jours: z.array(z.enum(["A", "B"])).optional(),
  relaisHeure: heure.optional().nullable(),
  relaisLieu: z.string().max(80).optional().nullable(),
});

/** Propose un rythme. Il ne s'applique qu'après l'accord de l'autre parent, et jamais au passé. */
export async function proposerRythme(actor: SessionUser | null, groupId: string, raw: z.input<typeof rythmeSchema>) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const r = rythmeSchema.safeParse(raw);
  if (!r.success) throw new ValidationError();
  const input = r.data;
  verifierFutur(input.debut, await aujourdhui(groupId));
  const parents = await parentsDuGroupe(groupId);
  if (!parents.some((p) => p.id === input.parentAId)) throw new ValidationError();
  if (input.type === "personnalise") {
    try {
      cycleDuRythme({ type: "personnalise", debut: input.debut, jours: input.jours });
    } catch {
      throw new ValidationError();
    }
  }
  return creerDemande(me.id, groupId, "RYTHME", {
    rythmeType: input.type,
    debut: input.debut,
    parentAId: input.parentAId,
    impairesPourA: input.type === "semaine_parite" ? (input.impairesPourA ?? true) : null,
    jours: input.type === "personnalise" ? (input.jours ?? []) : [],
    relaisHeure: input.relaisHeure ?? null,
    relaisLieu: input.relaisLieu?.trim() || null,
  });
}

/** Échange d'un jour : la nuit passe chez l'autre parent que celui prévu. */
export async function proposerEchange(actor: SessionUser | null, groupId: string, nuit: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  if (!civil.safeParse(nuit).success) throw new ValidationError();
  verifierFutur(nuit, await aujourdhui(groupId));
  const data = await donneesAcceptees(groupId);
  const [jour] = resoudrePlage(nuit, nuit, data);
  if (!jour.parent) throw new ValidationError("erreurs.pasDeRythme");
  const nouveau = data.parents.find((p) => p.id !== jour.parent);
  if (!nouveau) throw new ValidationError();
  return creerDemande(me.id, groupId, "ECHANGE", { nuit, parentId: nouveau.id });
}

export const periodeSchema = z.object({
  premiereNuit: civil,
  derniereNuit: civil,
  mode: z.enum(["entiere", "moitie"]),
  parentId: z.string().min(1),
  relais: civil.optional().nullable(),
  libelle: z.string().max(80).optional().nullable(),
});

/** Partage d'une période (vacances ou dates libres) : entière ou moitié-moitié, jour du relais modifiable. */
export async function proposerPeriode(actor: SessionUser | null, groupId: string, raw: z.input<typeof periodeSchema>) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const r = periodeSchema.safeParse(raw);
  if (!r.success) throw new ValidationError();
  const p = r.data;
  verifierFutur(p.premiereNuit, await aujourdhui(groupId));
  if (toEpochDay(p.derniereNuit) < toEpochDay(p.premiereNuit) || countNights(p.premiereNuit, p.derniereNuit) > 92) {
    throw new ValidationError("erreurs.periodeInvalide");
  }
  const parents = await parentsDuGroupe(groupId);
  if (!parents.some((x) => x.id === p.parentId)) throw new ValidationError();
  let relais: string | null = null;
  if (p.mode === "moitie") {
    relais = p.relais ?? relaisMilieu(p.premiereNuit, p.derniereNuit);
    if (toEpochDay(relais) <= toEpochDay(p.premiereNuit) || toEpochDay(relais) > toEpochDay(p.derniereNuit)) {
      throw new ValidationError("erreurs.periodeInvalide");
    }
  }
  return creerDemande(me.id, groupId, "PERIODE", {
    premiereNuit: p.premiereNuit,
    derniereNuit: p.derniereNuit,
    mode: p.mode,
    parentId: p.parentId,
    relais,
    libelle: p.libelle?.trim() || null,
  });
}

async function creerDemande(
  memberId: string,
  groupId: string,
  type: "RYTHME" | "ECHANGE" | "PERIODE",
  data: Omit<Parameters<typeof db.planningDemande.create>[0]["data"], "groupId" | "type" | "proposeeParId" | "group">,
): Promise<{ id: string; chevauchements: number }> {
  const id = await db.$transaction(async (tx) => {
    const d = await tx.planningDemande.create({ data: { ...data, groupId, type, proposeeParId: memberId } as never });
    await appendJournal(tx, groupId, memberId, "planning.demande", { demande: d.id, type });
    return d.id;
  });
  const { enAttente } = await listDemandesInterne(groupId, id);
  return { id, chevauchements: enAttente };
}

async function listDemandesInterne(groupId: string, id: string) {
  const all = await db.planningDemande.findMany({ where: { groupId, statut: "PROPOSEE" } });
  const d = all.find((x) => x.id === id)!;
  const plage = (x: PlanningDemande) =>
    x.type === "ECHANGE" ? [x.nuit, x.nuit] : x.type === "PERIODE" ? [x.premiereNuit, x.derniereNuit] : [null, null];
  const [a, b] = plage(d);
  if (!a || !b) return { enAttente: 0 };
  return {
    enAttente: all.filter((o) => {
      if (o.id === id) return false;
      const [c, e] = plage(o);
      return c && e ? chevauche(a, b, c, e) : false;
    }).length,
  };
}

async function demandePourMembre(actor: SessionUser | null, demandeId: string) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.planningDemande.findUnique({ where: { id: demandeId } });
  if (!d) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  return { d, me };
}

/**
 * Réponse Oui ou Non. Seul l'autre parent répond : jamais celui qui a proposé.
 * Deux réponses simultanées : une seule compte (mise à jour conditionnelle).
 */
export async function repondreDemande(actor: SessionUser | null, demandeId: string, accepte: boolean) {
  const { d, me } = await demandePourMembre(actor, demandeId);
  if (d.proposeeParId === me.id) throw new ValidationError("erreurs.reponsePropre");
  if (d.statut !== "PROPOSEE") throw new ValidationError("erreurs.dejaRepondu");
  const statut = accepte ? "ACCEPTEE" : "REFUSEE";
  await db.$transaction(async (tx) => {
    const r = await tx.planningDemande.updateMany({
      where: { id: d.id, statut: "PROPOSEE" },
      data: { statut, reponduParId: me.id, reponduLe: new Date() },
    });
    if (r.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, d.groupId, me.id, accepte ? "planning.acceptee" : "planning.refusee", { demande: d.id });
  });
}

/** Annulation d'une demande en attente, par celui qui l'a proposée. */
export async function annulerDemande(actor: SessionUser | null, demandeId: string) {
  const { d, me } = await demandePourMembre(actor, demandeId);
  if (d.proposeeParId !== me.id) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    const r = await tx.planningDemande.updateMany({
      where: { id: d.id, statut: "PROPOSEE" },
      data: { statut: "ANNULEE", annuleeLe: new Date() },
    });
    if (r.count !== 1) throw new ValidationError("erreurs.dejaRepondu");
    await appendJournal(tx, d.groupId, me.id, "planning.annulee", { demande: d.id });
  });
}

/** Une seule relance manuelle (le rappel automatique arrive avec les envois, étape 3). */
export async function relancerDemande(actor: SessionUser | null, demandeId: string) {
  const { d, me } = await demandePourMembre(actor, demandeId);
  if (d.proposeeParId !== me.id) throw new NotFoundError();
  const r = await db.planningDemande.updateMany({
    where: { id: d.id, statut: "PROPOSEE", relances: 0 },
    data: { relances: 1, derniereRelance: new Date() },
  });
  if (r.count !== 1) throw new ValidationError("erreurs.dejaRelance");
  await db.$transaction((tx) => appendJournal(tx, d.groupId, me.id, "planning.relance", { demande: d.id }));
}

/* ------------------------------------------------------------------ */
/* Réglages                                                            */
/* ------------------------------------------------------------------ */

/** Couleurs du planning : seulement pour mon affichage. Deux couleurs identiques sont refusées. */
export async function setMesCouleurs(actorIn: SessionUser | null, moi: number, autre: number) {
  const actor = requireActor(actorIn);
  if (!couleursValides(moi, autre)) throw new ValidationError("erreurs.couleursIdentiques");
  await db.user.update({ where: { id: actor.id }, data: { couleurMoi: moi, couleurAutre: autre } });
}

export async function getMesCouleurs(actorIn: SessionUser | null) {
  const actor = requireActor(actorIn);
  const u = await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { couleurMoi: true, couleurAutre: true } });
  return { moi: u.couleurMoi, autre: u.couleurAutre };
}

/** Région scolaire du groupe (zones A, B, C en France). L'autre parent est informé par le journal. */
export async function setRegionScolaire(actor: SessionUser | null, groupId: string, region: string | null) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const clean = region?.trim().toUpperCase().slice(0, 10) || null;
  await db.$transaction(async (tx) => {
    await tx.coparentGroup.update({ where: { id: groupId }, data: { schoolRegion: clean } });
    await appendJournal(tx, groupId, me.id, "groupe.region_scolaire", { region: clean });
  });
}

/* ------------------------------------------------------------------ */
/* Vacances                                                            */
/* ------------------------------------------------------------------ */

/** Vacances visibles pour le groupe : officielles (pays + région) et propres au groupe, à venir. */
export async function listVacances(actor: SessionUser | null, groupId: string) {
  await requireMember(actor, groupId, "planning.voir");
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  const today = civilDateInZone(new Date(), g.timeZone);
  const rows = await db.vacances.findMany({
    where: {
      OR: [{ groupId }, ...(g.schoolRegion ? [{ groupId: null, countryCode: g.countryCode, region: g.schoolRegion }] : [])],
      derniereNuit: { gte: today },
    },
    orderBy: { premiereNuit: "asc" },
    take: 20,
  });
  return {
    region: g.schoolRegion,
    vacances: rows.map((v) => ({
      id: v.id,
      libelle: v.libelle,
      premiereNuit: v.premiereNuit,
      derniereNuit: v.derniereNuit,
      nuits: countNights(v.premiereNuit, v.derniereNuit),
      relaisPropose: relaisMilieu(v.premiereNuit, v.derniereNuit),
      officielle: v.groupId === null,
    })),
  };
}

/** Saisie à la main d'une période de vacances pour le groupe (partout où il n'y a pas de source officielle). */
export async function ajouterVacances(
  actor: SessionUser | null,
  groupId: string,
  input: { libelle: string; premiereNuit: string; derniereNuit: string },
) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const libelle = input.libelle.trim().slice(0, 80);
  if (!libelle || !civil.safeParse(input.premiereNuit).success || !civil.safeParse(input.derniereNuit).success) {
    throw new ValidationError();
  }
  if (toEpochDay(input.derniereNuit) < toEpochDay(input.premiereNuit)) throw new ValidationError("erreurs.periodeInvalide");
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  await db.vacances.create({
    data: {
      countryCode: g.countryCode,
      groupId,
      libelle,
      premiereNuit: input.premiereNuit,
      derniereNuit: input.derniereNuit,
      source: "manuel",
    },
  });
  await db.$transaction((tx) => appendJournal(tx, groupId, me.id, "vacances.ajoutees", { libelle }));
}

/** Import d'un fichier iCal de vacances pour le groupe. Retourne le nombre de périodes ajoutées. */
export async function importerVacancesIcal(actor: SessionUser | null, groupId: string, texte: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  if (texte.length > 500_000) throw new ValidationError();
  const periodes = periodesDepuisIcal(texte).slice(0, 100);
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  await db.$transaction(async (tx) => {
    await tx.vacances.deleteMany({ where: { groupId, source: "ical" } });
    await tx.vacances.createMany({
      data: periodes.map((p) => ({
        countryCode: g.countryCode,
        groupId,
        libelle: p.libelle,
        premiereNuit: p.premiereNuit,
        derniereNuit: p.derniereNuit,
        source: "ical",
      })),
    });
    await appendJournal(tx, groupId, me.id, "vacances.importees", { nombre: periodes.length });
  });
  return periodes.length;
}
