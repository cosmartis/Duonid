import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

test("inscription, création de la famille, Ma famille", async ({ page }) => {
  await login(page, email("ingrid"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian", "Thiago"], other: "Jordan", country: "FR" });

  // Ce soir
  await expect(page.getByRole("heading", { name: "Julian et Thiago" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu" })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // Ma famille : mon prénom
  await page.getByRole("link", { name: "Ma famille" }).click();
  await expect(page.getByTestId("mon-prenom")).toHaveText("Ingrid");
  await page.locator("summary", { hasText: "Modifier" }).first().click();
  await page.getByLabel("Prénom ou surnom").first().fill("Ingrid B.");
  await page.getByRole("button", { name: "Enregistrer" }).first().click();
  await expect(page.getByTestId("mon-prenom")).toHaveText("Ingrid B.");

  // Ajouter un enfant
  await page.locator("summary", { hasText: "Ajouter un enfant" }).click();
  const addForm = page.locator("details[open] form");
  await addForm.getByLabel("Prénom ou surnom").fill("Lina");
  await addForm.getByRole("button", { name: "Ajouter un enfant" }).click();
  await expect(page.getByText("Lina", { exact: true })).toBeVisible();

  // Inviter puis retirer un proche
  await page.locator("summary", { hasText: "Inviter un proche" }).click();
  const invite = page.locator("details[open] form");
  await invite.getByLabel("Son prénom").fill("Mamie");
  await invite.getByLabel("Son lien avec les enfants").fill("Grand-mère");
  await invite.getByLabel("Son e-mail").fill(email("mamie"));
  await invite.getByRole("button", { name: "Inviter" }).click();
  await expect(page.getByText("Grand-mère, invité par toi")).toBeVisible();
  await page.getByRole("button", { name: "Retirer" }).click();
  await expect(page.getByText("Aucun proche invité.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("pays non ouvert : liste d'attente, rien d'autre", async ({ page }) => {
  await login(page, email("alva"));
  await createFamily(page, { me: "Alva", kids: ["Elsa"], other: "Nils", country: "SE" });
  await expect(page.getByRole("heading", { name: "DuoNid n’est pas encore ouvert dans ce pays." })).toBeVisible();
  await page.getByRole("button", { name: "Me prévenir" }).click();
  await expect(page.getByText("C’est noté", { exact: false })).toBeVisible();
});

test("un visiteur non connecté ne voit rien", async ({ page }) => {
  for (const path of ["/", "/famille", "/reglages", "/aide", "/bienvenue"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/connexion$/);
  }
});

test("Aide : numéros français sourcés, après choix du pays", async ({ page }) => {
  await login(page, email("aide"));
  await createFamily(page, { me: "Sam", kids: ["Lou"], other: "Alex", country: "FR" });
  await page.getByRole("link", { name: "Aide" }).click();
  for (const n of ["17", "112", "3919", "119"]) {
    await expect(page.getByRole("link", { name: `Appeler le ${n}` })).toBeVisible();
  }
});

test("fausses langues : texte allongé et droite à gauche sans débordement", async ({ page }) => {
  await login(page, email("pseudo"));
  await createFamily(page, { me: "Kim", kids: ["Noa", "Eli"], other: "Dany", country: "FR" });
  for (const locale of ["en-XA", "ar-XB"]) {
    await page.goto("/reglages");
    await page.locator("select[name=locale]").selectOption(locale);
    await page.locator("form", { has: page.locator("select[name=locale]") }).getByRole("button").click();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    if (locale === "ar-XB") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    for (const path of ["/", "/planning", "/enfants", "/argent", "/aide", "/famille", "/reglages"]) {
      await page.goto(path);
      await expectNoHorizontalOverflow(page);
    }
  }
});
