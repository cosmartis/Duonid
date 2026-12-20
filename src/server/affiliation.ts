import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { db } from "./db";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import { hashSecret, randomToken } from "./crypto";
import { env } from "./env";
import type { SessionUser } from "./auth";
import { fonctionActive } from "@/lib/pays";
import { currencyDigits, formatMoney } from "@/lib/money";
import { chiffrer, dechiffrer } from "@/lib/documents/chiffrement";
import { marquerVersementPaye, preparerVersements, REGLES } from "@/lib/affiliation";
import { traducteur } from "@/lib/email/modeles";

/**
 * Programme d'affiliation (interrupteur AFFILIATION).
 * L'affilié ne voit jamais de donnée personnelle des familles : ni nom, ni e-mail, ni ville.
 * Les décisions (validation, suspension, versements) appartiennent à l'administrateur (ADMIN_EMAILS).
 */

export const STATUTS_ENTREPRISE = ["micro_entreprise", "societe", "association"] as const;

function ipHash(ip: string | null) {
  return ip ? hashSecret(ip, "ip") : null;
}

/* ------------------------------------------------------------------ */
/* Lien d'affilié                                                      */
/* ------------------------------------------------------------------ */

async function affilieOuvert(code: string) {
  const a = await db.affilie.findUnique({ where: { code } });
  if (!a || a.statut !== "VALIDE") return null;
  const u = await db.user.findUnique({ where: { id: a.userId }, select: { countryCode: true } });
  return fonctionActive("AFFILIATION", u?.countryCode) ? a : null;
}

/** Dernier lien suivi par la personne (le dernier clic gagne), tant qu'elle n'est pas rattachée. */
async function noter(userId: string, affilie: { id: string; userId: string }, ip: string | null) {
  if (affilie.userId === userId) return; // se recommander soi-même : rien
  if (await db.abonneAffilie.findUnique({ where: { userId } })) return; // rattaché une fois pour toutes
  const data = { affilieId: affilie.id, le: new Date(), ipHash: ipHash(ip) };
  await db.visiteAffilie.upsert({ where: { userId }, create: { userId, ...data }, update: data });
}

/**
 * Clic sur un lien d'affilié. Aucun cookie : le code passe par l'adresse et le parcours d'inscription.
 * Retourne l'adresse où envoyer la personne.
 */
export async function visiterLienAffilie(code: string, ip: string | null, actor: SessionUser | null): Promise<string> {
  const a = await affilieOuvert(code);
  if (!a) return actor ? "/" : "/connexion";
  const h = ipHash(ip);
  // Un clic par adresse et par heure : les rechargements ne gonflent pas les chiffres.
  const recent = h ? await db.clicAffilie.findFirst({ where: { affilieId: a.id, ipHash: h, createdAt: { gte: new Date(Date.now() - 3600_000) } } }) : null;
  if (!recent) await db.clicAffilie.create({ data: { affilieId: a.id, ipHash: h } });
  if (actor) {
    await noter(actor.id, a, ip);
    return "/";
  }
  return `/connexion?${new URLSearchParams({ aff: a.code }).toString()}`;
}

/** Après l'inscription par un lien d'affilié. */
export async function noterVisiteAffilie(actor: SessionUser | null, code: string, ip: string | null): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const a = await affilieOuvert(code);
  if (a) await noter(actor.id, a, ip);
}

/* ------------------------------------------------------------------ */
/* Candidature et espace affilié                                       */
/* ------------------------------------------------------------------ */

export const candidatureSchema = z.object({
  nomPublic: z.string().trim().min(2).max(60),
  statutEntreprise: z.enum(STATUTS_ENTREPRISE),
  numeroEntreprise: z.string().trim().max(30).optional().nullable(),
  site: z.url().max(200),
  titulaire: z.string().trim().min(2).max(80),
  iban: z
    .string()
    .transform((s) => s.replace(/\s+/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/)),
  pasAvocatNiMediateur: z.literal(true),
  conditions: z.literal(true),
});

/** IBAN : vérification de la clé (ISO 13616, modulo 97). */
export function ibanValide(iban: string): boolean {
  const r = iban.slice(4) + iban.slice(0, 4);
  let reste = 0;
  for (const c of r) {
    const v = /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c;
    for (const d of v) reste = (reste * 10 + Number(d)) % 97;
  }
  return reste === 1;
}

export async function candidater(actor: SessionUser | null, raw: unknown, ip: string | null): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  if (!fonctionActive("AFFILIATION", actor.countryCode)) throw new NotFoundError();
  const c = candidatureSchema.safeParse(raw);
  if (!c.success || !ibanValide(c.data.iban)) throw new ValidationError();
  if (await db.affilie.findUnique({ where: { userId: actor.id } })) throw new ValidationError("erreurs.affiliation.dejaCandidat");
  const base = c.data.nomPublic
    .normalize("NFD")
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toLowerCase()
    .slice(0, 12);
  await db.affilie.create({
    data: {
      userId: actor.id,
      code: `${base || "duo"}${randomToken().replace(/[^a-z0-9]/gi, "").slice(0, 4).toLowerCase()}`,
      nomPublic: c.data.nomPublic,
      statutEntreprise: c.data.statutEntreprise,
      numeroEntreprise: c.data.numeroEntreprise || null,
      site: c.data.site,
      paiementChiffre: chiffrerPaiement({ titulaire: c.data.titulaire, iban: c.data.iban }),
      conditionsVersion: REGLES.conditionsVersion,
      conditionsAccepteesLe: new Date(),
      ipHash: ipHash(ip),
    },
  });
}

/** Tableau de bord de l'affilié : chiffres seulement, aucune donnée des familles. */
export async function getEspaceAffilie(actor: SessionUser | null) {
  if (!actor) throw new UnauthenticatedError();
  const ouvert = fonctionActive("AFFILIATION", actor.countryCode);
  const a = await db.affilie.findUnique({ where: { userId: actor.id } });
  if (!a) return { ouvert, affilie: null };
  const [clics, essais, abonnes, sommes, versements] = await Promise.all([
    db.clicAffilie.count({ where: { affilieId: a.id } }),
    db.visiteAffilie.count({ where: { affilieId: a.id } }),
    db.abonneAffilie.findMany({ where: { affilieId: a.id, bloque: false }, select: { userId: true } }),
    db.commissionAffilie.groupBy({ by: ["statut", "devise"], where: { affilieId: a.id }, _sum: { montant: true } }),
    db.versementAffilie.findMany({ where: { affilieId: a.id }, orderBy: { mois: "desc" }, take: 24 }),
  ]);
  const actifs = abonnes.length
    ? await db.abonnement.groupBy({
        by: ["memberId"],
        where: { statut: "ACTIF", memberId: { in: (await db.groupMember.findMany({ where: { userId: { in: abonnes.map((x) => x.userId) } }, select: { id: true } })).map((m) => m.id) } },
      })
    : [];
  const membres = actifs.length ? await db.groupMember.findMany({ where: { id: { in: actifs.map((x) => x.memberId) } }, select: { userId: true } }) : [];
  const somme = (statut: string) => sommes.filter((s) => s.statut === statut).map((s) => ({ devise: s.devise, montant: s._sum.montant ?? 0 }));
  return {
    ouvert,
    affilie: {
      statut: a.statut,
      code: a.code,
      lien: `${env.appUrl}/a/${a.code}`,
      nomPublic: a.nomPublic,
      tauxBp: a.tauxBp ?? REGLES.tauxBp,
      raison: a.statut === "REFUSE" || a.statut === "SUSPENDU" ? a.raison : null,
      clics,
      essais,
      abonnesActifs: new Set(membres.map((m) => m.userId)).size,
      enAttente: somme("EN_ATTENTE"),
      payables: somme("PAYABLE"),
      versees: somme("VERSEE"),
      versements: versements.map((v) => ({ mois: v.mois, montant: v.montant, devise: v.devise, paye: Boolean(v.payeLe) })),
    },
  };
}

const POLICES = path.join(process.cwd(), "assets", "pdf");

/** Relevé mensuel des commissions, en PDF (sans aucune donnée des familles). */
export async function releveAffilie(actor: SessionUser | null, mois: string): Promise<Buffer> {
  if (!actor) throw new UnauthenticatedError();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) throw new ValidationError();
  const a = await db.affilie.findUnique({ where: { userId: actor.id } });
  if (!a) throw new NotFoundError();
  const debut = new Date(`${mois}-01T00:00:00Z`);
  const fin = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + 1, 1));
  const lignes = await db.commissionAffilie.findMany({ where: { affilieId: a.id, createdAt: { gte: debut, lt: fin } }, orderBy: { createdAt: "asc" } });
  const locale = actor.locale;
  const t = traducteur(locale, "affiliation");
  const doc = new PDFDocument({ size: "A4", margin: 48, font: path.join(POLICES, "instrument-sans-latin-400-normal.woff"), info: { Title: t("releveTitre", { mois }) } });
  doc.registerFont("titre", path.join(POLICES, "newsreader-latin-500-normal.woff"));
  doc.registerFont("texte", path.join(POLICES, "instrument-sans-latin-400-normal.woff"));
  const morceaux: Buffer[] = [];
  doc.on("data", (c: Buffer) => morceaux.push(c));
  const fini = new Promise<void>((ok) => doc.on("end", () => ok()));
  doc.font("titre").fontSize(22).text(t("releveTitre", { mois }));
  doc.font("texte").fontSize(11).text(`${a.nomPublic} · ${a.code}`).moveDown();
  const m = (n: number, d: string) => formatMoney({ amount: n, currency: d }, locale);
  const jour = (d: Date) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(d);
  for (const l of lignes) {
    doc.fontSize(10).text(t("releveLigne", { date: jour(l.createdAt), base: m(l.baseHT, l.devise), taux: l.tauxBp / 100, montant: m(l.montant, l.devise), statut: l.statut }));
  }
  if (!lignes.length) doc.fontSize(10).text(t("releveVide"));
  const total = new Map<string, number>();
  for (const l of lignes) if (l.statut !== "ANNULEE") total.set(l.devise, (total.get(l.devise) ?? 0) + l.montant);
  doc.moveDown();
  for (const [d, n] of total) doc.fontSize(11).text(t("releveTotal", { montant: m(n, d) }));
  doc.moveDown().fontSize(9).fillColor("#68616a").text(t("releveMention"));
  doc.end();
  await fini;
  return Buffer.concat(morceaux);
}

/* ------------------------------------------------------------------ */
/* Administration (Hamid)                                              */
/* ------------------------------------------------------------------ */

function exigerAdmin(actor: SessionUser | null) {
  if (!actor) throw new UnauthenticatedError();
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!admins.includes(actor.email.toLowerCase())) throw new NotFoundError();
}

export function estAdmin(actor: SessionUser | null): boolean {
  try {
    exigerAdmin(actor);
    return true;
  } catch {
    return false;
  }
}

export async function listeAffiliesAdmin(actor: SessionUser | null) {
  exigerAdmin(actor);
  const [affilies, bloques, versements] = await Promise.all([
    db.affilie.findMany({ orderBy: { createdAt: "desc" } }),
    db.abonneAffilie.findMany({ where: { bloque: true } }),
    db.versementAffilie.findMany({ where: { payeLe: null }, orderBy: { createdAt: "desc" } }),
  ]);
  const noms = new Map(affilies.map((a) => [a.id, a.nomPublic]));
  return {
    affilies: affilies.map((a) => ({
      id: a.id,
      nomPublic: a.nomPublic,
      code: a.code,
      statut: a.statut,
      statutEntreprise: a.statutEntreprise,
      numeroEntreprise: a.numeroEntreprise,
      site: a.site,
      conditionsVersion: a.conditionsVersion,
      raison: a.raison,
      createdAt: a.createdAt,
    })),
    bloques: bloques.map((b) => ({ id: b.id, affilie: noms.get(b.affilieId) ?? "", raison: b.raison, le: b.rattacheLe })),
    versements: versements.map((v) => ({ id: v.id, affilie: noms.get(v.affilieId) ?? "", mois: v.mois, montant: v.montant, devise: v.devise })),
  };
}

/** Valider, refuser ou suspendre un affilié, toujours avec une raison écrite pour un refus ou une suspension. */
export async function deciderAffilie(actor: SessionUser | null, affilieId: string, decision: "VALIDE" | "REFUSE" | "SUSPENDU", raison: string) {
  exigerAdmin(actor);
  if (!["VALIDE", "REFUSE", "SUSPENDU"].includes(decision)) throw new ValidationError();
  const r = raison.trim().slice(0, 300);
  if (decision !== "VALIDE" && !r) throw new ValidationError("erreurs.affiliation.raison");
  const a = await db.affilie.findUnique({ where: { id: affilieId } });
  if (!a) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    await tx.affilie.update({ where: { id: a.id }, data: { statut: decision, raison: r || null, decideLe: new Date() } });
    // Suspension : les commissions non versées sont annulées.
    if (decision === "SUSPENDU") {
      await tx.commissionAffilie.updateMany({ where: { affilieId: a.id, statut: { in: ["EN_ATTENTE", "PAYABLE"] } }, data: { statut: "ANNULEE", raison: r } });
      await tx.versementAffilie.deleteMany({ where: { affilieId: a.id, payeLe: null } });
    }
  });
}

/** Rattachement bloqué par un contrôle : garder (commissions à venir) ou refuser (aucune commission). */
export async function deciderRattachement(actor: SessionUser | null, abonneAffilieId: string, garder: boolean) {
  exigerAdmin(actor);
  const b = await db.abonneAffilie.findUnique({ where: { id: abonneAffilieId } });
  if (!b) throw new NotFoundError();
  await db.abonneAffilie.update({ where: { id: b.id }, data: garder ? { bloque: false } : { raison: "refuse_controle" } });
}

export async function preparerVersementsAdmin(actor: SessionUser | null, mois: string) {
  exigerAdmin(actor);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) throw new ValidationError();
  return preparerVersements(db, mois);
}

/** Liste à payer par virement : nom, statut, coordonnées déchiffrées, montant. À ne jamais journaliser. */
export async function exportVersementsAdmin(actor: SessionUser | null): Promise<string> {
  exigerAdmin(actor);
  const vs = await db.versementAffilie.findMany({ where: { payeLe: null }, orderBy: { createdAt: "asc" } });
  const champ = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lignes = ["versement;affilie;statut;numero;titulaire;iban;montant;devise;mois"];
  for (const v of vs) {
    const a = await db.affilie.findUniqueOrThrow({ where: { id: v.affilieId } });
    const p = lirePaiement(a.paiementChiffre);
    const dec = currencyDigits(v.devise);
    const montant = (v.montant / 10 ** dec).toFixed(dec);
    lignes.push([v.id, a.nomPublic, a.statutEntreprise, a.numeroEntreprise ?? "", p.titulaire, p.iban, montant, v.devise, v.mois].map(champ).join(";"));
  }
  return lignes.join("\n") + "\n";
}

export async function marquerVersementPayeAdmin(actor: SessionUser | null, versementId: string, reference: string) {
  exigerAdmin(actor);
  if (!(await db.versementAffilie.findUnique({ where: { id: versementId } }))) throw new NotFoundError();
  await marquerVersementPaye(db, versementId, reference.trim().slice(0, 80));
}

function chiffrerPaiement(p: { titulaire: string; iban: string }): string {
  const { donnees, cleChiffree } = chiffrer(Buffer.from(JSON.stringify(p)));
  return `${cleChiffree}|${donnees.toString("base64")}`;
}

function lirePaiement(chiffre: string | null): { titulaire: string; iban: string } {
  if (!chiffre) return { titulaire: "", iban: "" };
  const [cle, donnees] = chiffre.split("|");
  return JSON.parse(dechiffrer(Buffer.from(donnees, "base64"), cle).toString()) as { titulaire: string; iban: string };
}
