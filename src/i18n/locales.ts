/**
 * Langues de l'application.
 * Toute langue reste « a_relire » tant qu'un locuteur natif ne l'a pas validée,
 * et une langue non relue n'est pas proposée en production.
 * Variantes régionales (en-GB, fr-CA…) : fichier commun + messages/<code>.json avec seulement les différences.
 */
export type LocaleStatut = "a_relire" | "relu";

export interface LocaleDef {
  code: string;
  dir: "ltr" | "rtl";
  statut: LocaleStatut;
  /** Fausse langue de test : jamais proposée en production. */
  pseudo?: "longue" | "rtl";
}

export const LOCALES: LocaleDef[] = [
  { code: "fr", dir: "ltr", statut: "a_relire" },
  { code: "en", dir: "ltr", statut: "a_relire" },
  { code: "en-XA", dir: "ltr", statut: "a_relire", pseudo: "longue" },
  { code: "ar-XB", dir: "rtl", statut: "a_relire", pseudo: "rtl" },
];

/** Langue de secours quand une clé manque. */
export const FALLBACK_LOCALE = "en";
export const DEFAULT_LOCALE = "fr";
export const LOCALE_COOKIE = "duonid_locale";

export function availableLocales(production = process.env.NODE_ENV === "production"): LocaleDef[] {
  return LOCALES.filter((l) => (production ? l.statut === "relu" && !l.pseudo : true));
}

export function findLocale(code: string | null | undefined): LocaleDef | null {
  if (!code) return null;
  return LOCALES.find((l) => l.code.toLowerCase() === code.toLowerCase()) ?? null;
}

/** Choisit la meilleure langue disponible pour une liste de préférences (navigateur). */
export function matchLocale(preferences: string[], production?: boolean): string {
  const list = availableLocales(production).filter((l) => !l.pseudo);
  for (const pref of preferences) {
    const exact = list.find((l) => l.code.toLowerCase() === pref.toLowerCase());
    if (exact) return exact.code;
    const base = pref.split("-")[0].toLowerCase();
    const partial = list.find((l) => l.code.split("-")[0].toLowerCase() === base);
    if (partial) return partial.code;
  }
  return list[0]?.code ?? DEFAULT_LOCALE;
}

export function parseAcceptLanguage(header: string | null): string[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.trim(), q: q ? Number(q) : 1 };
    })
    .filter((x) => x.tag && x.tag !== "*")
    .sort((a, b) => b.q - a.q)
    .map((x) => x.tag);
}
