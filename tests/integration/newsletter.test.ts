import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { getMaNewsletter, setMaNewsletter, setNewsletter } from "@/server/newsletter";
import { NewsletterFactice, type Newsletter } from "@/lib/newsletter";
import { signIn, uniqueEmail } from "../support/helpers";

const factice = new NewsletterFactice();
beforeAll(() => setNewsletter(factice));
afterAll(() => setNewsletter(null));

describe("newsletter", () => {
  it("refuse un visiteur non connecté", async () => {
    await expect(getMaNewsletter(null)).rejects.toMatchObject({ status: 401 });
    await expect(setMaNewsletter(null, true)).rejects.toMatchObject({ status: 401 });
  });

  it("n'inscrit personne par défaut, puis garde la date du consentement et désinscrit", async () => {
    const user = await signIn(uniqueEmail("nl"));
    expect(await getMaNewsletter(user)).toBeNull();
    expect(factice.inscrits.has(user.email)).toBe(false);

    await setMaNewsletter(user, true);
    expect(await getMaNewsletter(user)).toBeInstanceOf(Date);
    expect(factice.inscrits.get(user.email)?.email).toBe(user.email);

    await setMaNewsletter(user, false);
    expect(await getMaNewsletter(user)).toBeNull();
    expect(factice.inscrits.has(user.email)).toBe(false);
  });

  it("ne note pas de consentement si le prestataire refuse", async () => {
    const user = await signIn(uniqueEmail("nl-panne"));
    const enPanne: Newsletter = {
      inscrire: async () => {
        throw new Error("brevo_newsletter_500");
      },
      desinscrire: async () => {},
    };
    setNewsletter(enPanne);
    try {
      await expect(setMaNewsletter(user, true)).rejects.toMatchObject({ key: "erreurs.newsletterIndisponible" });
    } finally {
      setNewsletter(factice);
    }
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.newsletterLe).toBeNull();
  });
});
