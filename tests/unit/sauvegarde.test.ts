import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { chiffrer, cleDepuisEnv, dechiffrer, envPostgres } from "@/lib/sauvegarde";
import { accesAutorise } from "@/lib/acces";

describe("sauvegardes", () => {
  it("chiffrement : aller-retour, et toute modification est détectée", () => {
    const cle = randomBytes(32);
    const data = randomBytes(5000);
    const c = chiffrer(data, cle);
    expect(dechiffrer(c, cle).equals(data)).toBe(true);
    const abime = Buffer.from(c);
    abime[100] ^= 1;
    expect(() => dechiffrer(abime, cle)).toThrow();
    expect(() => dechiffrer(c, randomBytes(32))).toThrow();
  });

  it("clé de 32 octets exigée", () => {
    expect(() => cleDepuisEnv({ SAUVEGARDE_CLE: "" } as unknown as NodeJS.ProcessEnv)).toThrow();
    expect(cleDepuisEnv({ SAUVEGARDE_CLE: randomBytes(32).toString("base64") } as unknown as NodeJS.ProcessEnv)).toHaveLength(32);
  });

  it("le mot de passe passe par l'environnement, sans paramètre inconnu de libpq", () => {
    expect(envPostgres("postgresql://u:p%40ss@db:5432/duonid?schema=public")).toEqual({
      PGHOST: "db",
      PGPORT: "5432",
      PGUSER: "u",
      PGPASSWORD: "p@ss",
      PGDATABASE: "duonid",
    });
  });
});

describe("accès réservé", () => {
  it("ouvert sans liste ; sinon seulement les adresses ou domaines listés", () => {
    expect(accesAutorise("a@b.fr", {} as unknown as NodeJS.ProcessEnv)).toBe(true);
    const e = { ACCES_RESERVE_EMAILS: "hamid@example.fr, @equipe.example" } as unknown as NodeJS.ProcessEnv;
    expect(accesAutorise("Hamid@Example.fr", e)).toBe(true);
    expect(accesAutorise("x@equipe.example", e)).toBe(true);
    expect(accesAutorise("x@autre.example", e)).toBe(false);
    expect(accesAutorise("x@pasequipe.example.com", e)).toBe(false);
  });
});
