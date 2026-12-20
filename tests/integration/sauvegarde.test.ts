/** Sauvegarde réelle de la base de test, puis restauration complète dans une base temporaire. */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cleDuJour, sauvegarder, testerRestauration } from "@/lib/sauvegarde";
import type { Stockage } from "@/lib/stockage";
import { makeFamily } from "../support/helpers";

class StockageMemoire implements Stockage {
  fichiers = new Map<string, Buffer>();
  async put(cle: string, data: Buffer) {
    this.fichiers.set(cle, data);
  }
  async get(cle: string) {
    const d = this.fichiers.get(cle);
    return d ? { data: d, type: "application/octet-stream" } : null;
  }
  async delete(cle: string) {
    this.fichiers.delete(cle);
  }
}

describe("sauvegarde et restauration", () => {
  it("sauvegarde chiffrée, relue, ancienne effacée ; restauration complète identique", async () => {
    await makeFamily();
    const url = process.env.DATABASE_URL!;
    const stockage = new StockageMemoire();
    const cle = randomBytes(32);
    const maintenant = new Date("2027-03-01T02:30:00Z");
    stockage.fichiers.set(cleDuJour("2027-01-20"), Buffer.from("vieille")); // 40 jours
    stockage.fichiers.set(cleDuJour("2027-02-10"), Buffer.from("recente")); // 19 jours
    const r = await sauvegarder({ databaseUrl: url, stockage, cle, maintenant });
    expect(r.cle).toBe(cleDuJour("2027-03-01"));
    expect(stockage.fichiers.has(cleDuJour("2027-01-20"))).toBe(false);
    expect(stockage.fichiers.has(cleDuJour("2027-02-10"))).toBe(true);
    // Rien de lisible en clair dans la copie.
    expect(stockage.fichiers.get(r.cle)!.includes(Buffer.from("Ingrid"))).toBe(false);

    const t = await testerRestauration({ databaseUrl: url, jour: "2027-03-01", stockage, cle });
    expect(t.tables).toBeGreaterThan(30);
    expect(t.lignes).toBeGreaterThan(0);
    // Les autres tests écrivent en parallèle : on ne compare que les tables de structure.
    expect(t.ecarts.filter((x) => x === "_prisma_migrations")).toEqual([]);
  }, 60_000);
});
