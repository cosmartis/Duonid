/**
 * Réponses sans compte (parcours 10 du CLAUDE.md) :
 * le demandeur ne peut jamais répondre à sa propre demande, ni avec sa session,
 * ni sans e-mail vérifié, ni avec son propre e-mail. L'autre parent vérifie son e-mail une fois,
 * puis répond en un geste aux demandes suivantes.
 */
import { beforeAll, describe, expect, it } from "vitest";
import * as planning from "@/server/planning";
import * as liens from "@/server/liens";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { addDays, civilDateInZone } from "@/lib/dates";
import type { EmailMessage } from "@/lib/email";
import { jetonArret, traiterEnvois } from "@/worker/envois";
import type { SessionUser } from "@/server/auth";
import { lastCodeFor, makeFamily, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let groupId: string;
let idA: string;
let idB: string;
const emailB = uniqueEmail("jordan");
const dans = (n: number) => addDays(civilDateInZone(new Date(), "Europe/Paris"), n);
const cfg = { appUrl: "http://test.local", appName: "DuoNid" };
const tokenDe = (url: string) => url.split("/r/")[1];
const plusTard = () => new Date(Date.now() + 3 * 24 * 3600 * 1000);

async function nouvelleDemande(n: number) {
  const { id } = await planning.proposerRythme(A, groupId, { type: "semaine", debut: dans(n), parentAId: idA });
  return id;
}

beforeAll(async () => {
  // L'autre parent est invité sans e-mail : le premier contact passe par le partage du lien.
  const f = await makeFamily();
  A = f.parent;
  groupId = f.groupId;
  const parents = await db.groupMember.findMany({ where: { groupId, role: "PARENT" } });
  idA = parents.find((p) => p.userId === A.id)!.id;
  idB = parents.find((p) => p.id !== idA)!.id;
});

describe("premier contact par lien partagé", () => {
  let demandeId: string;
  let token: string;

  it("le demandeur obtient un lien et un message prêt à partager, sans rappel automatique", async () => {
    demandeId = await nouvelleDemande(5);
    const s = (await liens.suiviDemandes(A, groupId))[demandeId];
    expect(s.url).toContain("/r/");
    expect(s.message).toContain(s.url);
    expect(s.message).toContain("Ingrid");
    expect(s).toMatchObject({ emailConnu: false, rappelPrevu: false, partage: false, vu: false });
    token = tokenDe(s.url);
    expect(await db.envoi.count({ where: { demandeId } })).toBe(0);
    // Le jeton n'est jamais stocké en clair.
    expect(await db.reponseLien.count({ where: { tokenHash: token } })).toBe(0);
  });

  it("ouvrir le lien ne change rien ; « vu » seulement par le script de la page", async () => {
    expect((await liens.ouvrirLien(token, null)).etat).toBe("verifier");
    expect((await liens.suiviDemandes(A, groupId))[demandeId].vu).toBe(false);
    await liens.marquerVu(token);
    await liens.marquerPartage(A, demandeId);
    expect((await liens.suiviDemandes(A, groupId))[demandeId]).toMatchObject({ vu: true, partage: true });
    expect((await db.planningDemande.findUniqueOrThrow({ where: { id: demandeId } })).statut).toBe("PROPOSEE");
  });

  it("le demandeur ne peut pas répondre : ni avec sa session, ni sans e-mail vérifié, ni avec son propre e-mail", async () => {
    expect((await liens.ouvrirLien(token, A)).etat).toBe("propre");
    await expect(liens.repondreParLien({ token, accepte: true, viewer: A, appareil: null })).rejects.toMatchObject({
      key: "erreurs.reponsePropre",
    });
    await expect(liens.repondreParLien({ token, accepte: true, viewer: null, appareil: null })).rejects.toMatchObject({
      key: "erreurs.lienInvalide",
    });
    await expect(liens.repondreParLien({ token, accepte: true, viewer: null, appareil: "faux" })).rejects.toMatchObject({
      key: "erreurs.lienInvalide",
    });
    await expect(liens.demanderCodeLien({ token, email: A.email, ip: null })).rejects.toMatchObject({ key: "erreurs.emailDemandeur" });
  });

  it("l'autre parent confirme son e-mail une fois, puis répond", async () => {
    await liens.demanderCodeLien({ token, email: emailB, ip: "203.0.113.9" });
    await expect(liens.verifierCodeLien({ token, email: emailB, code: "000000" })).rejects.toBeTruthy();
    const appareil = await liens.verifierCodeLien({ token, email: emailB, code: lastCodeFor(emailB) });
    expect((await liens.ouvrirLien(token, null, appareil)).etat).toBe("repondre");
    await liens.repondreParLien({ token, accepte: true, viewer: null, appareil });
    const d = await db.planningDemande.findUniqueOrThrow({ where: { id: demandeId } });
    expect(d).toMatchObject({ statut: "ACCEPTEE", reponduParId: idB });
    expect((await liens.ouvrirLien(token, null, appareil)).etat).toBe("repondue");
    const b = await db.groupMember.findUniqueOrThrow({ where: { id: idB } });
    expect(b.emailVerifie).toBe(emailB);
    // Une fois l'adresse confirmée, le demandeur ne peut plus la changer.
    await expect(famille.updateOtherParentContact(A, idB, { email: uniqueEmail("autre") })).rejects.toMatchObject({
      key: "erreurs.emailVerrouille",
    });
  });
});

describe("demandes suivantes par e-mail", () => {
  const boite: EmailMessage[] = [];
  const sender = { send: async (m: EmailMessage) => void boite.push(m) };

  it("e-mail dans la langue de l'autre parent, lien qui suffit pour répondre, rappel annulé après réponse", async () => {
    const id = await nouvelleDemande(12);
    const envois = await db.envoi.findMany({ where: { demandeId: id }, orderBy: { prevuPour: "asc" } });
    expect(envois.map((e) => e.type)).toEqual(["demande", "rappel"]);
    expect((await liens.suiviDemandes(A, groupId))[id]).toMatchObject({ emailConnu: true, rappelPrevu: true });

    // Rejouer la tâche n'envoie pas deux fois.
    const maintenant = new Date(Math.max(Date.now(), envois[0].prevuPour.getTime()));
    expect(await traiterEnvois(db, sender, cfg, maintenant, groupId)).toBe(1);
    expect(await traiterEnvois(db, sender, cfg, maintenant, groupId)).toBe(0);
    const mail = boite.at(-1)!;
    expect(mail).toMatchObject({ to: emailB, kind: "planning_demande" });
    expect(mail.subject).toContain("Ingrid te demande ton accord");
    expect(mail.text).toContain("/arret/");
    const url = /http:\/\/test\.local\/r\/\S+/.exec(mail.text)![0];

    const token = tokenDe(url);
    expect((await liens.ouvrirLien(token, null)).etat).toBe("repondre");
    // Deux réponses en même temps : une seule compte.
    const r = await Promise.allSettled([
      liens.repondreParLien({ token, accepte: true, viewer: null, appareil: null }),
      liens.repondreParLien({ token, accepte: false, viewer: null, appareil: null }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await traiterEnvois(db, sender, cfg, plusTard(), groupId)).toBe(0);
    const rappel = await db.envoi.findFirstOrThrow({ where: { demandeId: id, type: "rappel" } });
    expect(rappel.annuleLe).not.toBeNull();
  });

  it("l'arrêt des e-mails est respecté immédiatement", async () => {
    const id = await nouvelleDemande(14);
    const envoi = await db.envoi.findFirstOrThrow({ where: { demandeId: id, type: "demande" } });
    expect(liens.jetonArretValide(`${envoi.id}.faux`)).toBe(false);
    expect(await liens.arreterEmails(jetonArret(envoi.id))).toBe(true);
    expect(await traiterEnvois(db, sender, cfg, plusTard(), groupId)).toBe(0);
    const autre = await nouvelleDemande(15);
    expect(await db.envoi.count({ where: { demandeId: autre } })).toBe(0);
    expect((await liens.suiviDemandes(A, groupId))[autre].rappelPrevu).toBe(false);
    await db.arretEmail.deleteMany({});
  });

  it("un envoi qui échoue est réessayé, puis l'échec est affiché au demandeur", async () => {
    const id = await nouvelleDemande(16);
    const enPanne = { send: async () => Promise.reject(new Error("panne")) };
    let t = plusTard();
    for (let i = 0; i < 5; i++) {
      await traiterEnvois(db, enPanne, cfg, t, groupId);
      t = new Date(t.getTime() + 24 * 3600 * 1000);
    }
    const e = await db.envoi.findFirstOrThrow({ where: { demandeId: id, type: "demande" } });
    expect(e.echecDefinitif).not.toBeNull();
    expect((await liens.suiviDemandes(A, groupId))[id].echec).toBe(true);
    // Les liens des e-mails non partis sont annulés.
    expect(await db.reponseLien.count({ where: { demandeId: id, canal: "email", revokedAt: null } })).toBe(0);
  });

  it("un lien inconnu ou d'un autre groupe ne révèle rien", async () => {
    expect((await liens.ouvrirLien("inconnu", null)).etat).toBe("invalide");
    const autre = await makeFamily();
    expect((await liens.ouvrirLien("inconnu", autre.parent)).etat).toBe("invalide");
    await expect(liens.demanderCodeLien({ token: "inconnu", email: emailB, ip: null })).rejects.toMatchObject({
      key: "erreurs.lienInvalide",
    });
  });
});
