/**
 * Vacances scolaires : plusieurs sources derrière une même forme.
 * - France : API data.education.gouv.fr (jeu « fr-en-calendrier-scolaire ») ;
 * - import d'un fichier ou d'un lien iCal ;
 * - saisie à la main.
 * Une période de vacances est décrite par sa première et sa dernière nuit hors école.
 */
import { addDays, civilDateInZone, toEpochDay, type CivilDate } from "../dates";

export interface PeriodeVacances {
  libelle: string;
  region: string | null;
  anneeScolaire: string | null;
  premiereNuit: CivilDate;
  derniereNuit: CivilDate;
}

/** Enregistrement brut de data.education.gouv.fr (API explore v2.1). */
export interface EnregistrementEducation {
  description: string;
  start_date: string;
  end_date: string;
  zones: string;
  population?: string | null;
  annee_scolaire?: string | null;
  location?: string | null;
}

export const URL_EDUCATION =
  "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records";

/**
 * Convertit les enregistrements officiels en périodes, une par zone.
 * Les dates officielles sont des instants (fin des cours, reprise) : on les ramène
 * au calendrier du fuseau du pays. Première nuit = jour du début, dernière nuit = veille de la reprise.
 * Les lignes réservées aux enseignants sont ignorées, et les académies d'une même zone fusionnées.
 */
export function periodesDepuisEducation(records: EnregistrementEducation[], fuseau: string): PeriodeVacances[] {
  const parCle = new Map<string, PeriodeVacances>();
  for (const r of records) {
    if (r.population && /enseignant/i.test(r.population)) continue;
    const zone = /zone\s+([abc])/i.exec(r.zones)?.[1]?.toUpperCase();
    if (!zone) continue;
    const premiere = civilDateInZone(new Date(r.start_date), fuseau);
    const reprise = civilDateInZone(new Date(r.end_date), fuseau);
    if (toEpochDay(reprise) <= toEpochDay(premiere)) continue;
    const p: PeriodeVacances = {
      libelle: r.description.trim(),
      region: zone,
      anneeScolaire: r.annee_scolaire ?? null,
      premiereNuit: premiere,
      derniereNuit: addDays(reprise, -1),
    };
    parCle.set(`${zone}|${p.libelle}|${p.anneeScolaire}`, p);
  }
  return [...parCle.values()].sort((a, b) => toEpochDay(a.premiereNuit) - toEpochDay(b.premiereNuit));
}

/** Lecture minimale d'un fichier iCal : événements sur journées entières (DTEND exclusif). */
export function periodesDepuisIcal(texte: string, region: string | null = null): PeriodeVacances[] {
  // Dépliage des lignes longues (RFC 5545 : une ligne qui commence par un espace continue la précédente).
  const lignes = texte.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out: PeriodeVacances[] = [];
  let ev: { summary?: string; start?: CivilDate; end?: CivilDate } | null = null;
  const date = (v: string): CivilDate | undefined => {
    const m = /(\d{4})(\d{2})(\d{2})/.exec(v);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
  };
  for (const l of lignes) {
    if (l === "BEGIN:VEVENT") ev = {};
    else if (l === "END:VEVENT" && ev) {
      if (ev.start && ev.summary) {
        const fin = ev.end ?? addDays(ev.start, 1);
        if (toEpochDay(fin) > toEpochDay(ev.start)) {
          out.push({ libelle: ev.summary, region, anneeScolaire: null, premiereNuit: ev.start, derniereNuit: addDays(fin, -1) });
        }
      }
      ev = null;
    } else if (ev) {
      const [cle, ...reste] = l.split(":");
      const valeur = reste.join(":");
      const nom = cle.split(";")[0];
      if (nom === "SUMMARY") ev.summary = valeur.replace(/\\,/g, ",").replace(/\\n/gi, " ").trim().slice(0, 80);
      if (nom === "DTSTART") ev.start = date(valeur);
      if (nom === "DTEND") ev.end = date(valeur);
    }
  }
  return out;
}
