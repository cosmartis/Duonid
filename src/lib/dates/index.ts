/**
 * Dates de garde : une « nuit » est une date civile (AAAA-MM-JJ) sans heure ni fuseau.
 * La nuit du 19 décembre va du 19 au soir au 20 au matin.
 * Tous les calculs se font sur le calendrier pur (jours depuis l'époque),
 * jamais avec le fuseau du serveur ni du téléphone.
 */

export type CivilDate = string; // "AAAA-MM-JJ"

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function parseCivil(d: CivilDate): { y: number; m: number; day: number } {
  const match = RE.exec(d);
  if (!match) throw new Error(`Date invalide : ${d}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, day));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== day) {
    throw new Error(`Date inexistante : ${d}`);
  }
  return { y, m, day };
}

/** Nombre de jours depuis le 1970-01-01. */
export function toEpochDay(d: CivilDate): number {
  const { y, m, day } = parseCivil(d);
  return Math.round(Date.UTC(y, m - 1, day) / DAY_MS);
}

export function fromEpochDay(n: number): CivilDate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(d: CivilDate, n: number): CivilDate {
  return fromEpochDay(toEpochDay(d) + n);
}

/** Différence b - a en jours. */
export function diffDays(a: CivilDate, b: CivilDate): number {
  return toEpochDay(b) - toEpochDay(a);
}

/** Nombre de nuits de `first` à `last`, bornes incluses. */
export function countNights(first: CivilDate, last: CivilDate): number {
  const n = diffDays(first, last) + 1;
  if (n < 1) throw new Error("La dernière nuit précède la première.");
  return n;
}

export function nightsBetween(first: CivilDate, last: CivilDate): CivilDate[] {
  const n = countNights(first, last);
  return Array.from({ length: n }, (_, i) => addDays(first, i));
}

/** Jour ISO : 1 = lundi … 7 = dimanche. */
export function isoDayOfWeek(d: CivilDate): number {
  // 1970-01-01 était un jeudi (4).
  return ((((toEpochDay(d) + 3) % 7) + 7) % 7) + 1;
}

/** Semaine ISO 8601 et année ISO (qui peut différer de l'année civile). */
export function isoWeek(d: CivilDate): { year: number; week: number } {
  const thursday = addDays(d, 4 - isoDayOfWeek(d));
  const year = parseCivil(thursday).y;
  const week = Math.floor(diffDays(`${year}-01-01`, thursday) / 7) + 1;
  return { year, week };
}

/** 52 ou 53 semaines ISO dans l'année. */
export function isoWeeksInYear(year: number): number {
  return isoWeek(`${year}-12-28`).week;
}

/** Vrai si deux semaines consécutives ont la même parité (passage d'une année de 53 semaines). */
export function parityBreakAfter(d: CivilDate): boolean {
  const a = isoWeek(d).week % 2;
  const b = isoWeek(addDays(d, 7)).week % 2;
  return a === b;
}

/** Premier jour de la semaine : 1 = lundi, 6 = samedi, 7 = dimanche (convention Intl). */
export type FirstDay = 1 | 6 | 7;

export function startOfWeek(d: CivilDate, firstDay: FirstDay): CivilDate {
  const offset = (isoDayOfWeek(d) - firstDay + 7) % 7;
  return addDays(d, -offset);
}

/** Les 7 dates de la semaine affichée qui contient `d`. */
export function weekDates(d: CivilDate, firstDay: FirstDay): CivilDate[] {
  const start = startOfWeek(d, firstDay);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Vérifie qu'un fuseau IANA est connu du moteur. */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Date civile en cours dans un fuseau donné, à l'instant `now` (UTC). */
export function civilDateInZone(now: Date, timeZone: string): CivilDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Affiche une date civile sans jamais la décaler par un fuseau. */
export function formatCivil(d: CivilDate, locale: string, options: Intl.DateTimeFormatOptions = {}): string {
  const { y, m, day } = parseCivil(d);
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, day, 12)),
  );
}
