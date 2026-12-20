import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { createFamily, email, expectNoHorizontalOverflow, login, readCode } from "./helpers";

test("assistant : consentement, question, réponse privée", async ({ page }) => {
  await login(page, email("ingrid"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.getByRole("link", { name: "Aide" }).click();
  await expect(page.getByText("Jordan ne voit pas cette conversation.")).toBeVisible();
  await page.getByRole("button", { name: "J’accepte" }).click();
  await page.getByRole("button", { name: "Combien on se doit, et pourquoi ?" }).click();
  await expect(page.getByText("[test] Combien on se doit, et pourquoi ?")).toBeVisible();
  await page.getByLabel("Ta question").fill("Et le relais ?");
  await page.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByText("[test] Et le relais ?")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("papiers : vérification par code, ajout d'une photo, ouverture du PDF", async ({ page }) => {
  const moi = email("ingrid");
  await login(page, moi);
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });
  await page.getByRole("link", { name: "Enfants" }).click();
  await page.getByRole("link", { name: "Papiers" }).click();
  await expect(page.getByRole("heading", { name: "Confirme que c’est toi" })).toBeVisible();
  await page.getByRole("button", { name: "Recevoir un code" }).click();
  await expect(page.getByText("Code envoyé. Il est valable 10 minutes.")).toBeVisible();
  await page.waitForTimeout(300);
  await page.getByLabel("Code à 6 chiffres").fill(await readCode(moi));
  await page.getByRole("button", { name: "Ouvrir les papiers" }).click();
  await expect(page.getByText("Aucun document.")).toBeVisible();

  const photo = await sharp({ create: { width: 200, height: 120, channels: 3, background: "#f3ddb8" } }).jpeg().toBuffer();
  await page.locator("summary", { hasText: "Ajouter un document" }).click();
  const f = page.locator("details[open] form");
  await f.getByLabel("Photo ou fichier PDF").setInputFiles({ name: "passeport.jpg", mimeType: "image/jpeg", buffer: photo });
  await f.getByLabel("Quel document ?").selectOption("passeport");
  await f.getByLabel("Nom du document").fill("Passeport de Julian");
  await f.getByLabel("Qui peut le voir ?").selectOption("PRIVE");
  await f.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText("Passeport de Julian")).toBeVisible();
  await expect(page.getByText("Ajouté par toi, toi seul")).toBeVisible();

  const href = await page.getByRole("link", { name: "Ouvrir" }).first().getAttribute("href");
  const r = await page.request.get(href!);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("application/pdf");
  // Le même lien, sans la session : refusé.
  const anonyme = await page.context().browser()!.newContext();
  expect((await anonyme.request.get(new URL(href!, page.url()).toString())).status()).toBe(401);
  await anonyme.close();
  await expectNoHorizontalOverflow(page);
});
