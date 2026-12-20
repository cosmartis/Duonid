import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

let n = 0;
export function email(prefix: string): string {
  n += 1;
  return `${prefix}.${Date.now()}.${n}@example.test`;
}

/** Lit le dernier code envoyé à une adresse dans la boîte factice. */
export async function readCode(to: string): Promise<string> {
  for (let i = 0; i < 50; i++) {
    try {
      const files = readdirSync(".outbox").sort().reverse();
      for (const f of files) {
        const m = JSON.parse(readFileSync(path.join(".outbox", f), "utf8"));
        if (m.to === to) return m.text.match(/\b(\d{6})\b/)[1];
      }
    } catch {
      /* dossier pas encore créé */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Aucun code pour ${to}`);
}

export async function login(page: Page, address: string) {
  // Chaque test a sa propre adresse IP simulée : la limite d'envoi de codes par IP reste active.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
  await page.goto("/connexion");
  await page.getByLabel("Ton e-mail").fill(address);
  await page.getByRole("button", { name: "Recevoir mon code" }).click();
  await expect(page.getByText(`Code envoyé à ${address}`)).toBeVisible();
  await page.getByLabel("Code à 6 chiffres").fill(await readCode(address));
  await page.getByRole("button", { name: "Me connecter" }).click();
}

export async function createFamily(page: Page, opts: { me: string; kids: string[]; other: string; otherEmail?: string; country?: string }) {
  await expect(page.getByRole("heading", { name: "Créons ta famille" })).toBeVisible();
  await page.getByLabel("Ton prénom ou surnom").fill(opts.me);
  if (opts.country) await page.getByLabel("Pays où vit la famille").selectOption(opts.country);
  for (let i = 0; i < opts.kids.length; i++) {
    if (i > 0) await page.getByRole("button", { name: "Ajouter un enfant" }).click();
    await page.getByLabel(`Prénom de l’enfant ${i + 1}`).fill(opts.kids[i]);
  }
  await page.getByLabel("Son prénom ou surnom").fill(opts.other);
  if (opts.otherEmail) await page.getByLabel("Son e-mail (facultatif)").fill(opts.otherEmail);
  await page.getByRole("button", { name: "Créer ma famille" }).click();
  if (!opts.country || opts.country === "FR") await expect(page.getByRole("navigation", { name: "Menu" })).toBeVisible();
}

/** Aucun débordement horizontal (texte trop long, mise en page cassée). */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
