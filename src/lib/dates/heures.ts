/**
 * Heures locales d'un fuseau IANA, sans dépendre du fuseau du serveur.
 * Sert aux heures calmes (21 h – 8 h chez le destinataire) et au rappel du lendemain à 18 h.
 */
import { addDays, civilDateInZone, type CivilDate } from "./index";

function decalage(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return local - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Instant correspondant à une heure locale. Une heure sautée (passage à l'heure d'été) avance d'une heure. */
export function instantLocal(date: CivilDate, heure: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = heure.split(":").map(Number);
  const naif = Date.UTC(y, m - 1, d, h, mi);
  let t = naif - decalage(new Date(naif), timeZone);
  t = naif - decalage(new Date(t), timeZone);
  return new Date(t);
}

/** Heure locale (0 à 23) d'un instant. */
export function heureLocale(instant: Date, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "2-digit" }).format(instant),
  );
}

export const HEURES_CALMES = { debut: 21, fin: 8 } as const;

/**
 * Prochain moment où l'on peut écrire au destinataire : pas entre 21 h et 8 h chez lui,
 * sauf changement le jour même (urgent).
 */
export function prochainCreneau(instant: Date, timeZone: string, urgent = false): Date {
  if (urgent) return instant;
  const h = heureLocale(instant, timeZone);
  if (h >= HEURES_CALMES.fin && h < HEURES_CALMES.debut) return instant;
  const jour = civilDateInZone(instant, timeZone);
  const cible = h >= HEURES_CALMES.debut ? addDays(jour, 1) : jour;
  return instantLocal(cible, `${String(HEURES_CALMES.fin).padStart(2, "0")}:00`, timeZone);
}

/** Rappel automatique : le lendemain à 18 h, heure du destinataire. */
export function rappelLendemain(instant: Date, timeZone: string): Date {
  return instantLocal(addDays(civilDateInZone(instant, timeZone), 1), "18:00", timeZone);
}
