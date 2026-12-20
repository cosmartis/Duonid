import { describe, expect, it } from "vitest";
import {
  addDays,
  civilDateInZone,
  countNights,
  formatCivil,
  isoWeek,
  isoWeeksInYear,
  nightsBetween,
  parityBreakAfter,
  startOfWeek,
  weekDates,
} from "@/lib/dates";

describe("nuits", () => {
  it("Noël 2026 : 16 nuits, relais le 27, reprise le 4 janvier", () => {
    const first = "2026-12-19";
    const last = "2027-01-03";
    expect(countNights(first, last)).toBe(16);
    const nights = nightsBetween(first, last);
    expect(addDays(first, nights.length / 2)).toBe("2026-12-27");
    expect(addDays(last, 1)).toBe("2027-01-04");
  });
  it("années bissextiles", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(countNights("2028-01-01", "2028-12-31")).toBe(366);
  });
  it("refuse une date inexistante", () => {
    expect(() => addDays("2027-02-29", 1)).toThrow();
  });
});

describe("semaines ISO", () => {
  it("2026 compte 53 semaines, 2027 en compte 52", () => {
    expect(isoWeeksInYear(2026)).toBe(53);
    expect(isoWeeksInYear(2027)).toBe(52);
  });
  it("le passage 2026 → 2027 enchaîne deux semaines impaires", () => {
    expect(isoWeek("2026-12-28")).toEqual({ year: 2026, week: 53 });
    expect(isoWeek("2027-01-04")).toEqual({ year: 2027, week: 1 });
    expect(parityBreakAfter("2026-12-28")).toBe(true);
    expect(parityBreakAfter("2026-12-21")).toBe(false);
  });
  it("le 1er janvier 2027 appartient à la semaine 53 de 2026", () => {
    expect(isoWeek("2027-01-01")).toEqual({ year: 2026, week: 53 });
  });
});

describe("premier jour de la semaine", () => {
  it("même semaine, début lundi, dimanche ou samedi", () => {
    const d = "2026-12-23"; // mercredi
    expect(startOfWeek(d, 1)).toBe("2026-12-21");
    expect(startOfWeek(d, 7)).toBe("2026-12-20");
    expect(startOfWeek(d, 6)).toBe("2026-12-19");
    for (const f of [1, 6, 7] as const) {
      expect(weekDates(d, f)).toContain(d);
      expect(weekDates(d, f)).toHaveLength(7);
    }
  });
});

describe("fuseaux et changements d'heure", () => {
  it("la date civile suit le fuseau du groupe, pas celui du serveur", () => {
    const instant = new Date("2026-12-20T03:30:00Z");
    expect(civilDateInZone(instant, "Europe/Paris")).toBe("2026-12-20");
    expect(civilDateInZone(instant, "America/Toronto")).toBe("2026-12-19");
  });
  it("Paris et Montréal changent d'heure à des dates différentes : les nuits restent les mêmes", () => {
    // Printemps 2027 : Amérique du Nord le 14 mars, Europe le 28 mars.
    const nights = nightsBetween("2027-03-10", "2027-03-31");
    expect(nights).toHaveLength(22);
    expect(nights).toContain("2027-03-14");
    expect(nights).toContain("2027-03-28");
    // Une nuit affichée à Paris et à Montréal reste la même date.
    for (const n of nights) {
      expect(formatCivil(n, "fr-FR", { dateStyle: "short" })).toBe(
        formatCivil(n, "fr-CA", { dateStyle: "short" }).split("-").reverse().join("/"),
      );
    }
  });
  it("la nuit du changement d'heure existe une seule fois", () => {
    expect(countNights("2027-03-27", "2027-03-29")).toBe(3);
    expect(countNights("2026-10-24", "2026-10-26")).toBe(3);
  });
});
