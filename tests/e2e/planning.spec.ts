import { expect, test } from "@playwright/test";
import { createFamily, email, expectNoHorizontalOverflow, login } from "./helpers";

/** Prochain lundi après au moins 2 jours, au format AAAA-MM-JJ (fuseau du groupe : Europe/Paris). */
function prochainLundi(): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  d.setDate(d.getDate() + 2);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test("rythme proposé, accepté par l'autre parent, puis échange d'un jour", async ({ browser }) => {
  const ingrid = await browser.newContext();
  const jordan = await browser.newContext();
  const a = await ingrid.newPage();
  const b = await jordan.newPage();
  const emailJordan = email("jordan");

  await login(a, email("ingrid"));
  await createFamily(a, { me: "Ingrid", kids: ["Julian", "Thiago"], other: "Jordan", otherEmail: emailJordan, country: "FR" });
  await expect(a.getByText("Pas encore de rythme de garde.")).toBeVisible();

  // Ingrid propose une semaine chacun.
  await a.getByRole("link", { name: "Choisir le rythme" }).click();
  await expect(a.getByRole("heading", { name: "Planning" })).toBeVisible();
  await expect(a.locator("table.cal")).toBeVisible();
  const lundi = prochainLundi();
  await a.waitForLoadState("networkidle");
  await a.locator("summary", { hasText: "Régler les dates de garde" }).click();
  const f = a.locator("details[open] form");
  await f.getByLabel("Rythme").selectOption("semaine");
  await f.getByLabel("À partir du").fill(lundi);
  await f.getByLabel("Heure du relais").fill("18:00");
  await f.getByRole("button", { name: "Proposer à Jordan" }).click();
  await expect(a.getByRole("heading", { name: "Tes demandes en attente" })).toBeVisible();
  // Rien ne change sans l'accord : le jour reste sans parent, en attente.
  await expect(a.locator("td.cell.attente").first()).toBeVisible();
  await expectNoHorizontalOverflow(a);

  // Jordan se connecte et répond Oui.
  await login(b, emailJordan);
  await expect(b.getByRole("heading", { name: "Ingrid attend ta réponse" })).toBeVisible();
  await b.getByRole("button", { name: "Oui" }).click();
  await expect(b.getByRole("heading", { name: "Ingrid attend ta réponse" })).toHaveCount(0);

  // Le planning d'Ingrid est à jour, avec le prénom dans chaque case.
  const semaineJordan = new Date(`${lundi}T12:00:00Z`);
  semaineJordan.setUTCDate(semaineJordan.getUTCDate() + 7);
  const jIso = semaineJordan.toISOString().slice(0, 10);
  await a.goto(`/planning?m=${jIso.slice(0, 7)}`);
  await expect(a.locator("p.soft", { hasText: "À partir du" })).toContainText("Une semaine chacun, en alternance continue");
  const label = (iso: string, qui: string) =>
    new RegExp(`${new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}, ${qui}`);
  await expect(a.getByRole("cell", { name: label(jIso, "chez Jordan") })).toContainText("Jordan");
  await a.goto(`/planning?m=${lundi.slice(0, 7)}`);
  await expect(a.getByRole("cell", { name: label(lundi, "chez toi") })).toContainText("Toi");

  // Jordan demande d'échanger une nuit d'Ingrid : l'aperçu affiche la date exacte avant l'envoi.
  await b.goto("/planning?echanger=1");
  await b.waitForLoadState("networkidle");
  const e = b.locator("details[open] form");
  const mardi = new Date(`${lundi}T12:00:00Z`);
  mardi.setUTCDate(mardi.getUTCDate() + 1);
  const mardiIso = mardi.toISOString().slice(0, 10);
  await e.getByLabel("Quel jour ?").fill(mardiIso);
  await expect(e.getByText("passera chez toi", { exact: false })).toBeVisible();
  await e.getByRole("button", { name: "Envoyer à Ingrid" }).click();
  await expect(b.getByRole("heading", { name: "Tes demandes en attente" })).toBeVisible();

  // Ingrid accepte depuis « Ce soir ».
  await a.goto("/");
  await expect(a.getByRole("heading", { name: "Jordan attend ta réponse" })).toBeVisible();
  await a.getByRole("button", { name: "Oui" }).click();
  await expect(a.getByRole("heading", { name: "Jordan attend ta réponse" })).toHaveCount(0);
  await b.goto(`/planning?m=${mardiIso.slice(0, 7)}`);
  await expect(b.locator(".st", { hasText: "Accepté" }).first()).toBeVisible();
  await expect(b.getByRole("cell", { name: label(mardiIso, "chez toi") })).toContainText("Toi");
  await expectNoHorizontalOverflow(b);

  await ingrid.close();
  await jordan.close();
});

test("couleurs du planning : deux couleurs identiques refusées", async ({ page }) => {
  await login(page, email("sam"));
  await createFamily(page, { me: "Sam", kids: ["Noa"], other: "Alex", country: "FR" });
  await page.getByRole("link", { name: "Réglages" }).click();
  const moi = page.getByRole("group", { name: "Mes jours" });
  const autre = page.getByRole("group", { name: "Les jours de l’autre parent" });
  await moi.getByText("Sauge").click();
  await autre.getByText("Sauge").click();
  await expect(page.getByText("Choisis deux couleurs différentes.")).toBeVisible();
  await autre.getByText("Ciel").click();
  await page.getByRole("button", { name: "Enregistrer" }).nth(2).click();
  await expect(page.getByText("Enregistré.").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
