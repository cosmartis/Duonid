import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

test("enfants : activité, devoir coché, infos, carnet de relais", async ({ page }) => {
  await login(page, email("ingrid"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian", "Thiago"], other: "Jordan", country: "FR" });
  await page.getByRole("link", { name: "Enfants" }).click();
  await expect(page.getByRole("heading", { name: "Le programme" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  await page.locator("summary", { hasText: "Ajouter une activité ou une sortie" }).click();
  const a = page.locator("details[open] form");
  await a.getByLabel("Type").selectOption("1");
  await a.getByLabel("Quoi ?").fill("Piscine");
  await a.getByLabel("Lieu").fill("Centre aquatique");
  await a.getByLabel("À mettre dans le sac").fill("Maillot");
  await a.getByRole("button", { name: "Enregistrer et prévenir Jordan" }).click();
  await expect(page.getByText("Piscine, Tous").first()).toBeVisible();
  await expect(page.getByText("Sac : Maillot").first()).toBeVisible();

  await page.locator("summary", { hasText: "Ajouter un devoir" }).click();
  const d = page.locator("details[open] form");
  await d.getByLabel("Quoi ?").fill("Réviser les tables");
  await d.getByRole("button", { name: "Noter et prévenir Jordan" }).click();
  const caseDevoir = page.getByRole("checkbox", { name: "Réviser les tables" });
  await expect(caseDevoir).toHaveAttribute("aria-checked", "false");
  await caseDevoir.click();
  await expect(page.getByRole("checkbox", { name: "Réviser les tables" })).toHaveAttribute("aria-checked", "true");

  const infos = page.locator("form", { has: page.getByRole("heading", { name: "Pour Julian" }) });
  await infos.getByLabel("Allergies").fill("Arachides");
  await infos.getByRole("button", { name: "Enregistrer" }).click();
  await expect(infos.getByText("Enregistré.")).toBeVisible();

  // Le sac est prérempli avec les affaires des activités à venir.
  await expect(page.getByLabel("Sac à préparer (une affaire par ligne)")).toHaveValue(/Maillot/);
  await page.getByLabel("Nouvelles", { exact: true }).fill("Bonne semaine !");
  await page.getByRole("button", { name: "Envoyer le carnet à Jordan" }).click();
  await expect(page.getByText("Carnet de relais envoyé par Ingrid.", { exact: false }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
