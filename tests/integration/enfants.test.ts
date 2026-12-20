/** Enfants : programme, accompagnateur déduit du planning, devoirs, infos, carnet et nouvelles. */
import { beforeAll, describe, expect, it } from "vitest";
import * as enfants from "@/server/enfants";
import * as planning from "@/server/planning";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { addDays, civilDateInZone } from "@/lib/dates";
import { texteMessage } from "@/lib/email/modeles";
import type { EmailMessage } from "@/lib/email";
import { traiterEnvois } from "@/worker/envois";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
let idA: string;
let julian: string;
let lundi: string;

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB, "en");
  idA = (await db.groupMember.findFirstOrThrow({ where: { groupId, userId: A.id } })).id;
  julian = (await db.child.findFirstOrThrow({ where: { groupId, displayName: "Julian" } })).id;
  let d = addDays(civilDateInZone(new Date(), "Europe/Paris"), 3);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  lundi = d;
  const { id } = await planning.proposerRythme(A, groupId, { type: "semaine", debut: lundi, parentAId: idA });
  await planning.repondreDemande(B, id, true);
});

describe("programme", () => {
  it("activité hebdomadaire : accompagnateur déduit du planning, chaque semaine", async () => {
    await enfants.ajouterActivite(A, groupId, { childId: julian, titre: "Judo", date: addDays(lundi, 2), hebdo: true, heure: "17:00", lieu: "Dojo", affaires: "Kimono" });
    const vue = await enfants.getEnfants(A, groupId);
    const judo = vue.activites.filter((a) => a.titre === "Judo");
    expect(judo[0]).toMatchObject({ date: addDays(lundi, 2), enfant: "Julian", accompagnateur: { estMoi: true, nom: "Ingrid" } });
    expect(judo[1]).toMatchObject({ date: addDays(lundi, 9), accompagnateur: { estMoi: false, nom: "Jordan" } });
    // Vu par Jordan : mêmes jours, autre point de vue.
    const vueB = await enfants.getEnfants(B, groupId);
    expect(vueB.activites.find((a) => a.titre === "Judo")?.accompagnateur.estMoi).toBe(false);
  });

  it("un proche voit le programme, mais ni devoirs, ni infos, ni messages", async () => {
    const emailP = uniqueEmail("papi");
    await famille.inviteProche(A, groupId, { name: "Papi", relation: "Grand-père", email: emailP });
    const P = await signIn(emailP);
    const v = await enfants.getEnfants(P, groupId);
    expect(v.activites.length).toBeGreaterThan(0);
    expect(v).toMatchObject({ devoirs: [], infos: {}, messages: [] });
    expect(v.activites[0].accompagnateur.estMoi).toBeNull();
  });

  it("le message à l'autre parent est rendu dans sa langue", async () => {
    const vueB = await enfants.getEnfants(B, groupId);
    const m = vueB.messages.find((x) => x.type === "activite")!;
    expect(texteMessage("en", m.type, m.payload, m.auteur)).toMatch(/^Ingrid added to the plan: Judo, Julian, every Wednesday at 17:00, Dojo\.$/);
    expect(texteMessage("fr", m.type, m.payload, m.auteur)).toMatch(/^Ingrid a ajouté au programme : Judo, Julian, chaque mercredi à 17:00, Dojo\.$/);
  });
});

describe("devoirs, infos, carnet, nouvelles", () => {
  it("devoirs cochés par l'un ou l'autre parent", async () => {
    const id = await enfants.ajouterDevoir(A, groupId, { childId: julian, texte: "Tables de 7", pourLe: addDays(lundi, 1) });
    await enfants.cocherDevoir(B, id, true);
    expect((await enfants.getEnfants(A, groupId)).devoirs.find((d) => d.id === id)?.fait).toBe(true);
    await enfants.cocherDevoir(A, id, false);
    expect((await db.devoir.findUniqueOrThrow({ where: { id } })).faitLe).toBeNull();
  });

  it("infos utiles modifiables par les deux, avec trace au journal", async () => {
    await enfants.setInfoEnfant(A, julian, "allergies", "Arachides");
    await enfants.setInfoEnfant(B, julian, "allergies", "Arachides, pollen");
    expect((await enfants.getEnfants(A, groupId)).infos[julian]).toEqual({ allergies: "Arachides, pollen" });
    const j = await db.journalEntry.findMany({ where: { groupId, type: "info.modifiee" } });
    expect(j).toHaveLength(2);
    await expect(enfants.setInfoEnfant(A, julian, "inventee", "X")).rejects.toMatchObject({ status: 400 });
  });

  it("carnet de relais : devoirs restants ajoutés tout seuls, e-mail à l'autre parent", async () => {
    await enfants.envoyerCarnet(A, groupId, { sac: ["Doudou", " ", "Kimono"], nouvelles: "Bonne semaine." });
    const m = await db.message.findFirstOrThrow({ where: { groupId, type: "carnet" } });
    expect(m.payload).toMatchObject({ sac: ["Doudou", "Kimono"], devoirs: ["Julian : Tables de 7"] });
    const boite: EmailMessage[] = [];
    await traiterEnvois(db, { send: async (x) => void boite.push(x) }, { appUrl: "http://t", appName: "DuoNid" }, new Date(Date.now() + 3 * 864e5), groupId);
    const mail = boite.find((x) => x.kind === "message_info" && x.text.includes("Handover notes sent by"));
    expect(mail?.text).toContain("In the bag: Doudou and Kimono.");
    // Rien à envoyer (plus de devoir, sac vide, pas de nouvelles) : refusé.
    const restant = await db.devoir.findFirstOrThrow({ where: { groupId, faitLe: null } });
    await enfants.cocherDevoir(A, restant.id, true);
    await expect(enfants.envoyerCarnet(A, groupId, { sac: [], nouvelles: "" })).rejects.toMatchObject({ key: "erreurs.carnetVide" });
  });

  it("demande de nouvelles, puis « bien arrivés » qui y répond", async () => {
    await enfants.demanderNouvelles(B, groupId);
    await expect(enfants.demanderNouvelles(B, groupId)).rejects.toMatchObject({ key: "erreurs.dejaDemande" });
    await enfants.bienArrives(A, groupId);
    const n = await db.message.findFirstOrThrow({ where: { groupId, type: "nouvelles" } });
    expect(n.reponduLe).not.toBeNull();
    // Lu seulement par le destinataire.
    await enfants.marquerMessageLu(B, n.id);
    expect((await db.message.findUniqueOrThrow({ where: { id: n.id } })).luLe).toBeNull();
    await enfants.marquerMessageLu(A, n.id);
    expect((await db.message.findUniqueOrThrow({ where: { id: n.id } })).luLe).not.toBeNull();
  });
});
