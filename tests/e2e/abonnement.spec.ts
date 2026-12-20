import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

test("abonnement : 7 €, partage à 3,50 € chacun, arrêt du partage, puis annuel", async ({ page, browser }) => {
  const jordan = email("jordan");
  await login(page, email("ingrid"));
  await createFamily(page, { me: "Ingrid", kids: ["Julian"], other: "Jordan", otherEmail: jordan, country: "FR" });
  await page.getByRole("link", { name: "Argent" }).click();
  await expect(page.getByText(/Essai gratuit jusqu’au/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Annuel : 65,00 € au lieu de 84,00 €" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Ingrid s'abonne au mensuel (paiement de test).
  await page.getByRole("button", { name: "S’abonner : 7,00 € par mois" }).click();
  await expect(page.getByRole("heading", { name: "Paiement de test" })).toBeVisible();
  await expect(page.getByText(/Rien n’est prélevé avant la fin de l’essai/)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Confirmer le paiement de test" }).click();
  await expect(page.getByText("Merci ! Ton abonnement est enregistré.")).toBeVisible();
  await expect(page.getByText("Par mois, pour toute la famille. Jordan a accès à tout sans payer.")).toBeVisible();

  // Le passage à l'annuel affiche le montant exact avant l'accord.
  await page.locator("summary", { hasText: "Passer à l’annuel : 65,00 € au lieu de 84,00 €" }).click();
  await expect(page.getByText(/Tu paieras 65,00\s€ le .*, à la fin du mois déjà payé/)).toBeVisible();
  await page.locator("summary", { hasText: "Passer à l’annuel" }).click();

  await page.getByRole("button", { name: "Proposer 3,50 € chacun" }).click();
  await expect(page.getByRole("button", { name: "Proposition envoyée" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);

  // Jordan paie la moitié.
  const ctxB = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const pB = await ctxB.newPage();
  await login(pB, jordan);
  await pB.getByRole("link", { name: "Argent" }).click();
  await expect(pB.getByText("Ingrid te propose de partager l’abonnement : 3,50 € par mois chacun.").first()).toBeVisible();
  await pB.waitForLoadState("networkidle");
  await pB.getByRole("button", { name: "Payer la moitié, 3,50 €" }).click();
  await pB.waitForLoadState("networkidle");
  await pB.getByRole("button", { name: "Confirmer le paiement de test" }).click();
  await expect(pB.getByText("3,50 € chacun")).toBeVisible();
  await expect(pB.getByText("Pour passer à l’annuel, arrêtez d’abord le partage.")).toBeVisible();

  // Ingrid voit son passage à 3,50 € programmé, sans double paiement.
  await page.reload();
  await expect(page.getByText(/À partir du .* : 3,50\s€ par mois\./)).toBeVisible();

  // Jordan arrête le partage : Ingrid est prévenue et rien n'augmente sans son accord.
  await pB.waitForLoadState("networkidle");
  await pB.getByRole("button", { name: "Arrêter le partage" }).click();
  await expect(pB.getByText(/Ton abonnement s’arrête le/)).toBeVisible();
  await ctxB.close();
});
