import { describe, expect, it } from "vitest";
import { etatAcces, prixComparaison } from "@/lib/abonnement";
import { ajouterPeriode } from "@/lib/paiement";

const now = new Date("2027-03-10T12:00:00Z");
const fut = new Date("2027-04-10T12:00:00Z");
const passe = new Date("2027-03-01T12:00:00Z");

describe("accès selon l'abonnement", () => {
  it("formule famille, essai, lecture seule", () => {
    expect(etatAcces([{ memberId: "a", formule: "FAMILLE_MENSUEL", statut: "ACTIF", finPeriode: fut }], null, now)).toBe("abonne");
    expect(etatAcces([{ memberId: "a", formule: "FAMILLE_MENSUEL", statut: "ACTIF", finPeriode: passe }], null, now)).toBe("lecture");
    expect(etatAcces([], fut, now)).toBe("essai");
    expect(etatAcces([], passe, now)).toBe("lecture");
  });
  it("partage : il faut les deux moitiés, ou l'accord de reprendre la formule famille", () => {
    const moitie = (m: string) => ({ memberId: m, formule: "PARENT_MENSUEL" as const, statut: "ACTIF", finPeriode: fut });
    expect(etatAcces([moitie("a"), moitie("b")], null, now)).toBe("abonne");
    expect(etatAcces([moitie("a")], null, now)).toBe("lecture");
    expect(etatAcces([moitie("a"), moitie("a")], null, now)).toBe("lecture");
    expect(etatAcces([moitie("a"), { memberId: "a", formule: "FAMILLE_MENSUEL", statut: "PROGRAMME", finPeriode: null }], null, now)).toBe("abonne");
  });
});

describe("périodes et prix", () => {
  it("fin de mois et année bissextile", () => {
    expect(ajouterPeriode(new Date("2027-01-31T10:00:00Z"), "month").toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(ajouterPeriode(new Date("2028-01-31T10:00:00Z"), "month").toISOString()).toBe("2028-02-29T10:00:00.000Z");
    expect(ajouterPeriode(new Date("2028-02-29T10:00:00Z"), "year").toISOString()).toBe("2029-02-28T10:00:00.000Z");
    expect(ajouterPeriode(new Date("2026-12-20T10:00:00Z"), "month").toISOString()).toBe("2027-01-20T10:00:00.000Z");
  });
  it("65 € au lieu de 84 €", () => {
    expect(prixComparaison(700, 6500)).toEqual({ annuel: 6500, douzeMois: 8400, economie: 1900 });
  });
});
