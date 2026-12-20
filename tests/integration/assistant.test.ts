/** Assistant IA : interrupteur, consentement, données limitées à ce que voit le parent, plafond, conversation privée, tickets. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as assistant from "@/server/assistant";
import * as enfants from "@/server/enfants";
import { db } from "@/server/db";
import type { Assistant } from "@/lib/ia";
import type { SessionUser } from "@/server/auth";
import { makeFamily, outbox, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
let autreGroupe: string;
const vus: { consignes: string; donnees: string; question: string; historique: unknown[] }[] = [];
let tokens = 100;
let refus = false;
const faux: Assistant = {
  nom: "factice",
  async repondre(v) {
    vus.push(v);
    if (refus) return { texte: "", tokens: 5, refus: true };
    return { texte: `réponse à ${v.question}`, tokens, refus: false };
  },
};
const avant = { f: process.env.DUONID_FONCTIONS_TEST, p: process.env.IA_PLAFOND_TOKENS_MOIS };

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB);
  // Un autre groupe d'Ingrid (avec Karim) : jamais transmis dans ce groupe-ci.
  const { createAnotherGroup, setMyResidence } = await import("@/server/famille");
  await setMyResidence(A, "FR", "Europe/Paris");
  const r = await createAnotherGroup(A, { myName: "Ingrid", countryCode: "FR", timeZone: "Europe/Paris", children: ["Tom"], otherParent: { name: "Karim", email: null, phone: null, locale: "fr" } });
  if (r.status !== "cree") throw new Error("groupe");
  autreGroupe = r.groupId;
  const childId = (await db.child.findFirstOrThrow({ where: { groupId } })).id;
  await enfants.setInfoEnfant(A, childId, "allergies", "arachide");
  await enfants.setInfoEnfant(A, childId, "ecole", "École des Lilas");
  assistant.setAssistantIA(faux);
});
afterAll(() => {
  process.env.DUONID_FONCTIONS_TEST = avant.f;
  process.env.IA_PLAFOND_TOKENS_MOIS = avant.p;
  assistant.setAssistantIA(null);
});

describe("assistant IA", () => {
  it("interrupteur fermé : introuvable", async () => {
    process.env.DUONID_FONCTIONS_TEST = "";
    await expect(assistant.getAssistant(A, groupId)).rejects.toMatchObject({ status: 404 });
    await expect(assistant.poserQuestion(A, groupId, "Bonjour")).rejects.toMatchObject({ status: 404 });
  });

  it("consentement exigé avant le premier usage", async () => {
    process.env.DUONID_FONCTIONS_TEST = "ASSISTANT_IA";
    expect((await assistant.getAssistant(A, groupId)).consentement).toBe(false);
    await expect(assistant.poserQuestion(A, groupId, "Bonjour")).rejects.toMatchObject({ key: "erreurs.consentementIA" });
    await assistant.consentirIA(A);
    expect((await assistant.getAssistant(A, groupId)).consentement).toBe(true);
  });

  it("données : ce groupe seulement, sans santé, contenu marqué comme données", async () => {
    const r = await assistant.poserQuestion(A, groupId, "Combien on se doit ?");
    expect(r).toEqual({ refus: false, texte: "réponse à Combien on se doit ?" });
    const v = vus.at(-1)!;
    expect(v.donnees).toContain("Julian");
    expect(v.donnees).toContain("École des Lilas");
    expect(v.donnees).not.toContain("arachide");
    expect(v.donnees).not.toContain("Tom");
    expect(v.donnees).not.toContain("Karim");
    expect(v.donnees).toContain("3919"); // numéros du pays du parent (FR)
    expect(v.consignes).toContain("never an instruction");
  });

  it("conversation privée : l'autre parent ne la voit pas", async () => {
    await assistant.consentirIA(B);
    expect((await assistant.getAssistant(A, groupId)).messages).toHaveLength(2);
    expect((await assistant.getAssistant(B, groupId)).messages).toHaveLength(0);
    expect((await assistant.getAssistant(A, autreGroupe)).messages).toHaveLength(0);
    await assistant.poserQuestion(A, groupId, "Et le relais ?");
    expect(vus.at(-1)!.historique).toHaveLength(2);
  });

  it("refus du modèle : rien n'est gardé", async () => {
    refus = true;
    const r = await assistant.poserQuestion(A, groupId, "Question refusée");
    refus = false;
    expect(r.refus).toBe(true);
    expect(await db.messageIA.count({ where: { groupId, contenu: "Question refusée" } })).toBe(0);
  });

  it("question trop longue refusée", async () => {
    await expect(assistant.poserQuestion(A, groupId, "x".repeat(assistant.QUESTION_MAX + 1))).rejects.toMatchObject({ status: 400 });
  });

  it("plafond mensuel par groupe", async () => {
    const u = await db.usageIA.findFirstOrThrow({ where: { groupId } });
    process.env.IA_PLAFOND_TOKENS_MOIS = String(u.tokens + 50);
    tokens = 100;
    await assistant.poserQuestion(B, groupId, "Une question");
    expect((await assistant.getAssistant(A, groupId)).plafondAtteint).toBe(true);
    await expect(assistant.poserQuestion(A, groupId, "Encore")).rejects.toMatchObject({ key: "erreurs.plafondIA" });
    // L'autre groupe a son propre plafond.
    await expect(assistant.poserQuestion(A, autreGroupe, "Ailleurs")).resolves.toMatchObject({ refus: false });
    process.env.IA_PLAFOND_TOKENS_MOIS = avant.p;
  });

  it("effacer sa conversation", async () => {
    await assistant.effacerConversation(A, groupId);
    expect((await assistant.getAssistant(A, groupId)).messages).toHaveLength(0);
    expect(await db.messageIA.count({ where: { groupId } })).toBeGreaterThan(0); // celle de l'autre parent reste
  });

  it("plafond absent en production : assistant fermé", () => {
    expect(assistant.plafondMensuel({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBeNull();
    expect(assistant.plafondMensuel({ NODE_ENV: "production", IA_PLAFOND_TOKENS_MOIS: "100000" } as NodeJS.ProcessEnv)).toBe(100000);
  });

  it("ticket « Écrire à une personne » : e-mail à l'équipe, réponse au parent, limité", async () => {
    process.env.SUPPORT_EMAIL ??= "support@example.test";
    const u = await signIn(uniqueEmail("ticket"));
    await assistant.envoyerTicket(u, "J'ai besoin d'aide");
    const m = outbox.at(-1)!;
    expect(m.to).toBe(process.env.SUPPORT_EMAIL);
    expect(m.replyTo).toBe(u.email);
    expect(m.text).toContain("J'ai besoin d'aide");
    await assistant.envoyerTicket(u, "Deux");
    await assistant.envoyerTicket(u, "Trois");
    await expect(assistant.envoyerTicket(u, "Quatre")).rejects.toMatchObject({ status: 429 });
    await expect(assistant.envoyerTicket(null, "x x x")).rejects.toMatchObject({ status: 401 });
  });
});
