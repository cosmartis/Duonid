import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

test("argent : l'autre parent ajoute une dépense, elle est acceptée, le solde change", async ({ page, browser }) => {
  const jordan = email("jordan");
  await login(page, email("ingrid"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", otherEmail: jordan, country: "FR" });

  // Jordan se connecte avec l'e-mail donné par Ingrid et ajoute une dépense.
  const ctxB = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const pB = await ctxB.newPage();
  await login(pB, jordan);
  await pB.getByRole("link", { name: "Argent" }).click();
  await expect(pB.getByText("Vous êtes quittes")).toBeVisible();
  await pB.waitForLoadState("networkidle");
  await pB.locator("summary", { hasText: "Ajouter une dépense" }).click();
  const f = pB.locator("details[open] form");
  await f.getByLabel("C’est pour quoi ?").fill("Chaussures");
  await f.getByLabel("Combien as-tu payé ?").fill("45,00");
  await f.getByRole("button", { name: "Envoyer à Ingrid" }).click();
  await expect(pB.getByText("1 dépense attend", { exact: false }).or(pB.getByText("Une dépense attend un accord"))).toBeVisible();

  // Ingrid accepte : le solde change chez les deux.
  await page.getByRole("link", { name: "Argent" }).click();
  await expect(page.getByText("Jordan a payé 45,00 € pour « Chaussures ». Ta part : 22,50 €. D’accord ?")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Oui, d’accord" }).click();
  await expect(page.getByText("Tu dois à Jordan")).toBeVisible();
  await expect(page.locator(".bal .big")).toHaveText(/22,50/);
  await expectNoHorizontalOverflow(page);

  await pB.reload();
  await expect(pB.getByText("Ingrid te doit")).toBeVisible();
  await expect(pB.locator(".bal .big")).toHaveText(/22,50/);

  // Relevé PDF téléchargé.
  await page.locator("summary", { hasText: "Relevé en PDF" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Télécharger le PDF" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^releve-depenses-.*\.pdf$/);
  await ctxB.close();
});
