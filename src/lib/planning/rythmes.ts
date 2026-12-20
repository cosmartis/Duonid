/**
 * Moteur des rythmes de garde. Calculs purs sur des dates civiles (nuits), sans fuseau.
 * Un rythme dit, pour chaque nuit à partir de sa date de départ, quel parent ("A" ou "B") a les enfants.
 * "A" est le parent qui commence.
 */
import { addDays, diffDays, isoDayOfWeek, isoWeek, toEpochDay, type CivilDate } from "../dates";

export type Cote = "A" | "B";

export const TYPES_RYTHME = [
  "semaine",
  "semaine_parite",
  "deux_semaines",
  "2-2-5-5",
  "2-2-3",
  "3-4-4-3",
  "weekend_sur_deux",
  "personnalise",
] as const;
export type TypeRythme = (typeof TYPES_RYTHME)[number];

export interface Rythme {
  type: TypeRythme;
  /** Première nuit du rythme. Pour les rythmes à cycle, elle fixe le jour du relais. */
  debut: CivilDate;
  /** semaine_parite : le parent "A" a les semaines ISO impaires (sinon paires). */
  impairesPourA?: boolean;
  /** personnalise : un cycle de 7 ou 14 nuits, jour par jour, à partir de `debut`. */
  jours?: Cote[];
}

/** Blocs alternés A, B, A, B… (en nuits) pour chaque rythme à cycle. */
const BLOCS: Partial<Record<TypeRythme, number[]>> = {
  semaine: [7, 7],
  deux_semaines: [14, 14],
  // 2-2-5-5 : 2 nuits chacun, puis 5 nuits chacun (cycle de 14 nuits).
  "2-2-5-5": [2, 2, 5, 5],
  // 2-2-3 : 2-2-3 puis 2-2-3 en sens inverse (cycle de 14 nuits).
  "2-2-3": [2, 2, 3, 2, 2, 3],
  "3-4-4-3": [3, 4, 4, 3],
  // Un week-end sur deux : 2 nuits (vendredi et samedi si le départ est un vendredi) pour A, puis 12 pour B.
  weekend_sur_deux: [2, 12],
};

export function cycleDuRythme(r: Rythme): Cote[] {
  if (r.type === "personnalise") {
    const j = r.jours ?? [];
    if (j.length !== 7 && j.length !== 14) throw new Error("Un rythme personnalisé fait 7 ou 14 nuits.");
    return j;
  }
  const blocs = BLOCS[r.type];
  if (!blocs) throw new Error(`Rythme sans cycle : ${r.type}`);
  const out: Cote[] = [];
  blocs.forEach((n, i) => {
    for (let k = 0; k < n; k++) out.push(i % 2 === 0 ? "A" : "B");
  });
  return out;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Parent qui a les enfants la nuit `nuit` selon le rythme, ou null avant le départ. */
export function coteSelonRythme(r: Rythme, nuit: CivilDate): Cote | null {
  if (toEpochDay(nuit) < toEpochDay(r.debut)) return null;
  if (r.type === "semaine_parite") {
    // La « semaine » va du jour du relais au jour du relais suivant.
    // Sa parité est celle de la semaine ISO de son premier jour.
    const relais = isoDayOfWeek(r.debut);
    const debutSemaine = addDays(nuit, -mod(isoDayOfWeek(nuit) - relais, 7));
    const impaire = isoWeek(debutSemaine).week % 2 === 1;
    const pourA = r.impairesPourA ?? true;
    return impaire === pourA ? "A" : "B";
  }
  const cycle = cycleDuRythme(r);
  return cycle[mod(diffDays(r.debut, nuit), cycle.length)];
}

/**
 * Semaine paire/impaire : dates de relais où deux semaines de même parité se suivent
 * (passage d'une année ISO de 53 semaines). L'écran le signale et propose une règle.
 */
export function rupturesDeParite(r: Rythme, de: CivilDate, a: CivilDate): CivilDate[] {
  if (r.type !== "semaine_parite") return [];
  const out: CivilDate[] = [];
  const relais = isoDayOfWeek(r.debut);
  let d = addDays(de, mod(relais - isoDayOfWeek(de), 7));
  while (toEpochDay(d) <= toEpochDay(a)) {
    const avant = isoWeek(addDays(d, -7)).week % 2;
    const apres = isoWeek(d).week % 2;
    if (avant === apres && toEpochDay(d) > toEpochDay(r.debut)) out.push(d);
    d = addDays(d, 7);
  }
  return out;
}

/** Dates où les enfants changent de maison (premier soir chez l'autre parent). */
export function joursDeRelais(cote: (nuit: CivilDate) => Cote | null, de: CivilDate, a: CivilDate): CivilDate[] {
  const out: CivilDate[] = [];
  let prev = cote(addDays(de, -1));
  for (let d = de; toEpochDay(d) <= toEpochDay(a); d = addDays(d, 1)) {
    const c = cote(d);
    if (c && prev && c !== prev) out.push(d);
    prev = c;
  }
  return out;
}
