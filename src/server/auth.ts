import "server-only";
import { z } from "zod";
import { db } from "./db";
import { hashSecret, randomCode, randomToken, safeEqual } from "./crypto";
import { getEmailSender } from "./email";
import { RateLimitError, UnauthenticatedError, ValidationError, NotFoundError } from "./errors";
import { emailCodeMessage } from "./email/templates";
import { accesAutorise } from "@/lib/acces";

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_CODES_PER_EMAIL = 5;
const MAX_CODES_PER_IP = 20;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = "duonid_session";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));

export function normalizeEmail(raw: string): string {
  const r = emailSchema.safeParse(raw);
  if (!r.success) throw new ValidationError("erreurs.emailInvalide");
  return r.data;
}

/** Envoie un code de connexion. Ne révèle jamais si l'adresse a déjà un compte. */
export async function requestLoginCode(input: { email: string; ip: string | null; locale: string }): Promise<void> {
  const email = normalizeEmail(input.email);
  if (!accesAutorise(email)) throw new ValidationError("erreurs.accesReserve");
  const since = new Date(Date.now() - WINDOW_MS);
  const ipHash = input.ip ? hashSecret(input.ip, "ip") : null;
  const [byEmail, byIp] = await Promise.all([
    db.loginCode.count({ where: { email, createdAt: { gte: since } } }),
    ipHash ? db.loginCode.count({ where: { ipHash, createdAt: { gte: since } } }) : Promise.resolve(0),
  ]);
  if (byEmail >= MAX_CODES_PER_EMAIL || byIp >= MAX_CODES_PER_IP) throw new RateLimitError();

  const code = randomCode();
  await db.loginCode.create({
    data: { email, ipHash, codeHash: hashSecret(code, "login"), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  const user = await db.user.findUnique({ where: { email }, select: { locale: true } });
  await getEmailSender().send(await emailCodeMessage({ to: email, code, locale: user?.locale ?? input.locale }));
}

/**
 * Vérifie le code et ouvre une session. Retourne le jeton à placer dans le cookie.
 * Le dernier code envoyé est le seul valable.
 */
export async function verifyLoginCode(input: {
  email: string;
  code: string;
  device: string | null;
  locale: string;
}): Promise<{ token: string; userId: string; isNew: boolean }> {
  const email = normalizeEmail(input.email);
  const code = input.code.replace(/\s/g, "");
  if (!accesAutorise(email)) throw new ValidationError("erreurs.accesReserve");
  if (!/^\d{6}$/.test(code)) throw new ValidationError("erreurs.codeInvalide");

  const last = await db.loginCode.findFirst({ where: { email }, orderBy: { createdAt: "desc" } });
  if (!last || last.consumedAt || last.expiresAt < new Date()) throw new ValidationError("erreurs.codeExpire");
  if (last.attempts >= CODE_MAX_ATTEMPTS) throw new RateLimitError();

  // Incrément atomique avant comparaison : deux essais simultanés comptent tous les deux.
  await db.loginCode.update({ where: { id: last.id }, data: { attempts: { increment: 1 } } });
  if (!safeEqual(last.codeHash, hashSecret(code, "login"))) throw new ValidationError("erreurs.codeInvalide");

  const consumed = await db.loginCode.updateMany({
    where: { id: last.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) throw new ValidationError("erreurs.codeExpire");

  const existing = await db.user.findUnique({ where: { email } });
  const user =
    existing ??
    (await db.user.create({ data: { email, emailVerifiedAt: new Date(), locale: input.locale } }));
  if (existing && !existing.emailVerifiedAt) {
    await db.user.update({ where: { id: existing.id }, data: { emailVerifiedAt: new Date() } });
  }
  await claimInvitations(user.id, email);

  const token = randomToken();
  await db.session.create({
    data: {
      userId: user.id,
      tokenHash: hashSecret(token, "session"),
      device: input.device?.slice(0, 120) ?? null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return { token, userId: user.id, isNew: !existing };
}

/** Rattache les invitations en attente (parent ou proche) à l'adresse confirmée. */
async function claimInvitations(userId: string, email: string): Promise<void> {
  const pending = await db.groupMember.findMany({
    where: { contactEmail: email, userId: null, removedAt: null },
  });
  for (const m of pending) {
    // Ne jamais se rattacher à un groupe dont on est déjà membre.
    const already = await db.groupMember.findFirst({
      where: { groupId: m.groupId, userId, removedAt: null },
    });
    if (already) continue;
    await db.$transaction(async (tx) => {
      await tx.groupMember.update({ where: { id: m.id }, data: { userId, joinedAt: new Date() } });
      await tx.journalEntry.create({
        data: { groupId: m.groupId, actorId: m.id, type: "parent.rejoint", payload: { role: m.role } },
      });
    });
    if (m.role === "PARENT" && m.invitedName) {
      await db.user.updateMany({ where: { id: userId, displayName: null }, data: { displayName: m.invitedName } });
    }
  }
}

export interface SessionUser {
  id: string;
  sessionId: string;
  email: string;
  displayName: string | null;
  locale: string;
  countryCode: string | null;
  timeZone: string | null;
}

/** Retrouve l'utilisateur d'un jeton de session, ou null. Chaque appel relit la base. */
export async function getSessionUser(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: hashSecret(token, "session") },
    include: { user: true },
  });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  // Mise à jour de « vu pour la dernière fois » au plus une fois par heure.
  if (Date.now() - s.lastSeenAt.getTime() > 60 * 60 * 1000) {
    await db.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  }
  const u = s.user;
  return {
    id: u.id,
    sessionId: s.id,
    email: u.email,
    displayName: u.displayName,
    locale: u.locale,
    countryCode: u.countryCode,
    timeZone: u.timeZone,
  };
}

export async function listSessions(actor: SessionUser) {
  return db.session.findMany({
    where: { userId: actor.id, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, device: true, createdAt: true, lastSeenAt: true },
    orderBy: { lastSeenAt: "desc" },
  });
}

/** Ferme une session. Une personne ne peut fermer que les siennes. */
export async function revokeSession(actor: SessionUser | null, sessionId: string): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const r = await db.session.updateMany({
    where: { id: sessionId, userId: actor.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (r.count !== 1) throw new NotFoundError();
}

export async function revokeOtherSessions(actor: SessionUser): Promise<number> {
  const r = await db.session.updateMany({
    where: { userId: actor.id, revokedAt: null, id: { not: actor.sessionId } },
    data: { revokedAt: new Date() },
  });
  return r.count;
}
