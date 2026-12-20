/** Planning : accord des deux parents, priorité, réponses concurrentes, cloisonnement. */
import { beforeAll, describe, expect, it } from "vitest";
import * as planning from "@/server/planning";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { addDays, civilDateInZone } from "@/lib/dates";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
let idA: string;
let idB: string;
let debut: string;

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB);
  const parents = await db.groupMember.findMany({ where: { groupId, role: "PARENT" } });
  idA = parents.find((p) => p.userId === A.id)!.id;
  idB = parents.find((p) => p.userId === B.id)!.id;
  // Un lundi dans le futur, dans le fuseau du groupe.
  let d = addDays(civilDateInZone(new Date(), "Europe/Paris"), 7);
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1);
  debut = d;
});

describe("rythme", () => {
  it("ne s'applique pas sans l'accord de l'autre parent", async () => {
    const { id } = await planning.proposerRythme(A, groupId, { type: "semaine", debut, parentAId: idA, relaisHeure: "18:00" });
    let p = await planning.getPlanning(A, groupId, debut, addDays(debut, 13));
    expect(p.jours.every((j) => j.parentId === null)).toBe(true);
    expect(p.jours[0].enAttente).toBe(true);

    // Le demandeur ne peut pas répondre à sa propre demande.
    await expect(planning.repondreDemande(A, id, true)).rejects.toMatchObject({ key: "erreurs.reponsePropre" });

    await planning.repondreDemande(B, id, true);
    p = await planning.getPlanning(A, groupId, debut, addDays(debut, 13));
    expect(p.jours.slice(0, 7).every((j) => j.parentId === idA && j.estMoi === true)).toBe(true);
    expect(p.jours.slice(7).every((j) => j.parentId === idB && j.estMoi === false)).toBe(true);
    expect(p.jours[0].parentNom).toBe("Ingrid");
  });

  it("refuse un rythme qui commence dans le passé", async () => {
    const hier = addDays(civilDateInZone(new Date(), "Europe/Paris"), -1);
    await expect(planning.proposerRythme(A, groupId, { type: "semaine", debut: hier, parentAId: idA })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("une réponse déjà donnée ne change plus, même directement en base", async () => {
    const { id } = await planning.proposerEchange(A, groupId, addDays(debut, 20));
    await planning.repondreDemande(B, id, false);
    await expect(planning.repondreDemande(B, id, true)).rejects.toMatchObject({ key: "erreurs.dejaRepondu" });
    await expect(db.planningDemande.update({ where: { id }, data: { statut: "ACCEPTEE" } })).rejects.toThrow();
  });
});

describe("échange et période", () => {
  it("un échange accepté passe avant le rythme", async () => {
    const nuit = addDays(debut, 2); // chez A selon le rythme
    const { id } = await planning.proposerEchange(B, groupId, nuit);
    await planning.repondreDemande(A, id, true);
    const p = await planning.getPlanning(B, groupId, nuit, nuit);
    expect(p.jours[0]).toMatchObject({ parentId: idB, source: "echange" });
  });

  it("deux réponses envoyées en même temps : une seule compte", async () => {
    const { id } = await planning.proposerEchange(A, groupId, addDays(debut, 30));
    const r = await Promise.allSettled([planning.repondreDemande(B, id, true), planning.repondreDemande(B, id, false)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const j = await db.journalEntry.findMany({ where: { groupId, payload: { path: ["demande"], equals: id } } });
    expect(j.filter((e) => e.type !== "planning.demande")).toHaveLength(1);
  });

  it("une période moitié-moitié propose le relais au milieu et signale les chevauchements", async () => {
    const p1 = addDays(debut, 40);
    const { id } = await planning.proposerPeriode(A, groupId, {
      premiereNuit: p1,
      derniereNuit: addDays(p1, 15),
      mode: "moitie",
      parentId: idA,
      libelle: "Noël",
    });
    const d = await db.planningDemande.findUniqueOrThrow({ where: { id } });
    expect(d.relais).toBe(addDays(p1, 8));
    const autre = await planning.proposerEchange(B, groupId, addDays(p1, 3));
    expect(autre.chevauchements).toBe(1);
    const liste = await planning.listDemandes(B, groupId);
    expect(liste.enAttente.find((x) => x.id === id)?.chevauchements).toBe(1);
  });

  it("annulation et relance : seulement par le demandeur, une seule relance", async () => {
    const { id } = await planning.proposerEchange(A, groupId, addDays(debut, 60));
    await expect(planning.annulerDemande(B, id)).rejects.toMatchObject({ status: 404 });
    await planning.relancerDemande(A, id);
    await expect(planning.relancerDemande(A, id)).rejects.toMatchObject({ key: "erreurs.dejaRelance" });
    await planning.annulerDemande(A, id);
    await expect(planning.repondreDemande(B, id, true)).rejects.toMatchObject({ key: "erreurs.dejaRepondu" });
  });
});

describe("couleurs, vacances, cloisonnement", () => {
  it("refuse deux couleurs identiques, sans toucher l'affichage de l'autre", async () => {
    await expect(planning.setMesCouleurs(A, 2, 2)).rejects.toMatchObject({ status: 400 });
    await planning.setMesCouleurs(A, 2, 3);
    expect(await planning.getMesCouleurs(A)).toEqual({ moi: 2, autre: 3 });
    expect(await planning.getMesCouleurs(B)).toEqual({ moi: 0, autre: 1 });
  });

  it("vacances saisies à la main et importées par iCal, visibles du groupe seulement", async () => {
    await planning.ajouterVacances(A, groupId, { libelle: "Été", premiereNuit: addDays(debut, 100), derniereNuit: addDays(debut, 130) });
    const ics = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Toussaint\r\nDTSTART;VALUE=DATE:${addDays(debut, 50).replaceAll("-", "")}\r\nDTEND;VALUE=DATE:${addDays(debut, 59).replaceAll("-", "")}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    expect(await planning.importerVacancesIcal(B, groupId, ics)).toBe(1);
    const v = await planning.listVacances(B, groupId);
    expect(v.vacances.map((x) => x.libelle)).toEqual(["Toussaint", "Été"]);
    expect(v.vacances[0].nuits).toBe(9);
    const autre = await makeFamily();
    expect((await planning.listVacances(autre.parent, autre.groupId)).vacances).toHaveLength(0);
  });

  it("un parent avec deux groupes : le premier coparent ne voit rien du second", async () => {
    await famille.createAnotherGroup(A, {
      myName: "Ingrid",
      countryCode: "FR",
      timeZone: "Europe/Paris",
      children: ["Tom"],
      otherParent: { name: "Karim", locale: "fr" },
    });
    const p = await planning.getPlanning(B, groupId, debut, addDays(debut, 6));
    expect(JSON.stringify(p)).not.toMatch(/Tom|Karim/);
    const l = await planning.listDemandes(B, groupId);
    expect(JSON.stringify(l)).not.toMatch(/Tom|Karim/);
  });
});
