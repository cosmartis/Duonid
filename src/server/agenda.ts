import "server-only";
import { db } from "./db";
import { env } from "./env";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import type { SessionUser } from "./auth";
import { hashSecret, randomToken } from "@/lib/secret";
import { addDays, civilDateInZone } from "@/lib/dates";
import { resoudrePlage } from "@/lib/planning/resolution";
import { blocsConsecutifs, genererIcs } from "@/lib/agenda/ics";
import { traducteur } from "@/lib/email/modeles";
import { FALLBACK_LOCALE } from "@/i18n/locales";
import { donneesAcceptees } from "./planning-donnees";

/**
 * Agenda Google ou Apple par lien d'abonnement privé et révocable (un par parent et par groupe).
 * Réservé aux parents : pour un proche, un simple lien ne suffit pas.
 * Le jeton n'est montré qu'une fois ; il est stocké haché.
 */

const JOURS_PASSES = 31;
const JOURS_A_VENIR = 365;

function urls(token: string) {
  const https = `${env.appUrl}/agenda/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/render?${new URLSearchParams({ cid: webcal })}`,
  };
}

/** Crée un nouveau lien ; l'ancien cesse aussitôt de fonctionner. */
export async function creerLienAgenda(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.voir");
  const token = randomToken();
  await db.$transaction(async (tx) => {
    await tx.agendaLien.updateMany({ where: { memberId: me.id, groupId, revoqueLe: null }, data: { revoqueLe: new Date() } });
    await tx.agendaLien.create({ data: { memberId: me.id, groupId, tokenHash: hashSecret(token, "agenda") } });
    await appendJournal(tx, groupId, me.id, "agenda.lien", {});
  });
  return urls(token);
}

export async function revoquerLienAgenda(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.voir");
  const r = await db.agendaLien.updateMany({ where: { memberId: me.id, groupId, revoqueLe: null }, data: { revoqueLe: new Date() } });
  if (r.count) await appendJournal(db, groupId, me.id, "agenda.coupe", {});
}

export async function etatLienAgenda(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.voir");
  const l = await db.agendaLien.findFirst({ where: { memberId: me.id, groupId, revoqueLe: null }, orderBy: { createdAt: "desc" } });
  return l ? { creeLe: l.createdAt, dernierLe: l.dernierLe } : null;
}

/** Contenu de l'agenda pour un jeton valide, dans la langue du parent. null si le lien n'existe plus. */
export async function agendaIcs(token: string, maintenant = new Date()): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const l = await db.agendaLien.findUnique({ where: { tokenHash: hashSecret(token, "agenda") } });
  if (!l || l.revoqueLe) return null;
  const m = await db.groupMember.findUnique({
    where: { id: l.memberId },
    include: { user: { select: { locale: true } }, group: { include: { children: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } } } } },
  });
  if (!m || m.removedAt || m.role !== "PARENT" || m.groupId !== l.groupId) return null;
  await db.agendaLien.update({ where: { id: l.id }, data: { dernierLe: maintenant } });

  const g = m.group;
  const aujourdhui = civilDateInZone(maintenant, g.timeZone);
  const data = await donneesAcceptees(g.id);
  const noms = new Map(data.parents.map((p) => [p.id, p.nom]));
  const nuits = resoudrePlage(addDays(aujourdhui, -JOURS_PASSES), addDays(aujourdhui, JOURS_A_VENIR), data).map((n) => ({
    nuit: n.nuit,
    parent: n.parent,
    nom: n.parent ? (noms.get(n.parent) ?? "") : "",
  }));
  const t = traducteur(m.user?.locale ?? FALLBACK_LOCALE, "agenda");
  const domaine = new URL(env.appUrl).hostname;
  // Identifiants d'événements opaques : ni l'identifiant du groupe ni celui des parents n'y figurent.
  const opaque = (s: string) => hashSecret(s, "agenda-uid").slice(0, 16);
  return genererIcs({
    nomAgenda: t("nom", { app: env.appName, enfants: g.children.map((c) => c.displayName).join(", ") }),
    domaine,
    prefixeUid: opaque(g.id),
    titre: (nom) => t("chez", { nom }),
    blocs: blocsConsecutifs(nuits).map((b) => ({ ...b, parent: opaque(b.parent) })),
    maintenant,
  });
}
