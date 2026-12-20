import { z } from "zod";

/**
 * Schéma d'un fichier pays (config/pays/XX.json).
 * Règle : une valeur non vérifiée reste vide (null ou liste vide).
 * Un pays ne peut passer à « ouvert » que si `manquants()` ne renvoie rien.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.object({ source: z.string().min(1), verifieLe: isoDate });

export const FONCTIONS = ["SANTE", "PAIEMENT_PARENTS", "ASSISTANT_IA", "AFFILIATION", "DOCUMENTS", "POSITION"] as const;
export type Fonction = (typeof FONCTIONS)[number];

export const urgenceSchema = z.object({
  numero: z.string().regex(/^[0-9 ]{2,15}$/),
  /** Clé de traduction du libellé (messages: aide.urgences.<usage>). */
  usage: z.enum(["police", "secours_europe", "samu", "pompiers", "violences_femmes", "enfance_danger", "sourds"]),
  urgence: z.boolean(),
  source: z.string().url(),
  verifieLe: isoDate,
});

export const paysSchema = z.object({
  code: z.string().regex(/^[A-Z]{2}$/),
  etat: z.enum(["ferme", "liste_attente", "ouvert"]),
  vague: z.number().int().min(1).nullable(),
  /** Langues proposées, la première est celle par défaut. Codes BCP 47. */
  langues: z.array(z.string()).min(1).nullable(),
  languesSource: source.nullable(),
  devise: z.string().regex(/^[A-Z]{3}$/).nullable(),
  deviseSource: source.nullable(),
  /**
   * Fuseaux et premier jour de la semaine : lus dans les données CLDR du moteur
   * (Intl.Locale), donc pas stockés ici. Ce champ permet seulement de forcer une valeur vérifiée.
   */
  premierJourSemaine: z.union([z.literal(1), z.literal(6), z.literal(7)]).nullable(),
  urgences: z.array(urgenceSchema),
  vacances: z
    .object({
      source: z.enum(["data.education.gouv.fr", "ical", "manuel"]),
      regions: z.array(z.string()).nullable(),
      verifieLe: isoDate,
    })
    .nullable(),
  joursFeries: source.nullable(),
  envois: z
    .object({
      canaux: z.array(z.enum(["email", "partage", "push"])).min(1),
      heuresCalmes: z.object({ debut: z.string().regex(/^\d{2}:\d{2}$/), fin: z.string().regex(/^\d{2}:\d{2}$/) }),
      mentionArret: z.string().min(1).nullable(),
      source: z.string().min(1),
      verifieLe: isoDate,
    })
    .nullable(),
  prix: z
    .object({
      mensuelFamille: z.number().int().positive(),
      mensuelParent: z.number().int().positive(),
      annuelFamille: z.number().int().positive(),
      /** Essai gratuit sans carte, en jours. */
      essaiJours: z.number().int().min(0).max(60),
      source: z.string().min(1),
      verifieLe: isoDate,
    })
    .nullable(),
  /** Délai légal pour prévenir avant un renouvellement annuel (jours avant l'échéance). À confirmer par le juriste. */
  renouvellement: source.extend({ preavisMinJours: z.number().int().min(0), preavisMaxJours: z.number().int().min(1) }).nullable(),
  taxe: source.extend({ taux: z.number().int().min(0).max(10_000), mode: z.string().min(1) }).nullable(),
  moyensPaiement: z.array(z.string()).nullable(),
  /** Paiement entre parents : fournisseur qui prend en charge ce pays, et devise des comptes. Vide tant que ce n'est pas vérifié. */
  paiementParents: source.extend({ fournisseur: z.literal("stripe_connect"), devise: z.string().length(3) }).nullable(),
  legal: z
    .object({
      pages: z.array(z.string()).min(1),
      ageMinimum: z.number().int().min(13),
      reglesDonnees: z.string().min(1),
      relu: z.boolean(),
      source: z.string().min(1),
      verifieLe: isoDate,
    })
    .nullable(),
  fonctions: z.record(z.enum(FONCTIONS), z.boolean()),
});

export type Pays = z.infer<typeof paysSchema>;

/** Liste des champs à compléter avant l'ouverture. */
export function manquants(p: Pays): string[] {
  const m: string[] = [];
  if (!p.langues || !p.languesSource) m.push("langues");
  if (!p.devise || !p.deviseSource) m.push("devise");
  if (!p.urgences.some((u) => u.urgence)) m.push("urgences (au moins un numéro d'urgence vérifié)");
  if (!p.vacances) m.push("vacances (source des vacances scolaires)");
  if (!p.joursFeries) m.push("joursFeries");
  if (!p.envois) m.push("envois (canaux, heures calmes)");
  else if (!p.envois.mentionArret) m.push("envois.mentionArret");
  if (!p.prix) m.push("prix");
  if (!p.renouvellement) m.push("renouvellement (préavis légal avant un renouvellement annuel)");
  if (!p.taxe) m.push("taxe");
  if (!p.moyensPaiement?.length) m.push("moyensPaiement");
  if (!p.legal) m.push("legal (pages, âge minimum, règles sur les données)");
  else if (!p.legal.relu) m.push("legal.relu (relecture par un professionnel)");
  return m;
}
