import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

test("appli installable : manifeste, service worker, page hors connexion", async ({ page }) => {
  const m = await page.request.get("/manifest.webmanifest");
  expect(m.status()).toBe(200);
  expect((await m.json()).display).toBe("standalone");
  const sw = await page.request.get("/sw.js");
  expect(sw.status()).toBe(200);
  const hl = await page.request.get("/hors-ligne");
  expect(hl.status()).toBe(200);
});

test("lecture hors connexion du planning, puis bandeau", async ({ page, context }) => {
  await login(page, email("hors"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Le service worker contrôle la page après un rechargement ; la page est alors enregistrée.
  await page.reload();
  await page.goto("/planning");
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Hors connexion : tu vois la dernière version enregistrée.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  // Une page jamais ouverte : page « pas de connexion ».
  await page.goto("/enfants/papiers").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "Pas de connexion" })).toBeVisible();
  await context.setOffline(false);
});

test("agenda : lien privé, fichier d'agenda, coupure", async ({ page }) => {
  await login(page, email("agenda"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.goto("/planning");
  await page.getByRole("button", { name: "Créer mon lien d’agenda" }).click();
  await expect(page.getByRole("link", { name: "Ajouter à Google Agenda" })).toBeVisible();
  const url = await page.getByLabel("Lien à copier dans un autre agenda").inputValue();
  const chemin = new URL(url).pathname;
  const r = await page.request.get(chemin);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("text/calendar");
  expect(await r.text()).toContain("BEGIN:VCALENDAR");
  await expectNoHorizontalOverflow(page);
  await page.reload();
  await page.getByRole("button", { name: "Couper le lien" }).click();
  await expect(page.getByText("Lien coupé.", { exact: false })).toBeVisible();
  expect((await page.request.get(chemin)).status()).toBe(404);
});

test("réglages : installation et notifications expliquées", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await login(page, email("notifs"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.goto("/reglages");
  await expect(page.getByRole("heading", { name: "L’appli sur ton téléphone" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  // Chromium sans écran refuse toujours les notifications : on vérifie que l'état est expliqué.
  await expect(
    page.getByRole("button", { name: "Activer les notifications" }).or(page.getByText("Les notifications sont bloquées", { exact: false })),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("newsletter : case décochée par défaut, inscription puis désinscription depuis les réglages", async ({ page }) => {
  await login(page, email("newsletter"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.goto("/reglages");
  await expect(page.getByRole("heading", { name: "Newsletter" })).toBeVisible();
  const caseNl = page.getByRole("checkbox", { name: /Je veux recevoir la newsletter/ });
  await expect(caseNl).not.toBeChecked();
  const form = page.locator("form", { has: caseNl });
  await caseNl.check();
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form.getByRole("status")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /Je veux recevoir la newsletter/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /Je veux recevoir la newsletter/ }).uncheck();
  await page.locator("form", { has: page.getByRole("checkbox", { name: /Je veux recevoir la newsletter/ }) }).getByRole("button", { name: "Enregistrer" }).click();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /Je veux recevoir la newsletter/ })).not.toBeChecked();
  await expectNoHorizontalOverflow(page);
});
