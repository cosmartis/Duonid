import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import { addDays, civilDateInZone, parseCivil, toEpochDay, type CivilDate } from "@/lib/dates";
import { resoudrePlage } from "@/lib/planning/resolution";
import { donneesAcceptees } from "./planning-donnees";
import { planifierEnvoiMessage } from "@/worker/envois";

/** Infos utiles proposées pour chaque enfant (libellés traduits ; valeurs libres). */
export const CLES_INFOS = ["ecole", "allergies", "medecin", "vetements", "autre"] as const;

const civil = z.string().refine((s) => {
  try {
    parseCivil(s);
    return true;
  } catch {
    return false;
  }
});
const texteCourt = (max: number) => z.string().trim().min(1).max(max);
const optionnel = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => v || null);

async function contexteGroupe(groupId: string) {
  const g = await db.coparentGroup.findUniqueOrThrow({
    where: { id: groupId },
    include: { children: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } } },
  });
  return { g, aujourdhui: civilDateInZone(new Date(), g.timeZone) };
}

async function enfantDuGroupe(groupId: string, childId: string | null | undefined) {
  if (!childId) return null;
  const c = await db.child.findFirst({ where: { id: childId, groupId, archivedAt: null } });
  if (!c) throw new ValidationError();
  return c;
}

/** Envoie un message d'information à l'autre parent (affiché dans l'appli, e-mail si l'adresse est connue). */
async function messageAuAutre(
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

/* ------------------------------------------------------------------ */
/* Lecture                                                             */
/* ------------------------------------------------------------------ */

/** Écran Enfants. Les proches voient seulement le programme (activités). */
export async function getEnfants(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "activites.voir");
  const estParent = me.role === "PARENT";
  const { g, aujourdhui } = await contexteGroupe(groupId);
  const noms = new Map(g.children.map((c) => [c.id, c.displayName]));
  const fin = addDays(aujourdhui, 44);
  const data = await donneesAcceptees(groupId);
  const nuits = new Map(resoudrePlage(aujourdhui, fin, data).map((n) => [n.nuit, n.parent]));
  const parents = new Map(data.parents.map((p) => [p.id, p.nom]));

  const activites = await db.activite.findMany({ where: { groupId, retireeLe: null }, orderBy: { date: "asc" } });
  const occurrences: Array<{
    id: string;
    titre: string;
    enfant: string | null;
    date: CivilDate;
    heure: string | null;
    lieu: string | null;
    affaires: string | null;
    hebdo: boolean;
    accompagnateur: { estMoi: boolean | null; nom: string | null };
  }> = [];
  for (const a of activites) {
    if (a.childId && !noms.has(a.childId)) continue; // enfant archivé
    let d = a.date;
    if (a.hebdo && toEpochDay(d) < toEpochDay(aujourdhui)) {
      d = addDays(d, Math.ceil((toEpochDay(aujourdhui) - toEpochDay(d)) / 7) * 7);
    }
    for (; toEpochDay(d) <= toEpochDay(fin); d = addDays(d, 7)) {
      if (toEpochDay(d) >= toEpochDay(aujourdhui)) {
        // Le parent du jour est celui qui a les enfants la nuit de cette date.
        const p = nuits.get(d) ?? null;
        occurrences.push({
          id: a.id,
          titre: a.titre,
          enfant: a.childId ? (noms.get(a.childId) ?? null) : null,
          date: d,
          heure: a.heure,
          lieu: a.lieu,
          affaires: a.affaires,
          hebdo: a.hebdo,
          accompagnateur: { estMoi: estParent && p ? p === me.id : null, nom: p ? (parents.get(p) ?? null) : null },
        });
      }
      if (!a.hebdo) break;
    }
  }
  occurrences.sort((x, y) => toEpochDay(x.date) - toEpochDay(y.date) || (x.heure ?? "").localeCompare(y.heure ?? ""));

  const base = {
    role: me.role,
    monId: me.id,
    aujourdhui,
    enfants: g.children.map((c) => ({ id: c.id, nom: c.displayName })),
    activites: occurrences.slice(0, 30),
    ceSoirChezMoi: estParent ? (nuits.get(aujourdhui) ?? null) === me.id : null,
    ceSoirParent: nuits.get(aujourdhui) ?? null,
  };
  if (!estParent) return { ...base, devoirs: [], infos: {}, messages: [] };

  const [devoirs, infos, messages] = await Promise.all([
    db.devoir.findMany({
      where: { groupId, OR: [{ faitLe: null }, { faitLe: { gte: new Date(Date.now() - 14 * 24 * 3600 * 1000) } }] },
      orderBy: { pourLe: "asc" },
    }),
    db.infoEnfant.findMany({ where: { groupId } }),
    db.message.findMany({ where: { groupId }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const infosParEnfant: Record<string, Record<string, string>> = {};
  for (const i of infos) (infosParEnfant[i.childId] ??= {})[i.cle] = i.valeur;
  return {
    ...base,
    devoirs: devoirs
      .filter((d) => noms.has(d.childId))
      .map((d) => ({ id: d.id, childId: d.childId, enfant: noms.get(d.childId)!, texte: d.texte, pourLe: d.pourLe, fait: Boolean(d.faitLe) })),
    infos: infosParEnfant,
    messages: messages.map((m) => ({
      id: m.id,
      type: m.type,
      payload: m.payload as Record<string, unknown>,
      deMoi: m.auteurId === me.id,
      auteur: parents.get(m.auteurId) ?? "",
      lu: Boolean(m.luLe),
      repondu: Boolean(m.reponduLe),
      createdAt: m.createdAt,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Activités                                                           */
/* ------------------------------------------------------------------ */

export const activiteSchema = z.object({
  childId: z.string().optional().nullable(),
  titre: texteCourt(40),
  date: civil,
  hebdo: z.boolean(),
  heure: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  lieu: optionnel(40),
  affaires: optionnel(50),
});

export async function ajouterActivite(actor: SessionUser | null, groupId: string, raw: z.input<typeof activiteSchema>) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const r = activiteSchema.safeParse(raw);
  if (!r.success) throw new ValidationError();
  const a = r.data;
  const { aujourdhui } = await contexteGroupe(groupId);
  if (toEpochDay(a.date) < toEpochDay(aujourdhui)) throw new ValidationError("erreurs.datePassee");
  const enfant = await enfantDuGroupe(groupId, a.childId);
  return db.$transaction(async (tx) => {
    const act = await tx.activite.create({
      data: { groupId, childId: enfant?.id ?? null, titre: a.titre, date: a.date, hebdo: a.hebdo, heure: a.heure ?? null, lieu: a.lieu, affaires: a.affaires, creeParId: me.id },
    });
    await appendJournal(tx, groupId, me.id, "activite.ajoutee", { activite: act.id });
    await messageAuAutre(tx, groupId, me.id, "activite", {
      titre: a.titre,
      enfant: enfant?.displayName ?? null,
      date: a.date,
      hebdo: a.hebdo,
      heure: a.heure ?? null,
      lieu: a.lieu,
    });
    return act.id;
  });
}

export async function retirerActivite(actor: SessionUser | null, activiteId: string) {
  if (!actor) throw new UnauthenticatedError();
  const a = await db.activite.findUnique({ where: { id: activiteId } });
  if (!a) throw new NotFoundError();
  const me = await requireMember(actor, a.groupId, "famille.gerer");
  await db.$transaction(async (tx) => {
    const r = await tx.activite.updateMany({ where: { id: a.id, retireeLe: null }, data: { retireeLe: new Date() } });
    if (r.count) await appendJournal(tx, a.groupId, me.id, "activite.retiree", { activite: a.id });
  });
}

/* ------------------------------------------------------------------ */
/* Devoirs                                                             */
/* ------------------------------------------------------------------ */

export async function ajouterDevoir(actor: SessionUser | null, groupId: string, raw: { childId: string; texte: string; pourLe: string }) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const texte = texteCourt(80).safeParse(raw.texte);
  if (!texte.success || !civil.safeParse(raw.pourLe).success) throw new ValidationError();
  const enfant = await enfantDuGroupe(groupId, raw.childId);
  if (!enfant) throw new ValidationError();
  return db.$transaction(async (tx) => {
    const d = await tx.devoir.create({ data: { groupId, childId: enfant.id, texte: texte.data, pourLe: raw.pourLe, creeParId: me.id } });
    await appendJournal(tx, groupId, me.id, "devoir.ajoute", { devoir: d.id });
    await messageAuAutre(tx, groupId, me.id, "devoir", { texte: texte.data, enfant: enfant.displayName, pourLe: raw.pourLe });
    return d.id;
  });
}

export async function cocherDevoir(actor: SessionUser | null, devoirId: string, fait: boolean) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.devoir.findUnique({ where: { id: devoirId } });
  if (!d) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  await db.$transaction(async (tx) => {
    await tx.devoir.update({ where: { id: d.id }, data: fait ? { faitLe: new Date(), faitParId: me.id } : { faitLe: null, faitParId: null } });
    await appendJournal(tx, d.groupId, me.id, fait ? "devoir.fait" : "devoir.rouvert", { devoir: d.id });
  });
}

/* ------------------------------------------------------------------ */
/* Infos utiles                                                        */
/* ------------------------------------------------------------------ */

/** Modifiable par les deux parents ; chaque changement est noté au journal (ancienne et nouvelle valeur). */
export async function setInfoEnfant(actor: SessionUser | null, childId: string, cle: string, valeur: string) {
  if (!actor) throw new UnauthenticatedError();
  const c = await db.child.findUnique({ where: { id: childId } });
  if (!c) throw new NotFoundError();
  const me = await requireMember(actor, c.groupId, "famille.gerer");
  if (!(CLES_INFOS as readonly string[]).includes(cle)) throw new ValidationError();
  const v = valeur.trim().slice(0, 120);
  await db.$transaction(async (tx) => {
    const avant = await tx.infoEnfant.findUnique({ where: { childId_cle: { childId, cle } } });
    if ((avant?.valeur ?? "") === v) return;
    if (!v) await tx.infoEnfant.deleteMany({ where: { childId, cle } });
    else
      await tx.infoEnfant.upsert({
        where: { childId_cle: { childId, cle } },
        create: { groupId: c.groupId, childId, cle, valeur: v, modifieParId: me.id },
        update: { valeur: v, modifieParId: me.id },
      });
    await appendJournal(tx, c.groupId, me.id, "info.modifiee", { enfant: childId, cle, avant: avant?.valeur ?? null, apres: v || null });
  });
}

/* ------------------------------------------------------------------ */
/* Carnet de relais et nouvelles                                       */
/* ------------------------------------------------------------------ */

/** Carnet de relais : devoirs restants, sac à préparer et nouvelles, envoyés en un geste. */
export async function envoyerCarnet(actor: SessionUser | null, groupId: string, raw: { sac: string[]; nouvelles: string }) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const sac = raw.sac.map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  const nouvelles = raw.nouvelles.trim().slice(0, 500);
  const { g } = await contexteGroupe(groupId);
  const ids = new Set(g.children.map((c) => c.id));
  const devoirs = (await db.devoir.findMany({ where: { groupId, faitLe: null }, orderBy: { pourLe: "asc" } }))
    .filter((d) => ids.has(d.childId))
    .map((d) => `${g.children.find((c) => c.id === d.childId)!.displayName} : ${d.texte}`);
  if (!sac.length && !nouvelles && !devoirs.length) throw new ValidationError("erreurs.carnetVide");
  await db.$transaction(async (tx) => {
    await messageAuAutre(tx, groupId, me.id, "carnet", { devoirs, sac, nouvelles });
    await appendJournal(tx, groupId, me.id, "message.envoye", { type: "carnet" });
  });
}

/** « Bien arrivés » : envoyé tout de suite, c'est une nouvelle du jour même. */
export async function bienArrives(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const { g } = await contexteGroupe(groupId);
  await db.$transaction(async (tx) => {
    await messageAuAutre(tx, groupId, me.id, "arrives", { enfants: g.children.map((c) => c.displayName) }, true);
    await tx.message.updateMany({
      where: { groupId, type: "nouvelles", reponduLe: null, auteurId: { not: me.id } },
      data: { reponduLe: new Date() },
    });
    await appendJournal(tx, groupId, me.id, "message.envoye", { type: "arrives" });
  });
}

export async function demanderNouvelles(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const { g } = await contexteGroupe(groupId);
  const enCours = await db.message.count({ where: { groupId, auteurId: me.id, type: "nouvelles", reponduLe: null, createdAt: { gte: new Date(Date.now() - 12 * 3600 * 1000) } } });
  if (enCours) throw new ValidationError("erreurs.dejaDemande");
  await db.$transaction(async (tx) => {
    await messageAuAutre(tx, groupId, me.id, "nouvelles", { enfants: g.children.map((c) => c.displayName) }, true);
    await appendJournal(tx, groupId, me.id, "message.envoye", { type: "nouvelles" });
  });
}

/** Le destinataire a vu le message dans l'appli. L'auteur ne peut pas marquer son propre message. */
export async function marquerMessageLu(actor: SessionUser | null, messageId: string) {
  if (!actor) throw new UnauthenticatedError();
  const m = await db.message.findUnique({ where: { id: messageId } });
  if (!m) throw new NotFoundError();
  const me = await requireMember(actor, m.groupId, "famille.gerer");
  if (m.auteurId === me.id) return;
  await db.message.updateMany({ where: { id: m.id, luLe: null }, data: { luLe: new Date() } });
}

