/**
 * Qui a les enfants telle nuit ? Priorité : échange accepté, puis période acceptée, puis rythme.
 * Seuls les éléments acceptés par les deux parents comptent ici.
 * Un nouveau rythme ne change pas le passé : chaque rythme vaut à partir de sa date de départ,
 * jusqu'au départ du rythme suivant.
 */
import { addDays, countNights, diffDays, toEpochDay, type CivilDate } from "../dates";
import { coteSelonRythme, type Cote, type Rythme } from "./rythmes";

export interface RythmeAccepte extends Rythme {
  id: string;
  /** Membre qui joue le rôle "A" (celui qui commence). */
  parentA: string;
  parentB: string;
}

export interface PeriodeAcceptee {
  id: string;
  premiereNuit: CivilDate;
  derniereNuit: CivilDate;
  /** entiere : toute la période chez `parent`. moitie : `parent` jusqu'à la veille du relais, puis l'autre. */
  mode: "entiere" | "moitie";
  parent: string;
  autre: string;
  relais?: CivilDate | null;
}

export interface EchangeAccepte {
  id: string;
  nuit: CivilDate;
  parent: string;
}

export type Source = "echange" | "periode" | "rythme";

export interface Nuit {
  nuit: CivilDate;
  parent: string | null;
  source: Source | null;
}

/** Jour de relais proposé pour une moitié-moitié : la nuit du milieu (16 nuits → la 9e). */
export function relaisMilieu(premiere: CivilDate, derniere: CivilDate): CivilDate {
  return addDays(premiere, Math.floor(countNights(premiere, derniere) / 2));
}

export function parentSelonPeriode(p: PeriodeAcceptee, nuit: CivilDate): string | null {
  const t = toEpochDay(nuit);
  if (t < toEpochDay(p.premiereNuit) || t > toEpochDay(p.derniereNuit)) return null;
  if (p.mode === "entiere") return p.parent;
  const relais = p.relais ?? relaisMilieu(p.premiereNuit, p.derniereNuit);
  return t < toEpochDay(relais) ? p.parent : p.autre;
}

export function parentSelonRythmes(rythmes: RythmeAccepte[], nuit: CivilDate): string | null {
  // Le rythme en vigueur est celui dont le départ est le plus récent sans dépasser la nuit.
  let courant: RythmeAccepte | null = null;
  for (const r of rythmes) {
    if (toEpochDay(r.debut) <= toEpochDay(nuit) && (!courant || toEpochDay(r.debut) >= toEpochDay(courant.debut))) {
      courant = r;
    }
  }
  if (!courant) return null;
  const cote: Cote | null = coteSelonRythme(courant, nuit);
  return cote === "A" ? courant.parentA : cote === "B" ? courant.parentB : null;
}

export function resoudreNuit(
  nuit: CivilDate,
  data: { rythmes: RythmeAccepte[]; periodes: PeriodeAcceptee[]; echanges: EchangeAccepte[] },
): Nuit {
  // En cas de doublon, l'élément le plus récent de la liste (ordre d'acceptation) l'emporte.
  for (let i = data.echanges.length - 1; i >= 0; i--) {
    if (data.echanges[i].nuit === nuit) return { nuit, parent: data.echanges[i].parent, source: "echange" };
  }
  for (let i = data.periodes.length - 1; i >= 0; i--) {
    const p = parentSelonPeriode(data.periodes[i], nuit);
    if (p) return { nuit, parent: p, source: "periode" };
  }
  const r = parentSelonRythmes(data.rythmes, nuit);
  return { nuit, parent: r, source: r ? "rythme" : null };
}

export function resoudrePlage(
  de: CivilDate,
  a: CivilDate,
  data: Parameters<typeof resoudreNuit>[1],
): Nuit[] {
  const n = diffDays(de, a) + 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => resoudreNuit(addDays(de, i), data));
}

/** Deux plages de nuits se chevauchent-elles ? */
export function chevauche(a1: CivilDate, a2: CivilDate, b1: CivilDate, b2: CivilDate): boolean {
  return toEpochDay(a1) <= toEpochDay(b2) && toEpochDay(b1) <= toEpochDay(a2);
}
