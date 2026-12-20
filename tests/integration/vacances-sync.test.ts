/** Rafraîchissement des vacances officielles : rejouable, sans doublon, visible selon la zone du groupe. */
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import * as planning from "@/server/planning";
import { rafraichirVacancesFrance } from "@/worker/vacances";
import { makeFamily } from "../support/helpers";

const records = [
  { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone C", population: "-", annee_scolaire: "2026-2027" },
  { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone A", population: "Élèves", annee_scolaire: "2026-2027" },
  { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone A", population: "Enseignants", annee_scolaire: "2026-2027" },
];

describe("vacances officielles", () => {
  it("deux passages donnent le même résultat, et chaque groupe voit sa zone", async () => {
    const urls: string[] = [];
    const fake = async (url: string) => (urls.push(url), { results: records });
    const now = new Date("2026-12-10T12:00:00Z");
    expect(await rafraichirVacancesFrance(db as never, fake, now)).toBe(2);
    expect(await rafraichirVacancesFrance(db as never, fake, now)).toBe(2);
    expect(await db.vacances.count({ where: { countryCode: "FR", groupId: null } })).toBe(2);
    expect(urls[0]).toContain("data.education.gouv.fr");

    const { parent, groupId } = await makeFamily();
    await planning.setRegionScolaire(parent, groupId, "c");
    const v = await db.vacances.findFirstOrThrow({ where: { region: "C", groupId: null } });
    // Noël 2026 : du 19 décembre au 3 janvier inclus, 16 nuits.
    expect([v.premiereNuit, v.derniereNuit]).toEqual(["2026-12-19", "2027-01-03"]);
  });

  it("une réponse vide garde les dates connues", async () => {
    expect(await rafraichirVacancesFrance(db as never, async () => ({ results: [] }))).toBe(0);
    expect(await db.vacances.count({ where: { countryCode: "FR", groupId: null } })).toBe(2);
  });
});
