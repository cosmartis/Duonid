import "server-only";
import { db } from "./db";
import type { SessionUser } from "./auth";
import { AppError, UnauthenticatedError } from "./errors";
import { newsletterDepuisEnv, type Newsletter } from "@/lib/newsletter";

let fournisseur: Newsletter | null = null;

function getNewsletter(): Newsletter {
  fournisseur ??= newsletterDepuisEnv();
  return fournisseur;
}

/** Pour les tests : remplacer le fournisseur. */
export function setNewsletter(n: Newsletter | null): void {
  fournisseur = n;
}

/** Date du consentement à la newsletter, ou null. */
export async function getMaNewsletter(actor: SessionUser | null): Promise<Date | null> {
  if (!actor) throw new UnauthenticatedError();
  const u = await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { newsletterLe: true } });
  return u.newsletterLe;
}

/**
 * Inscription ou désinscription, toujours par un choix explicite de la personne (case à cocher).
 * La date du consentement est gardée comme preuve. Seuls l'e-mail du compte et le prénom affiché
 * sont transmis au prestataire, jamais une donnée de la famille.
 */
export async function setMaNewsletter(actor: SessionUser | null, oui: boolean): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  try {
    if (oui) await getNewsletter().inscrire({ email: actor.email, prenom: actor.displayName });
    else await getNewsletter().desinscrire(actor.email);
  } catch (e) {
    console.error("newsletter_error", e instanceof Error ? e.message : "unknown");
    throw new AppError("erreurs.newsletterIndisponible", 503);
  }
  await db.user.update({ where: { id: actor.id }, data: { newsletterLe: oui ? new Date() : null } });
}
