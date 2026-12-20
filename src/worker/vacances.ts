/**
 * Rafraîchissement des vacances scolaires officielles (tâche rejouable).
 * Remplace en une transaction les périodes officielles d'un pays : le résultat
 * est le même si la tâche tourne deux fois. Le téléchargement est injectable pour les tests.
 */
import type { PrismaClient } from "../generated/prisma/client";
import { periodesDepuisEducation, URL_EDUCATION, type EnregistrementEducation } from "../lib/planning/vacances";
import { addDays, civilDateInZone } from "../lib/dates";

export type Telechargeur = (url: string) => Promise<unknown>;

export const telechargerJson: Telechargeur = async (url) => {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.json();
};

/** Vacances de France depuis data.education.gouv.fr, de l'an dernier à dans deux ans. */
export async function rafraichirVacancesFrance(
  db: PrismaClient,
  telecharger: Telechargeur = telechargerJson,
  now = new Date(),
): Promise<number> {
  const fuseau = "Europe/Paris"; // fuseau de référence des dates officielles françaises métropolitaines
  const depuis = addDays(civilDateInZone(now, fuseau), -365);
  const records: EnregistrementEducation[] = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const q = new URLSearchParams({ where: `end_date >= date'${depuis}'`, limit: "100", offset: String(offset) });
    const page = (await telecharger(`${URL_EDUCATION}?${q.toString()}`)) as { results?: EnregistrementEducation[] };
    const lot = page.results ?? [];
    records.push(...lot);
    if (lot.length < 100) break;
  }
  const periodes = periodesDepuisEducation(records, fuseau);
  if (periodes.length === 0) return 0; // en cas de réponse vide, on garde les dates déjà connues
  await db.$transaction([
    db.vacances.deleteMany({ where: { countryCode: "FR", groupId: null, source: "data.education.gouv.fr" } }),
    db.vacances.createMany({
      data: periodes.map((p) => ({
        countryCode: "FR",
        region: p.region,
        libelle: p.libelle,
        anneeScolaire: p.anneeScolaire,
        premiereNuit: p.premiereNuit,
        derniereNuit: p.derniereNuit,
        source: "data.education.gouv.fr",
      })),
    }),
  ]);
  return periodes.length;
}
