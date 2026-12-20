import "server-only";
import { chargerPays, fuseauxDuPays } from "@/lib/pays";
import { availableLocales } from "@/i18n/locales";

/** Liste des pays avec noms localisés (Intl), fuseaux et état d'ouverture. */
export function countryOptions(locale: string) {
  const names = new Intl.DisplayNames([locale, "en"], { type: "region" });
  return [...chargerPays().values()]
    .map((p) => ({ code: p.code, name: names.of(p.code) ?? p.code, zones: fuseauxDuPays(p.code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

export function localeOptions(locale: string) {
  return availableLocales().map((l) => {
    let name = l.code;
    if (!l.pseudo) {
      try {
        name = new Intl.DisplayNames([l.code], { type: "language" }).of(l.code) ?? l.code;
      } catch {
        /* nom inconnu : on garde le code */
      }
    }
    return { code: l.code, name: name.charAt(0).toLocaleUpperCase(locale) + name.slice(1), review: l.statut === "a_relire" };
  });
}

/** Pays proposé d'après la langue du navigateur (fr-FR → FR), à corriger par la personne. */
export function guessCountry(acceptLanguage: string | null): string | null {
  const m = acceptLanguage?.match(/[a-z]{2,3}-([A-Z]{2})/);
  return m?.[1] ?? null;
}
