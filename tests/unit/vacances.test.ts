import { describe, expect, it } from "vitest";
import { periodesDepuisEducation, periodesDepuisIcal } from "@/lib/planning/vacances";
import { contraste, PALETTE, TEXTE_SUR_COULEUR, couleursValides } from "@/lib/planning/couleurs";
import { countNights } from "@/lib/dates";

describe("vacances officielles (France)", () => {
  // Forme des enregistrements de data.education.gouv.fr : instants en UTC.
  const records = [
    { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone A", population: "-", annee_scolaire: "2026-2027", location: "Lyon" },
    { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone A", population: "-", annee_scolaire: "2026-2027", location: "Grenoble" },
    { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", zones: "Zone C", population: "-", annee_scolaire: "2026-2027", location: "Paris" },
    { description: "Pont", start_date: "2026-12-18T23:00:00+00:00", end_date: "2026-12-19T23:00:00+00:00", zones: "Zone B", population: "Enseignants", annee_scolaire: "2026-2027", location: "Nantes" },
  ];
  it("Noël 2026 : du 19 décembre au 3 janvier, 16 nuits, une période par zone", () => {
    const p = periodesDepuisEducation(records, "Europe/Paris");
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ libelle: "Vacances de Noël", premiereNuit: "2026-12-19", derniereNuit: "2027-01-03" });
    expect(countNights(p[0].premiereNuit, p[0].derniereNuit)).toBe(16);
    expect(p.map((x) => x.region).sort()).toEqual(["A", "C"]);
  });
});

describe("import iCal", () => {
  it("lit les journées entières, DTEND exclusif, lignes repliées", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "DTSTART;VALUE=DATE:20270109",
      "DTEND;VALUE=DATE:20270125",
      "SUMMARY:Summer holidays\\, term 1",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "DTSTART;VALUE=DATE:20270410",
      "DTEND;VALUE=DATE:20270426",
      "SUMMARY:Autumn",
      " break",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const p = periodesDepuisIcal(ics);
    expect(p).toEqual([
      { libelle: "Summer holidays, term 1", region: null, anneeScolaire: null, premiereNuit: "2027-01-09", derniereNuit: "2027-01-24" },
      { libelle: "Autumnbreak", region: null, anneeScolaire: null, premiereNuit: "2027-04-10", derniereNuit: "2027-04-25" },
    ]);
  });
});

describe("couleurs du planning", () => {
  it("chaque couleur garde un texte lisible (contraste ≥ 4,5:1), en clair et en sombre", () => {
    for (const c of PALETTE) {
      expect(contraste(c.clair, TEXTE_SUR_COULEUR), c.cle).toBeGreaterThanOrEqual(4.5);
      expect(contraste(c.sombre, TEXTE_SUR_COULEUR), c.cle).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("deux couleurs identiques sont refusées", () => {
    expect(couleursValides(0, 0)).toBe(false);
    expect(couleursValides(0, 1)).toBe(true);
    expect(couleursValides(0, 99)).toBe(false);
  });
});
