/** Étape 8 : agenda par lien privé, notifications push (canal choisi), cloisonnement. */
import { beforeAll, describe, expect, it } from "vitest";
import * as agenda from "@/server/agenda";
import * as push from "@/server/push";
import * as planning from "@/server/planning";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { addDays, civilDateInZone } from "@/lib/dates";
import type { EmailMessage } from "@/lib/email";
import type { AbonnementPush, NotificationPush, PushSender } from "@/lib/push";
import { traiterEnvois } from "@/worker/envois";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
let idA: string;
const jeton = (url: string) => url.split("/agenda/")[1].replace(/\.ics$/, "");

class PushTest implements PushSender {
  clePublique = "test";
  recues: { a: AbonnementPush; n: NotificationPush }[] = [];
  async envoyer(a: AbonnementPush, n: NotificationPush) {
    if (a.endpoint.includes("expire")) return "expire" as const;
    this.recues.push({ a, n });
    return "ok" as const;
  }
}
const sub = (nom: string) => ({ endpoint: `https://push.example.test/${nom}-${Math.random().toString(36).slice(2)}`, p256dh: "B".repeat(87), auth: "a".repeat(22) });

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB, "en");
  idA = (await db.groupMember.findFirstOrThrow({ where: { groupId, userId: A.id } })).id;
  const debut = civilDateInZone(new Date(), "Europe/Paris");
  const { id } = await planning.proposerRythme(A, groupId, { type: "semaine", debut, parentAId: idA });
  await planning.repondreDemande(B, id, true);
});

describe("agenda", () => {
  it("le lien donne les nuits du groupe, dans la langue du parent, sans identifiant interne", async () => {
    const u = await agenda.creerLienAgenda(A, groupId);
    expect(u.webcal.startsWith("webcal:")).toBe(true);
    expect(u.google).toContain("calendar.google.com");
    const ics = (await agenda.agendaIcs(jeton(u.https)))!;
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Chez Ingrid");
    expect(ics).toContain("SUMMARY:Chez Jordan");
    expect(ics).not.toContain(groupId);
    expect(ics).not.toContain(idA);
    const uB = await agenda.creerLienAgenda(B, groupId);
    expect(await agenda.agendaIcs(jeton(uB.https))).toContain("SUMMARY:With Ingrid");
    expect(await agenda.etatLienAgenda(A, groupId)).toMatchObject({ dernierLe: expect.any(Date) });
  });

  it("un nouveau lien coupe l'ancien ; couper rend le lien inutilisable", async () => {
    const u1 = await agenda.creerLienAgenda(A, groupId);
    const u2 = await agenda.creerLienAgenda(A, groupId);
    expect(await agenda.agendaIcs(jeton(u1.https))).toBeNull();
    expect(await agenda.agendaIcs(jeton(u2.https))).not.toBeNull();
    await agenda.revoquerLienAgenda(A, groupId);
    expect(await agenda.agendaIcs(jeton(u2.https))).toBeNull();
    expect(await agenda.etatLienAgenda(A, groupId)).toBeNull();
  });

  it("jeton inconnu ou mal formé : rien", async () => {
    expect(await agenda.agendaIcs("x".repeat(43))).toBeNull();
    expect(await agenda.agendaIcs("../../etc")).toBeNull();
  });

  it("un proche ne peut pas créer de lien d'agenda", async () => {
    const emailP = uniqueEmail("papi");
    await famille.inviteProche(A, groupId, { name: "Papi", relation: "Grand-père", email: emailP });
    const P = await signIn(emailP);
    await expect(agenda.creerLienAgenda(P, groupId)).rejects.toMatchObject({ status: 404 });
  });

  it("le second groupe d'un parent n'apparaît pas dans l'agenda du premier", async () => {
    const autre = await famille.createAnotherGroup(A, {
      myName: "",
      countryCode: "FR",
      timeZone: "Europe/Paris",
      children: ["Tom"],
      otherParent: { name: "Karim", locale: "fr" },
    });
    const u = await agenda.creerLienAgenda(B, groupId);
    const ics = (await agenda.agendaIcs(jeton(u.https)))!;
    expect(ics).not.toContain("Tom");
    expect(ics).not.toContain("Karim");
    expect(autre).toBeDefined();
  });
});

describe("notifications push", () => {
  it("chacun ne gère que ses appareils", async () => {
    const s = sub("a");
    await push.abonnerPush(A, s);
    expect(await push.nombreAppareilsPush(A)).toBe(1);
    await push.desabonnerPush(B, s.endpoint);
    expect(await push.nombreAppareilsPush(A)).toBe(1);
    await push.desabonnerPush(A, s.endpoint);
    expect(await push.nombreAppareilsPush(A)).toBe(0);
    await expect(push.abonnerPush(null, s)).rejects.toMatchObject({ status: 401 });
    await expect(push.abonnerPush(A, { ...s, endpoint: "http://evil.test/x" })).rejects.toMatchObject({ status: 400 });
  });

  it("appli installée : la demande part en push, sans e-mail ; abonnement expiré supprimé, e-mail en secours", async () => {
    const pt = new PushTest();
    const boite: EmailMessage[] = [];
    const sender = { send: async (m: EmailMessage) => void boite.push(m) };
    const cfg = { appUrl: "http://t", appName: "DuoNid" };
    const plusTard = () => new Date(Date.now() + 2 * 864e5);

    await push.abonnerPush(B, sub("b"));
    await planning.proposerEchange(A, groupId, addDays(civilDateInZone(new Date(), "Europe/Paris"), 10));
    expect(await traiterEnvois(db, sender, cfg, plusTard(), groupId, pt)).toBeGreaterThan(0);
    expect(pt.recues.at(-1)!.n).toMatchObject({ url: "/planning" });
    expect(pt.recues.at(-1)!.n.titre).toContain("Ingrid");
    expect(boite).toHaveLength(0);
    const envoi = await db.envoi.findFirstOrThrow({ where: { groupId, type: "demande" }, orderBy: { createdAt: "desc" } });
    expect(envoi.canal).toBe("push");

    // L'appareil a été désinstallé : le service répond « expiré ».
    await db.pushAbonnement.deleteMany({ where: { userId: B.id } });
    await push.abonnerPush(B, sub("expire"));
    await planning.proposerEchange(A, groupId, addDays(civilDateInZone(new Date(), "Europe/Paris"), 12));
    await traiterEnvois(db, sender, cfg, plusTard(), groupId, pt);
    expect(await push.nombreAppareilsPush(B)).toBe(0);
    expect(boite.length).toBeGreaterThan(0);
  });
});
