import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { manquants, paysSchema, type Fonction, type Pays } from "./schema";

export { manquants, type Pays, type Fonction };

const DIR = path.join(process.cwd(), "config", "pays");
let cache: Map<string, Pays> | null = null;

export function chargerPays(): Map<string, Pays> {
  if (cache) return cache;
  const map = new Map<string, Pays>();
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
    const data = paysSchema.parse(JSON.parse(readFileSync(path.join(DIR, file), "utf8")));
    if (`${data.code}.json` !== file) throw new Error(`Le fichier ${file} déclare le code ${data.code}.`);
    if (data.etat === "ouvert" && manquants(data).length > 0) {
      throw new Error(`${data.code} est « ouvert » mais incomplet : ${manquants(data).join(", ")}`);
    }
    map.set(data.code, data);
  }
  cache = map;
  return map;
}

export function getPays(code: string | null | undefined): Pays | null {
  if (!code) return null;
  return chargerPays().get(code.toUpperCase()) ?? null;
}

/**
 * Un pays accepte des familles s'il est ouvert, ou, hors production,
 * s'il figure dans DUONID_PAYS_TEST (pour développer avant l'ouverture).
 */
export function paysAccepteFamilles(code: string | null | undefined): boolean {
  const p = getPays(code);
  if (!p) return false;
  if (p.etat === "ouvert") return true;
  if (process.env.NODE_ENV === "production") return false;
  const test = (process.env.DUONID_PAYS_TEST ?? "").split(",").map((s) => s.trim().toUpperCase());
  return test.includes(p.code);
}

/** Fuseaux IANA du pays, lus dans CLDR. */
export function fuseauxDuPays(code: string): string[] {
  // Selon la version du moteur : méthode getTimeZones() ou propriété timeZones.
  const loc = new Intl.Locale(`und-${code}`) as Intl.Locale & {
    getTimeZones?: () => string[];
    timeZones?: string[];
  };
  return loc.getTimeZones?.() ?? loc.timeZones ?? [];
}

/** Premier jour de la semaine : valeur vérifiée du fichier, sinon CLDR. */
export function premierJour(code: string): 1 | 6 | 7 {
  const p = getPays(code);
  if (p?.premierJourSemaine) return p.premierJourSemaine;
  const loc = new Intl.Locale(`und-${code}`) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const f = (loc.getWeekInfo?.() ?? loc.weekInfo)?.firstDay ?? 1;
  return f === 6 || f === 7 ? f : 1;
}

/**
 * Interrupteur de fonction (section 8 du CLAUDE.md).
 * En production : seulement si le fichier pays l'active.
 * Hors production : aussi via DUONID_FONCTIONS_TEST (liste séparée par des virgules).
 */
export function fonctionActive(f: Fonction, pays: string | null | undefined): boolean {
  const p = getPays(pays);
  if (p?.fonctions[f]) return true;
  if (process.env.NODE_ENV === "production") return false;
  return (process.env.DUONID_FONCTIONS_TEST ?? "").split(",").map((s) => s.trim()).includes(f);
}

/**
 * Paiement entre parents possible : les deux pays pris en charge, dans la devise du groupe.
 * Hors production, DUONID_CONNECT_TEST liste des pays considérés comme pris en charge (tests).
 */
export function paiementParentsPossible(paysA: string | null | undefined, paysB: string | null | undefined, devise: string): boolean {
  const ok = (code: string | null | undefined) => {
    const p = getPays(code);
    if (!p) return false;
    if (p.paiementParents) return p.paiementParents.devise === devise;
    if (process.env.NODE_ENV === "production") return false;
    return (process.env.DUONID_CONNECT_TEST ?? "").split(",").map((s) => s.trim()).includes(p.code) && p.devise === devise;
  };
  return ok(paysA) && ok(paysB);
}
