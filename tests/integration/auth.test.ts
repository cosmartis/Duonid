import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import {
  getSessionUser,
  listSessions,
  requestLoginCode,
  revokeOtherSessions,
  revokeSession,
  verifyLoginCode,
} from "@/server/auth";
import { lastCodeFor, outbox, signIn, uniqueEmail } from "../support/helpers";

describe("connexion par code", () => {
  it("envoie un code dans la langue choisie et ne stocke que son empreinte", async () => {
    const email = uniqueEmail("code");
    await requestLoginCode({ email, ip: "1.2.3.4", locale: "en" });
    const mail = outbox.at(-1)!;
    expect(mail.to).toBe(email);
    expect(mail.subject).toMatch(/^Your DuoNid code: \d{6}$/);
    const row = await db.loginCode.findFirstOrThrow({ where: { email } });
    expect(row.codeHash).not.toContain(lastCodeFor(email));
  });

  it("refuse un mauvais code puis bloque après 5 essais", async () => {
    const email = uniqueEmail("essais");
    await requestLoginCode({ email, ip: null, locale: "fr" });
    const good = lastCodeFor(email);
    const bad = good === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      await expect(verifyLoginCode({ email, code: bad, device: null, locale: "fr" })).rejects.toMatchObject({
        key: "erreurs.codeInvalide",
      });
    }
    await expect(verifyLoginCode({ email, code: good, device: null, locale: "fr" })).rejects.toMatchObject({
      key: "erreurs.tropDeTentatives",
    });
  });

  it("un code ne sert qu'une fois, même envoyé deux fois en même temps", async () => {
    const email = uniqueEmail("double");
    await requestLoginCode({ email, ip: null, locale: "fr" });
    const code = lastCodeFor(email);
    const results = await Promise.allSettled([
      verifyLoginCode({ email, code, device: null, locale: "fr" }),
      verifyLoginCode({ email, code, device: null, locale: "fr" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("limite les envois de codes par adresse", async () => {
    const email = uniqueEmail("limite");
    for (let i = 0; i < 5; i++) await requestLoginCode({ email, ip: null, locale: "fr" });
    await expect(requestLoginCode({ email, ip: null, locale: "fr" })).rejects.toMatchObject({
      key: "erreurs.tropDeTentatives",
    });
  });

  it("refuse un e-mail invalide", async () => {
    await expect(requestLoginCode({ email: "pas-un-email", ip: null, locale: "fr" })).rejects.toMatchObject({
      key: "erreurs.emailInvalide",
    });
  });
});

describe("sessions", () => {
  it("liste les sessions et en ferme une", async () => {
    const email = uniqueEmail("sessions");
    const a = await signIn(email);
    const b = await signIn(email);
    expect(await listSessions(a)).toHaveLength(2);
    await revokeSession(a, b.sessionId);
    expect(await getSessionUser(b.token)).toBeNull();
    expect(await getSessionUser(a.token)).not.toBeNull();
  });

  it("ferme toutes les autres sessions", async () => {
    const email = uniqueEmail("autres");
    const a = await signIn(email);
    const b = await signIn(email);
    await signIn(email);
    expect(await revokeOtherSessions(a)).toBe(2);
    expect(await getSessionUser(b.token)).toBeNull();
  });

  it("accès interdit : on ne peut pas fermer la session de quelqu'un d'autre", async () => {
    const a = await signIn(uniqueEmail("a"));
    const b = await signIn(uniqueEmail("b"));
    await expect(revokeSession(a, b.sessionId)).rejects.toMatchObject({ status: 404 });
    await expect(revokeSession(null, b.sessionId)).rejects.toMatchObject({ status: 401 });
    expect(await getSessionUser(b.token)).not.toBeNull();
  });

  it("un jeton inconnu ne donne aucune session", async () => {
    expect(await getSessionUser("faux-jeton")).toBeNull();
    expect(await getSessionUser(undefined)).toBeNull();
  });
});
