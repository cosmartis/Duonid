/**
 * Fichier d'agenda iCalendar (RFC 5545) pour l'abonnement Google ou Apple.
 * Les nuits de garde sont des journées entières, sans heure : aucun fuseau n'intervient.
 */
import { addDays, toEpochDay, type CivilDate } from "../dates";

export interface NuitAgenda {
  nuit: CivilDate;
  /** Identifiant opaque du parent (pour regrouper), et son prénom affiché. */
  parent: string | null;
  nom: string;
}

export interface BlocAgenda {
  debut: CivilDate;
  /** Dernière nuit incluse. */
  fin: CivilDate;
  parent: string;
  nom: string;
}

/** Regroupe les nuits consécutives chez le même parent. */
export function blocsConsecutifs(nuits: NuitAgenda[]): BlocAgenda[] {
  const blocs: BlocAgenda[] = [];
  for (const n of [...nuits].sort((a, b) => toEpochDay(a.nuit) - toEpochDay(b.nuit))) {
    if (!n.parent) continue;
    const dernier = blocs.at(-1);
    if (dernier && dernier.parent === n.parent && addDays(dernier.fin, 1) === n.nuit) dernier.fin = n.nuit;
    else blocs.push({ debut: n.nuit, fin: n.nuit, parent: n.parent, nom: n.nom });
  }
  return blocs;
}

/** Échappement des textes (virgule, point-virgule, antislash, retour à la ligne). */
export function echapper(t: string): string {
  return t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lignes de 75 octets au plus, suite précédée d'une espace (sans couper un caractère UTF-8). */
export function plier(ligne: string): string {
  const out: string[] = [];
  let cur = "";
  let octets = 0;
  for (const ch of ligne) {
    const n = Buffer.byteLength(ch);
    const max = out.length === 0 ? 75 : 74;
    if (octets + n > max) {
      out.push(cur);
      cur = "";
      octets = 0;
    }
    cur += ch;
    octets += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const dateIcs = (d: CivilDate) => d.replaceAll("-", "");

export function genererIcs(v: {
  nomAgenda: string;
  domaine: string;
  /** Préfixe stable des identifiants (haché, sans donnée personnelle). */
  prefixeUid: string;
  titre: (nom: string) => string;
  blocs: BlocAgenda[];
  maintenant: Date;
}): string {
  const stamp = v.maintenant.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lignes = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${echapper(v.domaine)}//agenda//FR`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${echapper(v.nomAgenda)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const b of v.blocs) {
    lignes.push(
      "BEGIN:VEVENT",
      `UID:${v.prefixeUid}-${dateIcs(b.debut)}-${b.parent}@${v.domaine}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateIcs(b.debut)}`,
      `DTEND;VALUE=DATE:${dateIcs(addDays(b.fin, 1))}`,
      `SUMMARY:${echapper(v.titre(b.nom))}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lignes.push("END:VCALENDAR");
  return lignes.map(plier).join("\r\n") + "\r\n";
}
