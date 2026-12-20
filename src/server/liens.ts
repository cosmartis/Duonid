import "server-only";
import { db } from "./db";
import { env } from "./env";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { hashSecret, randomCode, randomToken, safeEqual } from "./crypto";
import { getEmailSender } from "./email";
import { normalizeEmail, type SessionUser } from "./auth";
import { NotFoundError, RateLimitError, UnauthenticatedError, ValidationError } from "./errors";
import { repondreCommeMembre } from "./demandes-interne";
import { decrireDemande, emailCodeLien, messagePartage } from "@/lib/email/modeles";
import { hashEmailArret, infosDestinataire, LIEN_TTL_MS } from "@/worker/envois";

/**
 * Réponses sans compte (section 6 du CLAUDE.md).
 * - Le lien partagé par le parent ne suffit jamais pour répondre : la première fois,
 *   l'autre parent confirme son e-mail par code ; son appareil est ensuite reconnu 90 jours.
 * - Un lien envoyé par DuoNid à l'adresse confirmée suffit.
 * - La session du demandeur ne peut jamais répondre à sa propre demande.
 * Ouvrir un lien ne valide rien : répondre exige un appui sur un bouton (requête POST).
 */

export const APPAREIL_COOKIE = "duonid_appareil";
export const APPAREIL_TTL_MS = 90 * 24 * 3600 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_MAX_ESSAIS = 5;
const FENETRE_MS = 15 * 60 * 1000;

/** Jeton du lien à partager : recalculable pour le demandeur, stocké seulement haché. */
function jetonPartage(lienId: string): string {
  return hashSecret(lienId, "jeton-partage");
}

function urlReponse(token: string): string {
  return `${env.appUrl}/r/${token}`;
}

async function lienDepuisJeton(token: string) {
  if (!token || token.length > 200) return null;
  const lien = await db.reponseLien.findUnique({
    where: { tokenHash: hashSecret(token, "lien") },
    include: { demande: true },
  });
  if (!lien || lien.revokedAt || lien.expiresAt < new Date()) return null;
  const member = await db.groupMember.findUnique({ where: { id: lien.memberId } });
  if (!member || member.removedAt || member.groupId !== lien.demande.groupId) return null;
  return lien;
}

/** Lien de partage actif d'une demande (créé au besoin). */
async function lienPartage(demandeId: string, memberId: string) {
  const actif = await db.reponseLien.findFirst({
    where: { demandeId, memberId, canal: "partage", revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (actif) return actif;
  const id = `l${randomToken().slice(0, 24)}`;
  return db.reponseLien.create({
    data: {
      id,
      demandeId,
      memberId,
      canal: "partage",
      tokenHash: hashSecret(jetonPartage(id), "lien"),
      expiresAt: new Date(Date.now() + LIEN_TTL_MS),
    },
  });
}

/* ------------------------------------------------------------------ */
/* Côté demandeur                                                      */
/* ------------------------------------------------------------------ */

export interface SuiviDemande {
  url: string;
  message: string;
  partage: boolean;
  emailEnvoye: boolean;
  vu: boolean;
  echec: boolean;
  rappelPrevu: boolean;
  emailConnu: boolean;
}

/** Suivi de mes demandes en attente : lien et message à partager, états visibles. */
export async function suiviDemandes(actor: SessionUser | null, groupId: string): Promise<Record<string, SuiviDemande>> {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const autre = await db.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: me.id } } });
  if (!autre) return {};
  const dest = await infosDestinataire(db, autre.id);
  const auteur = await infosDestinataire(db, me.id);
  const demandes = await db.planningDemande.findMany({
    where: { groupId, statut: "PROPOSEE", proposeeParId: me.id },
    include: { liens: true, envois: true },
  });
  const out: Record<string, SuiviDemande> = {};
  for (const d of demandes) {
    const lien = await lienPartage(d.id, autre.id);
    const url = urlReponse(jetonPartage(lien.id));
    const envoyes = d.envois.filter((e) => e.envoyeLe);
    out[d.id] = {
      url,
      // Le message est rédigé dans la langue de l'autre parent.
      message: messagePartage(dest.locale, {
        auteur: auteur.nom,
        quoi: decrireDemande(dest.locale, d, autre.id, auteur.nom),
        url,
        app: env.appName,
      }),
      partage: d.liens.some((l) => l.partageLe) || Boolean(lien.partageLe),
      emailEnvoye: envoyes.length > 0,
      vu: d.liens.some((l) => l.vuLe),
      echec: envoyes.length === 0 && d.envois.some((e) => e.echecDefinitif),
      rappelPrevu: d.envois.some((e) => e.type === "rappel" && !e.envoyeLe && !e.annuleLe),
      emailConnu: Boolean(dest.email),
    };
  }
  return out;
}

/**
 * Le demandeur a ouvert le partage de son téléphone. On sait que le partage a été ouvert,
 * pas que le message est parti : l'écran affiche « lien partagé », jamais « reçu ».
 */
export async function marquerPartage(actor: SessionUser | null, demandeId: string): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.planningDemande.findUnique({ where: { id: demandeId } });
  if (!d) throw new NotFoundError();
  const me = await requireMember(actor, d.groupId, "famille.gerer");
  if (d.proposeeParId !== me.id) throw new NotFoundError();
  const r = await db.reponseLien.updateMany({
    where: { demandeId, canal: "partage", revokedAt: null, partageLe: null },
    data: { partageLe: new Date() },
  });
  if (r.count) await db.$transaction((tx) => appendJournal(tx, d.groupId, me.id, "planning.lien_partage", { demande: d.id }));
}

/* ------------------------------------------------------------------ */
/* Côté destinataire (sans compte)                                     */
/* ------------------------------------------------------------------ */

export type EtatLien = "invalide" | "repondre" | "verifier" | "propre" | "repondue" | "annulee";

async function etatDuVisiteur(
  lien: NonNullable<Awaited<ReturnType<typeof lienDepuisJeton>>>,
  viewer: SessionUser | null,
  appareil: string | null | undefined,
): Promise<"repondre" | "verifier" | "propre"> {
  if (viewer) {
    const vm = await db.groupMember.findFirst({ where: { groupId: lien.demande.groupId, userId: viewer.id, removedAt: null } });
    if (vm?.id === lien.demande.proposeeParId) return "propre";
    if (vm?.id === lien.memberId) return "repondre";
  }
  const dest = await infosDestinataire(db, lien.memberId);
  if (lien.canal === "email" && lien.email && dest.emailConfirme && lien.email === dest.emailConfirme) return "repondre";
  if (appareil) {
    const a = await db.appareilReconnu.findUnique({ where: { tokenHash: hashSecret(appareil, "appareil") } });
    if (a && a.memberId === lien.memberId && a.expiresAt > new Date()) return "repondre";
  }
  return "verifier";
}

/** Ce que voit la personne qui ouvre un lien. Une simple ouverture ne change rien. */
export async function ouvrirLien(token: string, viewer: SessionUser | null, appareil?: string | null) {
  const lien = await lienDepuisJeton(token);
  if (!lien) return { etat: "invalide" as EtatLien, locale: viewer?.locale ?? null };
  const dest = await infosDestinataire(db, lien.memberId);
  const auteur = await infosDestinataire(db, lien.demande.proposeeParId);
  const d = lien.demande;
  const etat: EtatLien =
    d.statut === "ANNULEE" ? "annulee" : d.statut !== "PROPOSEE" ? "repondue" : await etatDuVisiteur(lien, viewer, appareil);
  return {
    etat,
    locale: dest.locale,
    memberId: lien.memberId,
    auteur: auteur.nom,
    demande: d,
    emailInvitation: dest.member.userId ? null : (dest.member.emailVerifie ?? null),
  };
}

/** Vrai affichage de la page (script exécuté) : « vu ». Les robots de prévisualisation n'exécutent pas ce script. */
export async function marquerVu(token: string): Promise<void> {
  const lien = await lienDepuisJeton(token);
  if (!lien) return;
  await db.reponseLien.updateMany({ where: { id: lien.id, vuLe: null }, data: { vuLe: new Date() } });
}

/** Demande d'un code pour confirmer l'e-mail de l'autre parent. Jamais l'adresse du demandeur. */
export async function demanderCodeLien(input: { token: string; email: string; ip: string | null }): Promise<void> {
  const lien = await lienDepuisJeton(input.token);
  if (!lien || lien.demande.statut !== "PROPOSEE") throw new ValidationError("erreurs.lienInvalide");
  const email = normalizeEmail(input.email);
  const dest = await infosDestinataire(db, lien.memberId);
  await verifierAdresseAutorisee(lien.demande.groupId, lien.memberId, email, dest.emailConfirme);

  const since = new Date(Date.now() - FENETRE_MS);
  const ipHash = input.ip ? hashSecret(input.ip, "ip") : null;
  const [parMembre, parEmail, parIp] = await Promise.all([
    db.codeLien.count({ where: { memberId: lien.memberId, createdAt: { gte: since } } }),
    db.codeLien.count({ where: { email, createdAt: { gte: since } } }),
    ipHash ? db.codeLien.count({ where: { ipHash, createdAt: { gte: since } } }) : Promise.resolve(0),
  ]);
  if (parMembre >= 5 || parEmail >= 5 || parIp >= 20) throw new RateLimitError();
  const code = randomCode();
  await db.codeLien.create({
    data: { memberId: lien.memberId, email, ipHash, codeHash: hashSecret(code, "code-lien"), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });
  await getEmailSender().send(emailCodeLien({ locale: dest.locale, to: email, code, app: env.appName }));
}

async function verifierAdresseAutorisee(groupId: string, memberId: string, email: string, confirme: string | null) {
  // Aucune adresse de compte d'un autre membre du groupe (le demandeur en premier).
  const autres = await db.groupMember.findMany({
    where: { groupId, id: { not: memberId }, userId: { not: null } },
    include: { user: { select: { email: true } } },
  });
  if (autres.some((m) => m.user?.email === email)) throw new ValidationError("erreurs.emailDemandeur");
  // Une fois l'adresse confirmée (ou le compte créé), seule cette adresse est acceptée.
  if (confirme && confirme !== email) throw new ValidationError("erreurs.emailAutre");
}

/** Vérifie le code : l'e-mail est confirmé et l'appareil reconnu 90 jours. Retourne le jeton d'appareil. */
export async function verifierCodeLien(input: { token: string; email: string; code: string }): Promise<string> {
  const lien = await lienDepuisJeton(input.token);
  if (!lien) throw new ValidationError("erreurs.lienInvalide");
  const email = normalizeEmail(input.email);
  const code = input.code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) throw new ValidationError("erreurs.codeInvalide");
  const dernier = await db.codeLien.findFirst({ where: { memberId: lien.memberId, email }, orderBy: { createdAt: "desc" } });
  if (!dernier || dernier.consumedAt || dernier.expiresAt < new Date()) throw new ValidationError("erreurs.codeExpire");
  if (dernier.attempts >= CODE_MAX_ESSAIS) throw new RateLimitError();
  await db.codeLien.update({ where: { id: dernier.id }, data: { attempts: { increment: 1 } } });
  if (!safeEqual(dernier.codeHash, hashSecret(code, "code-lien"))) throw new ValidationError("erreurs.codeInvalide");
  const pris = await db.codeLien.updateMany({ where: { id: dernier.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (pris.count !== 1) throw new ValidationError("erreurs.codeExpire");

  const dest = await infosDestinataire(db, lien.memberId);
  await verifierAdresseAutorisee(lien.demande.groupId, lien.memberId, email, dest.emailConfirme);
  const appareil = randomToken();
  await db.$transaction(async (tx) => {
    if (!dest.member.userId && !dest.member.emailVerifie) {
      // L'adresse confirmée devient le contact : il pourra créer son compte et retrouver tout l'historique.
      await tx.groupMember.update({
        where: { id: lien.memberId },
        data: { emailVerifie: email, emailVerifieLe: new Date(), contactEmail: email },
      });
      await appendJournal(tx, lien.demande.groupId, lien.memberId, "parent.email_verifie", {});
    }
    await tx.appareilReconnu.create({
      data: { memberId: lien.memberId, tokenHash: hashSecret(appareil, "appareil"), expiresAt: new Date(Date.now() + APPAREIL_TTL_MS) },
    });
  });
  return appareil;
}

/** Oui ou Non depuis un lien. L'identité est revérifiée à chaque réponse. */
export async function repondreParLien(input: {
  token: string;
  accepte: boolean;
  viewer: SessionUser | null;
  appareil: string | null | undefined;
}): Promise<void> {
  const lien = await lienDepuisJeton(input.token);
  if (!lien) throw new ValidationError("erreurs.lienInvalide");
  const etat = await etatDuVisiteur(lien, input.viewer, input.appareil);
  if (etat === "propre") throw new ValidationError("erreurs.reponsePropre");
  if (etat !== "repondre") throw new ValidationError("erreurs.lienInvalide");
  await repondreCommeMembre(lien.memberId, lien.demandeId, input.accepte, "lien");
}

/** Lien d'arrêt présent dans chaque e-mail : l'adresse ne reçoit plus rien, immédiatement. */
export async function arreterEmails(jeton: string): Promise<boolean> {
  const [id, sig] = jeton.split(".");
  if (!id || !sig || !safeEqual(sig, hashSecret(id, "arret"))) return false;
  const e = await db.envoi.findUnique({ where: { id } });
  if (!e) return false;
  const emailHash = hashEmailArret(e.email);
  await db.arretEmail.upsert({ where: { emailHash }, create: { emailHash }, update: {} });
  await db.envoi.updateMany({ where: { email: e.email, envoyeLe: null, annuleLe: null }, data: { annuleLe: new Date() } });
  return true;
}

export function jetonArretValide(jeton: string): boolean {
  const [id, sig] = jeton.split(".");
  return Boolean(id && sig && safeEqual(sig, hashSecret(id, "arret")));
}
