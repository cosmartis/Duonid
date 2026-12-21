import { describe, expect, it } from "vitest";
import { BrevoNewsletter, newsletterDepuisEnv, NewsletterFactice } from "@/lib/newsletter";

function fauxFetch(status: number) {
  const appels: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { f, appels };
}

describe("newsletter Brevo", () => {
  it("ajoute le contact à la liste, sans refuser un contact déjà connu", async () => {
    const { f, appels } = fauxFetch(201);
    await new BrevoNewsletter("cle", 3, f).inscrire({ email: "A@Exemple.test", prenom: "Ingrid" });
    expect(appels[0].url).toBe("https://api.brevo.com/v3/contacts");
    expect(JSON.parse(String(appels[0].init.body))).toEqual({
      email: "a@exemple.test",
      attributes: { PRENOM: "Ingrid" },
      listIds: [3],
      updateEnabled: true,
    });
    expect((appels[0].init.headers as Record<string, string>)["api-key"]).toBe("cle");
  });

  it("accepte 204 (contact mis à jour) et refuse une autre réponse sans afficher l'adresse", async () => {
    await expect(new BrevoNewsletter("cle", 3, fauxFetch(204).f).inscrire({ email: "a@exemple.test" })).resolves.toBeUndefined();
    const err = await new BrevoNewsletter("cle", 3, fauxFetch(401).f).inscrire({ email: "a@exemple.test" }).catch((e) => e);
    expect(err.message).toBe("brevo_newsletter_401");
  });

  it("retire le contact de la liste ; absent de la liste n'est pas une erreur", async () => {
    const { f, appels } = fauxFetch(201);
    await new BrevoNewsletter("cle", 3, f).desinscrire("a@exemple.test");
    expect(appels[0].url).toBe("https://api.brevo.com/v3/contacts/lists/3/contacts/remove");
    await expect(new BrevoNewsletter("cle", 3, fauxFetch(400).f).desinscrire("a@exemple.test")).resolves.toBeUndefined();
    await expect(new BrevoNewsletter("cle", 3, fauxFetch(500).f).desinscrire("a@exemple.test")).rejects.toThrow("brevo_newsletter_500");
  });

  it("choisit le fournisseur depuis la configuration", () => {
    expect(newsletterDepuisEnv({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBeInstanceOf(NewsletterFactice);
    expect(() => newsletterDepuisEnv({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toThrow();
    expect(() => newsletterDepuisEnv({ NODE_ENV: "production", NEWSLETTER_PROVIDER: "brevo", BREVO_API_KEY: "k" } as NodeJS.ProcessEnv)).toThrow(/BREVO_NEWSLETTER_LIST_ID/);
    expect(newsletterDepuisEnv({ NODE_ENV: "production", NEWSLETTER_PROVIDER: "brevo", BREVO_API_KEY: "k", BREVO_NEWSLETTER_LIST_ID: "3" } as NodeJS.ProcessEnv)).toBeInstanceOf(BrevoNewsletter);
  });
});
