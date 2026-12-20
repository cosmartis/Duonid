import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { FALLBACK_LOCALE, findLocale } from "./locales";
import { pseudoMessages, type Messages } from "./pseudo";

/** Fichiers de base par langue. Les variantes régionales s'ajoutent ici avec seulement leurs différences. */
const BASE: Record<string, Messages> = { fr, en };
const VARIANTS: Record<string, Messages> = {};

function deepMerge(target: Messages, source: Messages): Messages {
  const out: Messages = { ...target };
  for (const [k, v] of Object.entries(source)) {
    const t = out[k];
    out[k] = typeof v === "object" && typeof t === "object" ? deepMerge(t, v) : v;
  }
  return out;
}

const cache = new Map<string, Messages>();

/** Messages d'une langue : secours anglais, puis langue de base, puis variante régionale. */
export function getMessages(locale: string): Messages {
  const cached = cache.get(locale);
  if (cached) return cached;
  const def = findLocale(locale);
  let result: Messages;
  if (def?.pseudo) {
    result = pseudoMessages(BASE[FALLBACK_LOCALE], def.pseudo);
  } else {
    const base = locale.split("-")[0];
    result = deepMerge(BASE[FALLBACK_LOCALE], BASE[base] ?? {});
    if (VARIANTS[locale]) result = deepMerge(result, VARIANTS[locale]);
  }
  cache.set(locale, result);
  return result;
}

export const REFERENCE_MESSAGES = fr;
export const ALL_BASE_MESSAGES = BASE;
