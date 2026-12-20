import { describe, expect, it } from "vitest";
import { computeBalance, convert, currencyDigits, formatMoney, splitShare } from "@/lib/money";

describe("devises", () => {
  it("lit les décimales dans la norme ISO 4217", () => {
    expect(currencyDigits("EUR")).toBe(2);
    expect(currencyDigits("ISK")).toBe(0);
    expect(currencyDigits("TND")).toBe(3);
    expect(currencyDigits("SEK")).toBe(2);
  });
  it("refuse un code invalide", () => {
    expect(() => currencyDigits("EURO")).toThrow();
  });
});

describe("partage d'une dépense", () => {
  const cases: Array<[string, number]> = [
    ["EUR", 6241],
    ["ISK", 12_345],
    ["TND", 10_001],
  ];
  for (const [currency, total] of cases) {
    for (const pct of [30, 40, 60, 70]) {
      it(`${pct} % de ${total} ${currency} sans unité perdue`, () => {
        const { other, mine } = splitShare(total, pct * 100);
        expect(other + mine).toBe(total);
        expect(Number.isInteger(other)).toBe(true);
        expect(Math.abs(other - (total * pct) / 100)).toBeLessThanOrEqual(0.5);
      });
    }
  }
  it("refuse une part hors bornes", () => {
    expect(() => splitShare(100, 10_001)).toThrow();
    expect(() => splitShare(10.5, 5000)).toThrow();
  });
});

describe("solde", () => {
  it("cas de référence : Jordan doit 8,70 €", () => {
    const r = computeBalance(
      ["ingrid", "jordan"],
      [
        { paidBy: "ingrid", amount: 6240, otherShareBp: 5000 },
        { paidBy: "jordan", amount: 4500, otherShareBp: 5000 },
      ],
    );
    expect(r).toEqual({ debtor: "jordan", creditor: "ingrid", amount: 870 });
    expect(formatMoney({ amount: r.amount, currency: "EUR" }, "fr-FR")).toBe("8,70\u00a0€");
  });
  it("un remboursement confirmé solde le compte", () => {
    const r = computeBalance(
      ["ingrid", "jordan"],
      [{ paidBy: "ingrid", amount: 6240, otherShareBp: 5000 }],
      [{ paidBy: "jordan", amount: 3120 }],
    );
    expect(r.amount).toBe(0);
  });
});

describe("conversion", () => {
  it("dollars vers euros avec un taux figé", () => {
    expect(convert(10_000, "USD", "EUR", "0.9234")).toBe(9234);
  });
  it("euros vers couronnes islandaises (0 décimale)", () => {
    expect(convert(1050, "EUR", "ISK", "145.5")).toBe(1528);
  });
  it("euros vers dinars tunisiens (3 décimales)", () => {
    expect(convert(199, "EUR", "TND", "3.3812")).toBe(6729);
  });
});
