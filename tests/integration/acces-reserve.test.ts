/** Mise en ligne privée : seules les adresses invitées reçoivent un code. */
import { afterEach, describe, expect, it } from "vitest";
import { requestLoginCode, verifyLoginCode } from "@/server/auth";
import { uniqueEmail } from "../support/helpers";
import { GET as sante } from "@/app/api/sante/route";

afterEach(() => {
  delete process.env.ACCES_RESERVE_EMAILS;
  delete process.env.SANTE_SANS_SAUVEGARDE;
});

describe("accès réservé", () => {
  it("une adresse non invitée ne reçoit pas de code et ne peut pas se connecter", async () => {
    const invite = uniqueEmail("hamid");
    process.env.ACCES_RESERVE_EMAILS = invite;
    await expect(requestLoginCode({ email: uniqueEmail("x"), ip: null, locale: "fr" })).rejects.toMatchObject({ key: "erreurs.accesReserve" });
    await expect(verifyLoginCode({ email: uniqueEmail("x"), code: "123456", device: null, locale: "fr" })).rejects.toMatchObject({ key: "erreurs.accesReserve" });
    await expect(requestLoginCode({ email: invite, ip: null, locale: "fr" })).resolves.toBeUndefined();
  });
});

describe("contrôle de santé", () => {
  it("donne seulement des états, et 503 sans sauvegarde récente", async () => {
    const r = await sante();
    const j = await r.json();
    expect(Object.keys(j).sort()).toEqual(["base", "ok", "sauvegarde"]);
    expect(j.base).toBe(true);
    if (j.sauvegarde !== "ok") expect(r.status).toBe(503);
  });
});
