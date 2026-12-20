import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login, readCode } from "./helpers";

function dansJours(n: number): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test("réponse sans compte : le demandeur ne peut pas répondre, l'autre parent confirme son e-mail puis répond", async ({ browser }) => {
  const ingrid = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const a = await ingrid.newPage();
  await login(a, email("ingrid"));
  await createFamily(a, { me: "Ingrid", kids: ["Julian"], other: "Jordan", country: "FR" });

  await a.goto("/planning");
  await a.waitForLoadState("networkidle");
  await a.locator("summary", { hasText: "Régler les dates de garde" }).click();
  const f = a.locator("details[open] form");
  await f.getByLabel("À partir du").fill(dansJours(9));
  await f.getByRole("button", { name: "Proposer à Jordan" }).click();
  await expect(a.getByText("pas de rappel automatique", { exact: false })).toBeVisible();

  // Partage depuis le téléphone (ici : message copié), avec le lien dedans.
  await a.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await a.getByRole("button", { name: "Partager le lien" }).click();
  await expect(a.getByText("Lien copié", { exact: false })).toBeVisible();
  const message = await a.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain("Ingrid te demande ton accord");
  const url = /http\S+\/r\/\S+/.exec(message)![0];
  await a.reload();
  await expect(a.locator(".st b", { hasText: "Lien partagé" })).toBeVisible();

  // Le demandeur ouvre lui-même le lien : il ne peut pas répondre.
  await a.goto(url);
  await expect(a.getByText("C’est ta demande", { exact: false })).toBeVisible();
  await expect(a.getByRole("button", { name: "Oui, d’accord" })).toHaveCount(0);

  // Fenêtre privée (sans session) : il faut un e-mail vérifié, et celui du demandeur est refusé.
  const prive = await browser.newContext();
  const p = await prive.newPage();
  await p.goto(url);
  await expect(p.getByRole("heading", { name: "Confirme ton e-mail" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Oui, d’accord" })).toHaveCount(0);
  await prive.close();

  // L'autre parent, sur son téléphone.
  const jordan = await browser.newContext();
  const b = await jordan.newPage();
  const emailJordan = email("jordan");
  await b.goto(url);
  await b.waitForLoadState("networkidle");
  await expect(b.getByRole("heading", { name: "Ingrid te demande ton accord" })).toBeVisible();
  await expectNoHorizontalOverflow(b);
  await b.getByLabel("Ton e-mail").fill(emailJordan);
  await b.getByRole("button", { name: "Recevoir un code" }).click();
  await b.getByLabel("Code à 6 chiffres").fill(await readCode(emailJordan));
  await b.getByRole("button", { name: "Confirmer" }).click();
  await b.getByRole("button", { name: "Oui, d’accord" }).click();
  await expect(b.getByText("C’est noté : tu as répondu oui. Ingrid voit ta réponse.")).toBeVisible();

  // Chez Ingrid : la demande est acceptée et l'état « vu » a été noté.
  await a.goto("/planning");
  await expect(a.locator(".st", { hasText: "Accepté" }).first()).toBeVisible();

  await ingrid.close();
  await jordan.close();
});
