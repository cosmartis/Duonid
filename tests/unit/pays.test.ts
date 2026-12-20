import { describe, expect, it } from "vitest";
import data from "currency-codes/data";
import { chargerPays, fuseauxDuPays, manquants, premierJour } from "@/lib/pays";
import { currencyDigits } from "@/lib/money";
import { isValidTimeZone } from "@/lib/dates";

// Nom du pays dans la liste ISO 4217, pour contrôler la devise de chaque fichier.
const NOM_ISO: Record<string, string> = {
  FR: "France", SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", IS: "Iceland",
  GB: "United Kingdom of Great Britain and Northern Ireland (The)", US: "United States of America (The)",
  CA: "Canada", AU: "Australia", MA: "Morocco",
};

describe("configuration des pays", () => {
  const pays = chargerPays();

  it("contient chaque pays des vagues 1 à 6", () => {
    expect([...pays.keys()].sort()).toEqual(Object.keys(NOM_ISO).sort());
  });

  for (const [code, p] of pays) {
    it(`${code} : devise conforme à ISO 4217`, () => {
      if (!p.devise) return;
      const entry = data.find((d) => d.code === p.devise);
      expect(entry?.countries).toContain(NOM_ISO[code]);
      expect(currencyDigits(p.devise)).toBe(entry?.digits);
    });
    it(`${code} : fuseaux connus`, () => {
      const zones = fuseauxDuPays(code);
      expect(zones.length).toBeGreaterThan(0);
      for (const z of zones) expect(isValidTimeZone(z)).toBe(true);
    });
    it(`${code} : un pays non complet n'est pas ouvert`, () => {
      if (manquants(p).length > 0) expect(p.etat).not.toBe("ouvert");
    });
    it(`${code} : toutes les fonctions à interrupteur sont fermées par défaut`, () => {
      expect(Object.values(p.fonctions).every((v) => v === false)).toBe(true);
    });
  }

  it("ISK sans décimale, plusieurs fuseaux aux États-Unis, au Canada et en Australie", () => {
    expect(currencyDigits("ISK")).toBe(0);
    expect(fuseauxDuPays("US").length).toBeGreaterThan(3);
    expect(fuseauxDuPays("CA").length).toBeGreaterThan(3);
    expect(fuseauxDuPays("AU").length).toBeGreaterThan(3);
  });

  it("premier jour de la semaine selon la région", () => {
    expect(premierJour("FR")).toBe(1);
    expect(premierJour("US")).toBe(7);
  });

  it("la France a ses numéros d'urgence sourcés", () => {
    const fr = pays.get("FR")!;
    expect(fr.urgences.map((u) => u.numero)).toEqual(expect.arrayContaining(["17", "112", "3919", "119"]));
  });

  it("aucun autre pays n'a de numéro d'urgence non vérifié", () => {
    for (const [code, p] of pays) if (code !== "FR") expect(p.urgences).toEqual([]);
  });
});
