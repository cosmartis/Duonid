import "server-only";
import { z } from "zod";
import { db } from "./db";
import { requireMember } from "./access";
import { exigerEcriture } from "./ecriture";
import { AppError, NotFoundError, RateLimitError, UnauthenticatedError, ValidationError } from "./errors";
import { hashSecret, randomCode, randomToken, safeEqual } from "./crypto";
import { env } from "./env";
import { getEmailSender } from "./email";
import { emailCodeMessage } from "./email/templates";
import type { SessionUser } from "./auth";
import { fonctionActive } from "@/lib/pays";
import { civilDateInZone, formatCivil } from "@/lib/dates";
import { stockageDepuisEnv, type Stockage } from "@/lib/stockage";
import { chiffrer, dechiffrer } from "@/lib/documents/chiffrement";
import { antivirusDepuisEnv, type Antivirus } from "@/lib/documents/antivirus";
import { assemblerDocument, filigraner, fusionner } from "@/lib/documents/fichiers";
import { planifierEnvoiMessage } from "@/worker/envois";
import { createTranslator } from "next-intl";
import { getMessages } from "@/i18n/messages";
import { FALLBACK_LOCALE } from "@/i18n/locales";
import type frMessages from "../../messages/fr.json";

function tDocs(locale: string) {
  return createTranslator({ locale, messages: getMessages(locale) as typeof frMessages, namespace: "documents" });
}

/**
 * Documents de la famille (interrupteur DOCUMENTS).
 * - Chaque document appartient au parent qui l'a ajouté. « Moi seul » : l'autre parent ne sait pas qu'il existe.
 * - Les proches ne voient jamais les documents ; l'assistant IA ne les lit pas.
 * - Fichier chiffré avec sa propre clé ; accès par lien court, signé et lié à la session ;
 *   nouvelle vérification après 15 minutes d'inactivité.
 * - Aucune lecture du contenu : ni reconnaissance de texte, ni extraction de numéros.
 */

export const TYPES_DOCUMENT = ["livret_famille", "cni", "passeport", "mutuelle", "autre"] as const;
export type TypeDocument = (typeof TYPES_DOCUMENT)[number];
const LIEN_TTL_S = 5 * 60;
export const INACTIVITE_MS = 15 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
export const CORBEILLE_JOURS = 30;
const LIEN_EXTERNE_JOURS_MAX = 7;
const LIEN_EXTERNE_ECHECS_MAX = 5;

let stockage: Stockage | null = null;
let antivirus: Antivirus | null = null;
function getStockage() {
  stockage ??= stockageDepuisEnv();
  return stockage;
}
function getAntivirus() {
  antivirus ??= antivirusDepuisEnv();
  return antivirus;
}
/** Pour les tests : remplacer l'antivirus. */
export function setAntivirus(a: Antivirus | null): void {
  antivirus = a;
}

type Doc = NonNullable<Awaited<ReturnType<typeof db.document.findUnique>>>;

async function groupeAvecDocuments(groupId: string) {
  const g = await db.coparentGroup.findUnique({ where: { id: groupId }, select: { countryCode: true, timeZone: true, quotaDocumentsMo: true } });
  if (!g || !fonctionActive("DOCUMENTS", g.countryCode)) throw new NotFoundError();
  return g;
}

async function membreDocuments(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const g = await groupeAvecDocuments(groupId);
  return { me, g };
}

/** Un document visible par ce parent : le sien, ou un document partagé. Sinon : introuvable. */
async function docVisible(actor: SessionUser | null, documentId: string, opts: { corbeille?: boolean } = {}) {
  if (!actor) throw new UnauthenticatedError();
  const d = await db.document.findUnique({ where: { id: documentId } });
  if (!d || d.effaceLe) throw new NotFoundError();
  const { me, g } = await membreDocuments(actor, d.groupId);
  const proprietaire = d.proprietaireId === me.id;
  if (!proprietaire && d.visibilite !== "PARTAGE") throw new NotFoundError();
  if (d.supprimeLe && !(opts.corbeille && proprietaire)) throw new NotFoundError();
  return { d, me, g, proprietaire };
}

async function evenement(documentId: string, memberId: string | null, action: string, detail?: Record<string, string | number>) {
  await db.documentEvenement.create({ data: { documentId, memberId, action, detail } });
}

/* ------------------------------------------------------------------ */
/* Nouvelle vérification après 15 minutes d'inactivité                 */
/* ------------------------------------------------------------------ */

async function exigerVerification(actor: SessionUser) {
  const s = await db.session.findUnique({ where: { id: actor.sessionId }, select: { docsVerifieLe: true } });
  const now = new Date();
  if (!s?.docsVerifieLe || now.getTime() - s.docsVerifieLe.getTime() > INACTIVITE_MS) throw new AppError("erreurs.verificationDocuments", 403);
  await db.session.update({ where: { id: actor.sessionId }, data: { docsVerifieLe: now } });
}

export async function documentsVerifies(actor: SessionUser | null): Promise<boolean> {
  if (!actor) return false;
  const s = await db.session.findUnique({ where: { id: actor.sessionId }, select: { docsVerifieLe: true } });
  return Boolean(s?.docsVerifieLe && Date.now() - s.docsVerifieLe.getTime() <= INACTIVITE_MS);
}

/** Envoie un code à l'e-mail du compte pour ouvrir les documents. */
export async function demanderCodeDocuments(actor: SessionUser | null): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const s = await db.session.findUniqueOrThrow({ where: { id: actor.sessionId } });
  if (s.docsCodeExpire && s.docsCodeExpire.getTime() - CODE_TTL_MS > Date.now() - 30_000) throw new RateLimitError();
  const code = randomCode();
  await db.session.update({
    where: { id: actor.sessionId },
    data: { docsCodeHash: hashSecret(code, "docs"), docsCodeExpire: new Date(Date.now() + CODE_TTL_MS), docsEchecs: 0 },
  });
  await getEmailSender().send(await emailCodeMessage({ to: actor.email, code, locale: actor.locale }));
}

export async function verifierCodeDocuments(actor: SessionUser | null, code: string): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const s = await db.session.findUniqueOrThrow({ where: { id: actor.sessionId } });
  if (!s.docsCodeHash || !s.docsCodeExpire || s.docsCodeExpire < new Date() || s.docsEchecs >= 5) throw new ValidationError("erreurs.codeInvalide");
  if (!safeEqual(hashSecret(code.trim(), "docs"), s.docsCodeHash)) {
    await db.session.update({ where: { id: s.id }, data: { docsEchecs: { increment: 1 } } });
    throw new ValidationError("erreurs.codeInvalide");
  }
  await db.session.update({ where: { id: s.id }, data: { docsVerifieLe: new Date(), docsCodeHash: null, docsCodeExpire: null, docsEchecs: 0 } });
}

/* ------------------------------------------------------------------ */
/* Lecture                                                             */
/* ------------------------------------------------------------------ */

function vue(d: Doc, monId: string, noms: Map<string, string>, enfants: Map<string, string>) {
  return {
    id: d.id,
    groupId: d.groupId,
    type: d.type as TypeDocument,
    titre: d.titre,
    enfant: d.childId ? (enfants.get(d.childId) ?? null) : null,
    childId: d.childId,
    expireLe: d.expireLe,
    visibilite: d.visibilite,
    aMoi: d.proprietaireId === monId,
    ajoutePar: noms.get(d.proprietaireId) ?? "",
    pages: d.pages,
    taille: d.taille,
    supprimeLe: d.supprimeLe,
    createdAt: d.createdAt,
  };
}

async function nomsDuGroupe(groupId: string) {
  const [membres, enfants] = await Promise.all([
    db.groupMember.findMany({ where: { groupId, role: "PARENT" }, include: { user: { select: { displayName: true } } } }),
    db.child.findMany({ where: { groupId } }),
  ]);
  return {
    noms: new Map(membres.map((m) => [m.id, m.user?.displayName ?? m.invitedName ?? ""])),
    enfants: new Map(enfants.map((c) => [c.id, c.displayName])),
  };
}

/** Documents que ce parent voit, sa corbeille, et l'espace utilisé par la famille. */
export async function listDocuments(actor: SessionUser | null, groupId: string) {
  const { me, g } = await membreDocuments(actor, groupId);
  await exigerVerification(actor!);
  const docs = await db.document.findMany({
    where: { groupId, effaceLe: null, OR: [{ proprietaireId: me.id }, { visibilite: "PARTAGE" }] },
    orderBy: { createdAt: "desc" },
  });
  const { noms, enfants } = await nomsDuGroupe(groupId);
  // L'espace utilisé ne compte que les documents visibles : un total ne doit rien révéler des documents privés de l'autre.
  const utilise = docs.reduce((n, d) => n + d.taille, 0);
  return {
    monId: me.id,
    documents: docs.filter((d) => !d.supprimeLe).map((d) => vue(d, me.id, noms, enfants)),
    corbeille: docs.filter((d) => d.supprimeLe && d.proprietaireId === me.id).map((d) => vue(d, me.id, noms, enfants)),
    utilise,
    quota: g.quotaDocumentsMo * 1024 * 1024,
  };
}

/** Fiche d'un document : journal et liens hors famille en cours. */
export async function getDocument(actor: SessionUser | null, documentId: string) {
  const { d, me } = await docVisible(actor, documentId);
  await exigerVerification(actor!);
  const { noms, enfants } = await nomsDuGroupe(d.groupId);
  const [journal, liens] = await Promise.all([
    db.documentEvenement.findMany({ where: { documentId }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.lienDocument.findMany({ where: { documentId, annuleLe: null, expireLe: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    ...vue(d, me.id, noms, enfants),
    journal: journal.map((e) => ({ action: e.action, par: e.memberId ? (noms.get(e.memberId) ?? "") : null, detail: e.detail as Record<string, string> | null, le: e.createdAt })),
    liens: liens
      .filter((l) => l.ouvertures < l.ouverturesMax)
      .map((l) => ({ id: l.id, destinataire: l.destinataire, but: l.but, expireLe: l.expireLe, restantes: l.ouverturesMax - l.ouvertures, deMoi: l.creeParId === me.id })),
  };
}

/** Lien court, signé et lié à la session (5 minutes). */
export function lienDocument(documentId: string, sessionId: string, mode: "voir" | "telecharger", now = Date.now()): string {
  const exp = Math.floor(now / 1000) + LIEN_TTL_S;
  return `/documents/${documentId}?m=${mode}&e=${exp}&s=${hashSecret(`${documentId}.${mode}.${exp}.${sessionId}`, "document")}`;
}

function verifierSignature(actor: SessionUser, cle: string, exp: string, sig: string) {
  const attendu = hashSecret(`${cle}.${exp}.${actor.sessionId}`, "document");
  if (!safeEqual(sig, attendu) || !(Number(exp) * 1000 >= Date.now())) throw new NotFoundError();
}

async function contenu(d: Doc): Promise<Buffer> {
  if (!d.cleStockage || !d.cleChiffree) throw new NotFoundError();
  const f = await getStockage().get(d.cleStockage);
  if (!f) throw new NotFoundError();
  return dechiffrer(f.data, d.cleChiffree);
}

async function texteFiligraneParent(actor: SessionUser, timeZone: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { displayName: true, locale: true } });
  const date = formatCivil(civilDateInZone(new Date(), actor.timeZone ?? timeZone), u.locale, { day: "numeric", month: "long", year: "numeric" });
  return tDocs(u.locale)("filigraneParent", { nom: u.displayName ?? "", date, app: env.appName });
}

/**
 * Ouvre ou télécharge un document. Le parent qui l'a ajouté reçoit l'original ;
 * l'autre parent reçoit une copie avec son prénom, la date et « copie DuoNid ».
 */
export async function lireDocument(actor: SessionUser | null, documentId: string, mode: string, exp: string, sig: string) {
  if (!actor) throw new UnauthenticatedError();
  if (mode !== "voir" && mode !== "telecharger") throw new NotFoundError();
  verifierSignature(actor, `${documentId}.${mode}`, exp, sig);
  const { d, me, g, proprietaire } = await docVisible(actor, documentId);
  await exigerVerification(actor);
  const brut = await contenu(d);
  const data = proprietaire ? brut : await filigraner(brut, await texteFiligraneParent(actor, g.timeZone));
  await evenement(d.id, me.id, mode === "voir" ? "vu" : "telecharge");
  return { data, nom: `${d.titre.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "document"}.pdf` };
}

/** Lien pour télécharger plusieurs documents en un seul PDF (« en dossier »). */
export function lienDossier(groupId: string, sessionId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + LIEN_TTL_S;
  return `/documents/dossier?g=${groupId}&e=${exp}&s=${hashSecret(`dossier:${groupId}.${exp}.${sessionId}`, "document")}`;
}

export async function telechargerDossier(actor: SessionUser | null, groupId: string, exp: string, sig: string) {
  if (!actor) throw new UnauthenticatedError();
  verifierSignature(actor, `dossier:${groupId}`, exp, sig);
  const { me, g } = await membreDocuments(actor, groupId);
  await exigerVerification(actor);
  const docs = await db.document.findMany({
    where: { groupId, effaceLe: null, supprimeLe: null, OR: [{ proprietaireId: me.id }, { visibilite: "PARTAGE" }] },
    orderBy: { createdAt: "asc" },
  });
  if (!docs.length) throw new NotFoundError();
  const filigrane = await texteFiligraneParent(actor, g.timeZone);
  const pdfs: Buffer[] = [];
  for (const d of docs) {
    const brut = await contenu(d);
    pdfs.push(d.proprietaireId === me.id ? brut : await filigraner(brut, filigrane));
    await evenement(d.id, me.id, "telecharge", { dossier: 1 });
  }
  return { data: await fusionner(pdfs), nom: "documents.pdf" };
}

/* ------------------------------------------------------------------ */
/* Ajout, modification, visibilité, suppression                        */
/* ------------------------------------------------------------------ */

const civil = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ficheSchema = z.object({
  type: z.enum(TYPES_DOCUMENT),
  childId: z.string().min(1).nullable().optional(),
  titre: z.string().trim().min(1).max(60),
  expireLe: civil.nullable().optional(),
  visibilite: z.enum(["PRIVE", "PARTAGE"]),
});

async function verifierEnfant(groupId: string, childId: string | null | undefined) {
  if (!childId) return null;
  const c = await db.child.findUnique({ where: { id: childId } });
  if (!c || c.groupId !== groupId) throw new ValidationError();
  return c.id;
}

export async function ajouterDocument(actor: SessionUser | null, groupId: string, raw: unknown, pages: Buffer[], rotations: number[] = []) {
  const { me, g } = await membreDocuments(actor, groupId);
  await exigerVerification(actor!);
  const fiche = ficheSchema.safeParse(raw);
  if (!fiche.success) throw new ValidationError();
  await exigerEcriture(groupId);
  const childId = await verifierEnfant(groupId, fiche.data.childId);
  for (const p of pages) if ((await getAntivirus().analyser(p)) !== "sain") throw new ValidationError("erreurs.fichierRefuse");
  const r = await assemblerDocument(pages, rotations);
  if (!r.ok) throw new ValidationError(`erreurs.document.${r.erreur}`);
  const utilise = await db.document.aggregate({ where: { groupId, effaceLe: null }, _sum: { taille: true } });
  if ((utilise._sum.taille ?? 0) + r.pdf.length > g.quotaDocumentsMo * 1024 * 1024) throw new ValidationError("erreurs.document.quota");
  const { donnees, cleChiffree } = chiffrer(r.pdf);
  const d = await db.document.create({
    data: { groupId, proprietaireId: me.id, childId, type: fiche.data.type, titre: fiche.data.titre, expireLe: fiche.data.expireLe ?? null, visibilite: fiche.data.visibilite, taille: r.pdf.length, pages: r.pages },
  });
  const cle = `documents/${groupId}/${d.id}`;
  await getStockage().put(cle, donnees, "application/octet-stream");
  await db.document.update({ where: { id: d.id }, data: { cleStockage: cle, cleChiffree } });
  await evenement(d.id, me.id, "ajoute", { visibilite: fiche.data.visibilite });
  return d.id;
}

function exigerProprietaire(proprietaire: boolean) {
  // L'autre parent voit un document partagé, mais seul celui qui l'a ajouté le gère.
  if (!proprietaire) throw new AppError("erreurs.document.pasProprietaire", 403);
}

export async function modifierDocument(actor: SessionUser | null, documentId: string, raw: unknown) {
  const { d, me, proprietaire } = await docVisible(actor, documentId);
  exigerProprietaire(proprietaire);
  await exigerVerification(actor!);
  const f = ficheSchema.omit({ visibilite: true }).safeParse(raw);
  if (!f.success) throw new ValidationError();
  const childId = await verifierEnfant(d.groupId, f.data.childId);
  const expire = f.data.expireLe ?? null;
  await db.document.update({
    where: { id: d.id },
    // Nouvelle date d'expiration : les rappels repartent.
    data: { type: f.data.type, titre: f.data.titre, childId, expireLe: expire, ...(expire !== d.expireLe ? { rappel3mLe: null, rappel1mLe: null } : {}) },
  });
  await evenement(d.id, me.id, "modifie");
}

/** « Moi seul » ou « Les deux parents ». Le retrait coupe l'accès de l'autre parent et ses liens hors famille. */
export async function changerVisibilite(actor: SessionUser | null, documentId: string, visibilite: "PRIVE" | "PARTAGE") {
  const { d, me, proprietaire } = await docVisible(actor, documentId);
  exigerProprietaire(proprietaire);
  if (visibilite !== "PRIVE" && visibilite !== "PARTAGE") throw new ValidationError();
  if (d.visibilite === visibilite) return;
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: d.id }, data: { visibilite } });
    if (visibilite === "PRIVE") {
      await tx.lienDocument.updateMany({ where: { documentId: d.id, creeParId: { not: me.id }, annuleLe: null }, data: { annuleLe: new Date() } });
    }
    await tx.documentEvenement.create({ data: { documentId: d.id, memberId: me.id, action: "visibilite", detail: { visibilite } } });
  });
}

/** Mise à la corbeille (30 jours), puis effacement réel par le worker. */
export async function supprimerDocument(actor: SessionUser | null, documentId: string) {
  const { d, me, proprietaire } = await docVisible(actor, documentId);
  exigerProprietaire(proprietaire);
  await db.$transaction(async (tx) => {
    await tx.document.update({ where: { id: d.id }, data: { supprimeLe: new Date() } });
    await tx.lienDocument.updateMany({ where: { documentId: d.id, annuleLe: null }, data: { annuleLe: new Date() } });
    await tx.documentEvenement.create({ data: { documentId: d.id, memberId: me.id, action: "supprime" } });
  });
}

export async function restaurerDocument(actor: SessionUser | null, documentId: string) {
  const { d, me, proprietaire } = await docVisible(actor, documentId, { corbeille: true });
  exigerProprietaire(proprietaire);
  if (!d.supprimeLe) return;
  await db.document.update({ where: { id: d.id }, data: { supprimeLe: null } });
  await evenement(d.id, me.id, "restaure");
}

/** Demande un document à l'autre parent : une demande ordinaire. Il choisit de le partager ou non. */
export async function demanderDocument(actor: SessionUser | null, groupId: string, raw: { type: string; childId?: string | null }) {
  const { me } = await membreDocuments(actor, groupId);
  await exigerEcriture(groupId);
  const type = z.enum(TYPES_DOCUMENT).safeParse(raw.type);
  if (!type.success) throw new ValidationError();
  const childId = await verifierEnfant(groupId, raw.childId);
  const enfant = childId ? (await db.child.findUniqueOrThrow({ where: { id: childId } })).displayName : null;
  const autre = await db.groupMember.findFirst({ where: { groupId, role: "PARENT", removedAt: null, id: { not: me.id } } });
  if (!autre) throw new ValidationError("erreurs.pasDAutreParent");
  await db.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { groupId, auteurId: me.id, type: "documentDemande", payload: { type: type.data, enfant } } });
    await planifierEnvoiMessage(tx, m.id, autre.id, false);
  });
}

/* ------------------------------------------------------------------ */
/* Partage hors famille                                                */
/* ------------------------------------------------------------------ */

export const lienExterneSchema = z.object({
  destinataire: z.string().trim().min(1).max(60),
  but: z.string().trim().min(1).max(80),
  jours: z.coerce.number().int().min(1).max(LIEN_EXTERNE_JOURS_MAX),
  ouvertures: z.coerce.number().int().min(1).max(10),
});

/** Crée un lien hors famille. Retourne l'adresse et le code, montrés une seule fois au parent. */
export async function partagerHorsFamille(actor: SessionUser | null, documentId: string, raw: unknown) {
  const { d, me } = await docVisible(actor, documentId);
  await exigerVerification(actor!);
  const p = lienExterneSchema.safeParse(raw);
  if (!p.success) throw new ValidationError();
  await exigerEcriture(d.groupId);
  const token = randomToken();
  const code = randomCode();
  const l = await db.lienDocument.create({
    data: {
      documentId: d.id,
      creeParId: me.id,
      tokenHash: hashSecret(token, "lien-document"),
      codeHash: hashSecret(code, "lien-document-code"),
      destinataire: p.data.destinataire,
      but: p.data.but,
      expireLe: new Date(Date.now() + p.data.jours * 24 * 3600 * 1000),
      ouverturesMax: p.data.ouvertures,
    },
  });
  await evenement(d.id, me.id, "partage", { destinataire: p.data.destinataire, but: p.data.but, lien: l.id });
  return { url: `${env.appUrl}/d/${token}`, code, lienId: l.id };
}

export async function annulerLienDocument(actor: SessionUser | null, lienId: string) {
  if (!actor) throw new UnauthenticatedError();
  const l = await db.lienDocument.findUnique({ where: { id: lienId } });
  if (!l) throw new NotFoundError();
  const { me, proprietaire } = await docVisible(actor, l.documentId);
  if (l.creeParId !== me.id && !proprietaire) throw new NotFoundError();
  if (!l.annuleLe) {
    await db.lienDocument.update({ where: { id: l.id }, data: { annuleLe: new Date() } });
    await evenement(l.documentId, me.id, "lien_annule", { destinataire: l.destinataire });
  }
}

async function lienUtilisable(token: string) {
  const l = await db.lienDocument.findUnique({ where: { tokenHash: hashSecret(token, "lien-document") } });
  if (!l || l.annuleLe || l.expireLe < new Date() || l.ouvertures >= l.ouverturesMax || l.echecs >= LIEN_EXTERNE_ECHECS_MAX) return null;
  const d = await db.document.findUnique({ where: { id: l.documentId } });
  if (!d || d.supprimeLe || d.effaceLe) return null;
  // Celui qui a partagé doit toujours voir le document (membre actif, et document partagé s'il n'est pas à lui).
  const createur = await db.groupMember.findUnique({ where: { id: l.creeParId } });
  if (!createur || createur.removedAt || createur.groupId !== d.groupId) return null;
  if (d.proprietaireId !== l.creeParId && d.visibilite !== "PARTAGE") return null;
  const g = await db.coparentGroup.findUnique({ where: { id: d.groupId }, select: { countryCode: true, timeZone: true } });
  if (!g || !fonctionActive("DOCUMENTS", g.countryCode)) return null;
  return { l, d, g };
}

/** Page publique du lien : dit seulement si le lien est encore valable. Rien n'est consommé à l'ouverture. */
export async function etatLienExterne(token: string): Promise<{ valide: boolean }> {
  return { valide: Boolean(await lienUtilisable(token)) };
}

/** Ouverture par le destinataire, avec le code : une ouverture consommée, copie avec filigrane. */
export async function ouvrirLienExterne(token: string, code: string) {
  const x = await lienUtilisable(token);
  if (!x) throw new NotFoundError();
  const { l, d, g } = x;
  if (!safeEqual(hashSecret(code.trim(), "lien-document-code"), l.codeHash)) {
    await db.lienDocument.update({ where: { id: l.id }, data: { echecs: { increment: 1 } } });
    throw new ValidationError("erreurs.codeInvalide");
  }
  // Une ouverture comptée une seule fois, même avec deux demandes simultanées.
  const n = await db.lienDocument.updateMany({ where: { id: l.id, ouvertures: { lt: l.ouverturesMax } }, data: { ouvertures: { increment: 1 } } });
  if (n.count === 0) throw new NotFoundError();
  const createur = await db.groupMember.findUniqueOrThrow({ where: { id: l.creeParId }, include: { user: { select: { locale: true } } } });
  const locale = createur.user?.locale ?? FALLBACK_LOCALE;
  const date = formatCivil(civilDateInZone(new Date(), g.timeZone), locale, { day: "numeric", month: "long", year: "numeric" });
  const data = await filigraner(await contenu(d), tDocs(locale)("filigraneExterne", { destinataire: l.destinataire, date, but: l.but, app: env.appName }));
  await evenement(d.id, null, "lien_ouvert", { destinataire: l.destinataire });
  return { data, nom: "document.pdf" };
}
