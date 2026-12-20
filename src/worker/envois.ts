/**
 * File d'envoi des e-mails liés aux demandes (demande, rappel automatique, relance).
 * Partagé par le serveur web (planification) et le worker (traitement).
 * Chaque envoi est réservé avant d'être traité : rejouer la tâche n'envoie rien deux fois.
 */
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { hashSecret, randomToken } from "../lib/secret";
import { civilDateInZone } from "../lib/dates";
import { prochainCreneau, rappelLendemain } from "../lib/dates/heures";
import type { EmailSender } from "../lib/email";
import type { NotificationPush, PushSender } from "../lib/push";
import { decrireDemande, emailDemande, emailMessage, texteMessage, traducteur } from "../lib/email/modeles";
import { FALLBACK_LOCALE } from "../i18n/locales";

type Db = PrismaClient | Prisma.TransactionClient;

export const LIEN_TTL_MS = 30 * 24 * 3600 * 1000;
const MAX_ENVOIS_GROUPE_24H = 40;
const MAX_ECHECS = 5;

export function hashEmailArret(email: string): string {
  return hashSecret(email.toLowerCase(), "arret-email");
}

/** Lien d'arrêt des e-mails : signé, propre à un envoi. */
export function jetonArret(envoiId: string): string {
  return `${envoiId}.${hashSecret(envoiId, "arret")}`;
}

/** Coordonnées utiles d'un parent : adresse confirmée ou connue, langue, fuseau, prénom. */
export async function infosDestinataire(db: Db, memberId: string) {
  const m = await db.groupMember.findUniqueOrThrow({
    where: { id: memberId },
    include: { user: { select: { email: true, locale: true, timeZone: true, displayName: true } }, group: true },
  });
  return {
    member: m,
    email: m.user?.email ?? m.emailVerifie ?? m.contactEmail ?? null,
    emailConfirme: m.user?.email ?? m.emailVerifie ?? null,
    locale: m.user?.locale ?? m.inviteLocale ?? FALLBACK_LOCALE,
    timeZone: m.user?.timeZone ?? m.group.timeZone,
    nom: m.user?.displayName ?? m.invitedName ?? "",
  };
}

/** La demande change-t-elle quelque chose aujourd'hui ? Alors les heures calmes ne s'appliquent pas. */
function concerneAujourdhui(d: { nuit: string | null; premiereNuit: string | null; debut: string | null }, aujourdhui: string): boolean {
  return [d.nuit, d.premiereNuit, d.debut].includes(aujourdhui);
}

/**
 * Planifie l'e-mail d'une nouvelle demande et le rappel du lendemain à 18 h.
 * Sans adresse connue, rien n'est planifié : le demandeur partage le lien lui-même.
 */
export async function planifierEnvoisDemande(db: Db, demandeId: string, destinataireId: string, now = new Date()): Promise<boolean> {
  const d = await db.planningDemande.findUniqueOrThrow({ where: { id: demandeId }, include: { group: true } });
  const dest = await infosDestinataire(db, destinataireId);
  if (!dest.email) return false;
  if (await db.arretEmail.findUnique({ where: { emailHash: hashEmailArret(dest.email) } })) return false;
  const recents = await db.envoi.count({ where: { groupId: d.groupId, createdAt: { gte: new Date(now.getTime() - 24 * 3600 * 1000) } } });
  if (recents >= MAX_ENVOIS_GROUPE_24H) return false;
  const urgent = concerneAujourdhui(d, civilDateInZone(now, d.group.timeZone));
  const base = { groupId: d.groupId, demandeId, memberId: destinataireId, email: dest.email };
  await db.envoi.createMany({
    data: [
      { ...base, type: "demande", prevuPour: prochainCreneau(now, dest.timeZone, urgent) },
      { ...base, type: "rappel", prevuPour: rappelLendemain(now, dest.timeZone) },
    ],
  });
  return true;
}

/** Relance manuelle par e-mail, si l'adresse est connue. */
export async function planifierRelance(db: Db, demandeId: string, destinataireId: string, now = new Date()): Promise<boolean> {
  const d = await db.planningDemande.findUniqueOrThrow({ where: { id: demandeId }, include: { group: true } });
  const dest = await infosDestinataire(db, destinataireId);
  if (!dest.email) return false;
  if (await db.arretEmail.findUnique({ where: { emailHash: hashEmailArret(dest.email) } })) return false;
  const urgent = concerneAujourdhui(d, civilDateInZone(now, d.group.timeZone));
  await db.envoi.create({
    data: {
      groupId: d.groupId,
      demandeId,
      memberId: destinataireId,
      email: dest.email,
      type: "relance",
      prevuPour: prochainCreneau(now, dest.timeZone, urgent),
    },
  });
  return true;
}

/** E-mail d'information (carnet, nouvelles, programme), si l'adresse est connue et n'a pas tout arrêté. */
export async function planifierEnvoiMessage(db: Db, messageId: string, destinataireId: string, urgent = false, now = new Date()): Promise<boolean> {
  const m = await db.message.findUniqueOrThrow({ where: { id: messageId } });
  const dest = await infosDestinataire(db, destinataireId);
  if (!dest.email) return false;
  if (await db.arretEmail.findUnique({ where: { emailHash: hashEmailArret(dest.email) } })) return false;
  const recents = await db.envoi.count({ where: { groupId: m.groupId, createdAt: { gte: new Date(now.getTime() - 24 * 3600 * 1000) } } });
  if (recents >= MAX_ENVOIS_GROUPE_24H) return false;
  await db.envoi.create({
    data: {
      groupId: m.groupId,
      messageId,
      memberId: destinataireId,
      email: dest.email,
      type: "info",
      prevuPour: prochainCreneau(now, dest.timeZone, urgent),
    },
  });
  return true;
}

/** Annule les envois en attente d'une demande (réponse, annulation). */
export async function annulerEnvois(db: Db, demandeId: string): Promise<void> {
  await db.envoi.updateMany({ where: { demandeId, envoyeLe: null, annuleLe: null }, data: { annuleLe: new Date() } });
}

export interface ConfigEnvoi {
  appUrl: string;
  appName: string;
}

/**
 * Canal : push si l'appli est installée (au moins un appareil abonné l'a reçu), sinon e-mail.
 * Les abonnements refusés par le service de push sont supprimés.
 */
async function essayerPush(db: Db, push: PushSender | null | undefined, userId: string | null, n: NotificationPush): Promise<boolean> {
  if (!push || !userId) return false;
  const abonnements = await db.pushAbonnement.findMany({ where: { userId } });
  let recu = false;
  for (const a of abonnements) {
    try {
      const r = await push.envoyer(a, n);
      if (r === "expire") await db.pushAbonnement.delete({ where: { id: a.id } }).catch(() => undefined);
      else {
        recu = true;
        await db.pushAbonnement.update({ where: { id: a.id }, data: { dernierLe: new Date() } });
      }
    } catch {
      console.error("push_echec", JSON.stringify({ abonnement: a.id }));
    }
  }
  return recu;
}

/** Traite les envois arrivés à échéance. Retourne le nombre de notifications parties (push ou e-mail). */
export async function traiterEnvois(
  db: PrismaClient,
  sender: EmailSender,
  cfg: ConfigEnvoi,
  now = new Date(),
  /** Pour les tests : limiter à un groupe. */
  groupId?: string,
  push?: PushSender | null,
): Promise<number> {
  const dus = await db.envoi.findMany({
    where: {
      ...(groupId ? { groupId } : {}),
      prevuPour: { lte: now },
      envoyeLe: null,
      annuleLe: null,
      echecDefinitif: null,
      OR: [{ enCoursDepuis: null }, { enCoursDepuis: { lt: new Date(now.getTime() - 10 * 60 * 1000) } }],
    },
    orderBy: { prevuPour: "asc" },
    take: 50,
  });
  let partis = 0;
  for (const e of dus) {
    const reserve = await db.envoi.updateMany({
      where: { id: e.id, envoyeLe: null, annuleLe: null, enCoursDepuis: e.enCoursDepuis },
      data: { enCoursDepuis: now },
    });
    if (reserve.count !== 1) continue;

    const dest = await infosDestinataire(db, e.memberId);
    const arrete = await db.arretEmail.findUnique({ where: { emailHash: hashEmailArret(e.email) } });
    if (e.messageId) {
      // Message d'information : pas de lien de réponse, seulement l'appli et le lien d'arrêt.
      const m = await db.message.findUnique({ where: { id: e.messageId } });
      if (!m || dest.member.removedAt || arrete || dest.email !== e.email) {
        await db.envoi.update({ where: { id: e.id }, data: { annuleLe: now } });
        continue;
      }
      const auteur = await infosDestinataire(db, m.auteurId);
      const texte = texteMessage(dest.locale, m.type, m.payload as Record<string, unknown>, auteur.nom);
      if (await essayerPush(db, push, dest.member.userId, { titre: cfg.appName, texte, url: "/", tag: m.id })) {
        await db.envoi.update({ where: { id: e.id }, data: { envoyeLe: new Date(), canal: "push" } });
        partis += 1;
        continue;
      }
      try {
        await sender.send(
          emailMessage({
            locale: dest.locale,
            to: e.email,
            auteur: auteur.nom,
            texte,
            url: `${cfg.appUrl}/`,
            stop: `${cfg.appUrl}/arret/${jetonArret(e.id)}`,
            app: cfg.appName,
            idempotencyKey: e.id,
          }),
        );
        await db.envoi.update({ where: { id: e.id }, data: { envoyeLe: new Date(), canal: "email" } });
        partis += 1;
      } catch {
        await echec(db, e, now);
      }
      continue;
    }
    const d = e.demandeId ? await db.planningDemande.findUnique({ where: { id: e.demandeId } }) : null;
    // L'adresse a changé, la demande est traitée, le parent est retiré ou a tout arrêté : on n'envoie rien.
    if (!d || d.statut !== "PROPOSEE" || dest.member.removedAt || arrete || dest.email !== e.email) {
      await db.envoi.update({ where: { id: e.id }, data: { annuleLe: now } });
      continue;
    }
    const auteur = await infosDestinataire(db, d.proposeeParId);
    const quoi = decrireDemande(dest.locale, d, e.memberId, auteur.nom);
    const tm = traducteur(dest.locale, "email");
    const titre = e.type === "demande" ? tm("demandeSujet", { auteur: auteur.nom }) : tm("rappelSujet", { auteur: auteur.nom });
    // Avec un compte et l'appli installée, la réponse se fait dans l'appli : pas de lien à créer.
    if (await essayerPush(db, push, dest.member.userId, { titre, texte: quoi, url: "/planning", tag: d.id, urgent: concerneAujourdhui(d, civilDateInZone(now, dest.member.group.timeZone)) })) {
      await db.envoi.update({ where: { id: e.id }, data: { envoyeLe: new Date(), canal: "push" } });
      partis += 1;
      continue;
    }
    const token = randomToken();
    const lien = await db.reponseLien.create({
      data: {
        demandeId: d.id,
        memberId: e.memberId,
        canal: "email",
        email: e.email,
        tokenHash: hashSecret(token, "lien"),
        expiresAt: new Date(now.getTime() + LIEN_TTL_MS),
      },
    });
    try {
      await sender.send(
        emailDemande({
          locale: dest.locale,
          to: e.email,
          type: e.type as "demande" | "rappel" | "relance",
          auteur: auteur.nom,
          quoi,
          url: `${cfg.appUrl}/r/${token}`,
          stop: `${cfg.appUrl}/arret/${jetonArret(e.id)}`,
          app: cfg.appName,
          idempotencyKey: e.id,
        }),
      );
      await db.envoi.update({ where: { id: e.id }, data: { envoyeLe: new Date(), canal: "email" } });
      partis += 1;
    } catch {
      await db.reponseLien.update({ where: { id: lien.id }, data: { revokedAt: now } });
      await echec(db, e, now);
    }
  }
  return partis;
}

/** Réessai avec attente croissante, puis échec définitif affiché au demandeur. */
async function echec(db: PrismaClient, e: { id: string; echecs: number; type: string }, now: Date) {
  const echecs = e.echecs + 1;
  await db.envoi.update({
    where: { id: e.id },
    data: {
      echecs,
      enCoursDepuis: null,
      prevuPour: new Date(now.getTime() + 5 * 60 * 1000 * 2 ** e.echecs),
      echecDefinitif: echecs >= MAX_ECHECS ? now : null,
    },
  });
  console.error("envoi_echec", JSON.stringify({ type: e.type, echecs }));
}
