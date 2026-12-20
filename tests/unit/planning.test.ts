import { describe, expect, it } from "vitest";
import { addDays, countNights, isoDayOfWeek, nightsBetween } from "@/lib/dates";
import { coteSelonRythme, cycleDuRythme, joursDeRelais, rupturesDeParite, TYPES_RYTHME, type Rythme } from "@/lib/planning/rythmes";
import { relaisMilieu, resoudreNuit, resoudrePlage, type RythmeAccepte } from "@/lib/planning/resolution";

const DEBUT = "2026-01-05"; // un lundi
const ANNEE = nightsBetween("2026-01-05", "2027-01-04"); // 12 mois, changements d'heure compris

function rythme(type: Rythme["type"], extra: Partial<Rythme> = {}): Rythme {
  return { type, debut: DEBUT, ...extra };
}

describe("rythmes sur 12 mois", () => {
  for (const type of TYPES_RYTHME) {
    it(`${type} : chaque nuit a exactement un parent, sur toute l'année`, () => {
      const r = rythme(type, type === "personnalise" ? { jours: ["A", "A", "B", "B", "A", "B", "B"] } : {});
      for (const n of ANNEE) expect(["A", "B"]).toContain(coteSelonRythme(r, n));
      expect(coteSelonRythme(r, addDays(DEBUT, -1))).toBeNull();
    });
  }

  it("une semaine chacun : alternance continue, relais le jour du départ", () => {
    const r = rythme("semaine");
    const relais = joursDeRelais((n) => coteSelonRythme(r, n), "2026-01-05", "2026-12-31");
    expect(relais.every((d) => isoDayOfWeek(d) === 1)).toBe(true);
    expect(relais).toHaveLength(51);
    // Changements d'heure (29 mars, 25 octobre 2026) sans effet sur les nuits.
    expect(coteSelonRythme(r, "2026-03-29")).toBe(coteSelonRythme(r, "2026-03-30") === "A" ? "B" : "A");
  });

  it("les cycles ont la bonne longueur et la bonne répartition", () => {
    const count = (c: string[]) => c.filter((x) => x === "A").length;
    expect(cycleDuRythme(rythme("2-2-5-5"))).toHaveLength(14);
    expect(count(cycleDuRythme(rythme("2-2-5-5")))).toBe(7);
    expect(cycleDuRythme(rythme("2-2-3"))).toHaveLength(14);
    expect(count(cycleDuRythme(rythme("2-2-3")))).toBe(7);
    expect(count(cycleDuRythme(rythme("3-4-4-3")))).toBe(7);
    expect(count(cycleDuRythme(rythme("weekend_sur_deux")))).toBe(2);
    expect(cycleDuRythme(rythme("deux_semaines"))).toHaveLength(28);
  });

  it("année bissextile : le cycle continue sans saut au 29 février 2028", () => {
    const r: Rythme = { type: "semaine", debut: "2028-02-21" };
    expect(coteSelonRythme(r, "2028-02-28")).toBe("B");
    expect(coteSelonRythme(r, "2028-02-29")).toBe("B");
    expect(coteSelonRythme(r, "2028-03-06")).toBe("A");
  });

  it("refuse un rythme personnalisé de mauvaise longueur", () => {
    expect(() => cycleDuRythme(rythme("personnalise", { jours: ["A", "B"] }))).toThrow();
  });
});

describe("semaines paires et impaires", () => {
  const r = rythme("semaine_parite", { debut: "2026-11-02", impairesPourA: true });
  it("suit la parité ISO", () => {
    expect(coteSelonRythme(r, "2026-11-02")).toBe("A"); // semaine 45, impaire
    expect(coteSelonRythme(r, "2026-11-09")).toBe("B"); // semaine 46, paire
    expect(coteSelonRythme(r, "2026-11-15")).toBe("B"); // dimanche, toujours semaine 46
  });
  it("2026 → 2027 : deux semaines impaires se suivent, la rupture est signalée", () => {
    expect(coteSelonRythme(r, "2026-12-28")).toBe("A"); // semaine 53
    expect(coteSelonRythme(r, "2027-01-04")).toBe("A"); // semaine 1
    expect(rupturesDeParite(r, "2026-11-01", "2027-02-01")).toEqual(["2027-01-04"]);
  });
});

describe("premier jour de la semaine", () => {
  it("le planning ne dépend pas de l'affichage", () => {
    const r = rythme("2-2-3");
    const a = resoudrePlage("2026-12-19", "2026-12-26", { rythmes: [{ ...r, id: "r", parentA: "ingrid", parentB: "jordan" }], periodes: [], echanges: [] });
    const b = resoudrePlage("2026-12-20", "2026-12-26", { rythmes: [{ ...r, id: "r", parentA: "ingrid", parentB: "jordan" }], periodes: [], echanges: [] });
    expect(a.slice(1)).toEqual(b);
  });
});

describe("priorité : échange, puis période, puis rythme", () => {
  const base: RythmeAccepte = { id: "r1", type: "semaine", debut: "2026-12-07", parentA: "ingrid", parentB: "jordan" };

  it("vacances de Noël 2026 : 16 nuits, relais le 27, reprise le 4 janvier", () => {
    const premiere = "2026-12-19";
    const derniere = "2027-01-03";
    expect(countNights(premiere, derniere)).toBe(16);
    expect(relaisMilieu(premiere, derniere)).toBe("2026-12-27");
    const data = {
      rythmes: [base],
      periodes: [{ id: "p", premiereNuit: premiere, derniereNuit: derniere, mode: "moitie" as const, parent: "jordan", autre: "ingrid" }],
      echanges: [],
    };
    const nuits = resoudrePlage(premiere, derniere, data);
    expect(nuits.filter((n) => n.parent === "jordan")).toHaveLength(8);
    expect(nuits.filter((n) => n.parent === "ingrid")).toHaveLength(8);
    expect(resoudreNuit("2026-12-27", data).parent).toBe("ingrid");
    expect(resoudreNuit("2027-01-04", data).source).toBe("rythme");
  });

  it("un échange accepté pendant les vacances l'emporte sur la période", () => {
    const data = {
      rythmes: [base],
      periodes: [{ id: "p", premiereNuit: "2026-12-19", derniereNuit: "2027-01-03", mode: "entiere" as const, parent: "jordan", autre: "ingrid" }],
      echanges: [{ id: "e", nuit: "2026-12-24", parent: "ingrid" }],
    };
    expect(resoudreNuit("2026-12-24", data)).toEqual({ nuit: "2026-12-24", parent: "ingrid", source: "echange" });
    expect(resoudreNuit("2026-12-25", data).parent).toBe("jordan");
  });

  it("un nouveau rythme ne modifie pas le passé", () => {
    const nouveau: RythmeAccepte = { id: "r2", type: "2-2-3", debut: "2027-02-01", parentA: "jordan", parentB: "ingrid" };
    const avant = resoudrePlage("2026-12-07", "2027-01-31", { rythmes: [base], periodes: [], echanges: [] });
    const apres = resoudrePlage("2026-12-07", "2027-01-31", { rythmes: [base, nouveau], periodes: [], echanges: [] });
    expect(apres).toEqual(avant);
    expect(resoudreNuit("2027-02-01", { rythmes: [base, nouveau], periodes: [], echanges: [] }).parent).toBe("jordan");
  });
});
