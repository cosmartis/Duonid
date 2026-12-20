import { describe, expect, it } from "vitest";
import { computeBalance, parseMontant, parseTaux } from "@/lib/money";

describe("saisie des montants", () => {
  it("lit les montants selon les décimales de la devise", () => {
    expect(parseMontant("62,40", "EUR")).toBe(6240);
    expect(parseMontant("62.4", "EUR")).toBe(6240);
    expect(parseMontant("1 250", "EUR")).toBe(125000);
    expect(parseMontant("1500", "ISK")).toBe(1500);
    expect(parseMontant("15,5", "ISK")).toBeNull();
    expect(parseMontant("12,345", "TND")).toBe(12345);
    expect(parseMontant("12,3456", "TND")).toBeNull();
    expect(parseMontant("-3", "EUR")).toBeNull();
    expect(parseMontant("abc", "EUR")).toBeNull();
  });
  it("lit les taux", () => {
    expect(parseTaux("0,92")).toBe("0.92");
    expect(parseTaux("0")).toBeNull();
    expect(parseTaux("1e3")).toBeNull();
  });
  it("solde de référence : Ingrid 62,40 €, Jordan 45,00 €, moitié-moitié, Jordan doit 8,70 €", () => {
    const r = computeBalance(
      ["ingrid", "jordan"],
      [
        { paidBy: "ingrid", amount: 6240, otherShareBp: 5000 },
        { paidBy: "jordan", amount: 4500, otherShareBp: 5000 },
      ],
    );
    expect(r).toEqual({ debtor: "jordan", creditor: "ingrid", amount: 870 });
  });
});
