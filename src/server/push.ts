import "server-only";
import { z } from "zod";
import { db } from "./db";
import type { SessionUser } from "./auth";
import { UnauthenticatedError, ValidationError } from "./errors";
import { pushDepuisEnv, type PushSender } from "@/lib/push";

/**
 * Abonnements push de l'utilisateur (un par appareil où l'appli est installée).
 * Chaque utilisateur ne gère que ses propres appareils.
 */

let fournisseur: PushSender | null | undefined;
export function getPush(): PushSender | null {
  if (fournisseur === undefined) fournisseur = pushDepuisEnv();
  return fournisseur;
}

const MAX_APPAREILS = 10;

const abonnementSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{40,200}={0,2}$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{10,60}={0,2}$/),
});

function requireActor(a: SessionUser | null): SessionUser {
  if (!a) throw new UnauthenticatedError();
  return a;
}

/** Clé publique à donner au navigateur ; null si le push n'est pas disponible. */
export function clePubliquePush(): string | null {
  return getPush()?.clePublique ?? null;
}

export async function abonnerPush(actorIn: SessionUser | null, raw: z.input<typeof abonnementSchema>) {
  const actor = requireActor(actorIn);
  const p = abonnementSchema.safeParse(raw);
  if (!p.success) throw new ValidationError();
  // Un même appareil passé à un autre compte : il ne reçoit plus que les notifications du nouveau.
  await db.pushAbonnement.upsert({
    where: { endpoint: p.data.endpoint },
    create: { userId: actor.id, ...p.data },
    update: { userId: actor.id, p256dh: p.data.p256dh, auth: p.data.auth },
  });
  const anciens = await db.pushAbonnement.findMany({ where: { userId: actor.id }, orderBy: { createdAt: "desc" }, skip: MAX_APPAREILS, select: { id: true } });
  if (anciens.length) await db.pushAbonnement.deleteMany({ where: { id: { in: anciens.map((a) => a.id) } } });
}

export async function desabonnerPush(actorIn: SessionUser | null, endpoint: string) {
  const actor = requireActor(actorIn);
  await db.pushAbonnement.deleteMany({ where: { userId: actor.id, endpoint } });
}

/** Nombre d'appareils abonnés (pour afficher l'état dans Réglages). */
export async function nombreAppareilsPush(actorIn: SessionUser | null): Promise<number> {
  const actor = requireActor(actorIn);
  return db.pushAbonnement.count({ where: { userId: actor.id } });
}
