/**
 * Tests d'accès interdit : pour chaque fonction serveur qui touche une famille,
 * une personne étrangère, un proche (pour ce qui est réservé aux parents)
 * et un visiteur non connecté sont refusés, sans révéler l'existence de la ressource.
 * Le dernier test échoue si une nouvelle fonction est ajoutée sans test ici.
 */
import { beforeAll, describe, expect, it } from "vitest";
import * as famille from "@/server/famille";
import * as auth from "@/server/auth";
import * as planning from "@/server/planning";
import * as liens from "@/server/liens";
import { addDays, civilDateInZone } from "@/lib/dates";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let ctx: {
  parent: SessionUser;
  stranger: SessionUser;
  proche: SessionUser;
  groupId: string;
  childId: string;
  otherParentId: string;
  procheMemberId: string;
  demandeId: string;
  dans10: string;
};

beforeAll(async () => {
  const { parent, groupId } = await makeFamily();
  const stranger = await signIn(uniqueEmail("etranger"));
  await makeFamily(); // une autre famille existe, sans lien
  const procheEmail = uniqueEmail("proche");
  const procheMemberId = await famille.inviteProche(parent, groupId, { name: "Papi", relation: "Grand-père", email: procheEmail });
  const proche = await signIn(procheEmail);
  const view = await famille.getFamilyView(parent);
  const dans10 = addDays(civilDateInZone(new Date(), "Europe/Paris"), 10);
  const parentA = view.groups[0].otherParent!.memberId;
  const { id: demandeId } = await planning.proposerRythme(parent, groupId, { type: "semaine", debut: dans10, parentAId: parentA });
  ctx = {
    demandeId,
    dans10,
    parent,
    stranger,
    proche,
    groupId,
    childId: view.groups[0].children[0].id,
    otherParentId: view.groups[0].otherParent!.memberId,
    procheMemberId,
  };
});

type Call = (actor: SessionUser | null) => Promise<unknown>;

/** Fonctions sur une ressource de famille : [nom, appel, les proches sont-ils refusés ?] */
const GUARDED: Record<string, { call: Call; procheDenied: boolean }> = {
  suiviDemandes: { call: (a) => liens.suiviDemandes(a, ctx.groupId), procheDenied: true },
  marquerPartage: { call: (a) => liens.marquerPartage(a, ctx.demandeId), procheDenied: true },
  getPlanning: { call: (a) => planning.getPlanning(a, ctx.groupId, ctx.dans10, addDays(ctx.dans10, 6)), procheDenied: false },
  getCeSoir: { call: (a) => planning.getCeSoir(a, ctx.groupId), procheDenied: false },
  listVacances: { call: (a) => planning.listVacances(a, ctx.groupId), procheDenied: false },
  listDemandes: { call: (a) => planning.listDemandes(a, ctx.groupId), procheDenied: true },
  proposerRythme: {
    call: (a) => planning.proposerRythme(a, ctx.groupId, { type: "semaine", debut: ctx.dans10, parentAId: "x" }),
    procheDenied: true,
  },
  proposerEchange: { call: (a) => planning.proposerEchange(a, ctx.groupId, ctx.dans10), procheDenied: true },
  proposerPeriode: {
    call: (a) =>
      planning.proposerPeriode(a, ctx.groupId, { premiereNuit: ctx.dans10, derniereNuit: ctx.dans10, mode: "entiere", parentId: "x" }),
    procheDenied: true,
  },
  repondreDemande: { call: (a) => planning.repondreDemande(a, ctx.demandeId, true), procheDenied: true },
  annulerDemande: { call: (a) => planning.annulerDemande(a, ctx.demandeId), procheDenied: true },
  relancerDemande: { call: (a) => planning.relancerDemande(a, ctx.demandeId), procheDenied: true },
  setRegionScolaire: { call: (a) => planning.setRegionScolaire(a, ctx.groupId, "C"), procheDenied: true },
  ajouterVacances: {
    call: (a) => planning.ajouterVacances(a, ctx.groupId, { libelle: "X", premiereNuit: ctx.dans10, derniereNuit: ctx.dans10 }),
    procheDenied: true,
  },
  importerVacancesIcal: { call: (a) => planning.importerVacancesIcal(a, ctx.groupId, ""), procheDenied: true },
  addChild: { call: (a) => famille.addChild(a, ctx.groupId, "Intrus"), procheDenied: true },
  renameChild: { call: (a) => famille.renameChild(a, ctx.childId, "Intrus"), procheDenied: true },
  archiveChild: { call: (a) => famille.archiveChild(a, ctx.childId), procheDenied: true },
  renameOtherParent: { call: (a) => famille.renameOtherParent(a, ctx.otherParentId, "Intrus"), procheDenied: true },
  updateOtherParentContact: {
    call: (a) => famille.updateOtherParentContact(a, ctx.otherParentId, { email: "x@example.test" }),
    procheDenied: true,
  },
  inviteProche: {
    call: (a) => famille.inviteProche(a, ctx.groupId, { name: "X", relation: "X", email: "x@example.test" }),
    procheDenied: true,
  },
  removeProche: { call: (a) => famille.removeProche(a, ctx.procheMemberId), procheDenied: true },
  getGroupPlanningHeader: { call: (a) => famille.getGroupPlanningHeader(a, ctx.groupId), procheDenied: false },
  revokeSession: { call: (a) => auth.revokeSession(a, (ctx.parent as SessionUser).sessionId), procheDenied: true },
};

/** Fonctions qui n'agissent que sur la personne elle-même (aucun identifiant de ressource en entrée). */
const SELF_ONLY = new Set([
  "setMesCouleurs",
  "getMesCouleurs",
  "createFamily",
  "createAnotherGroup",
  "getFamilyView",
  "setMyName",
  "setMyLocale",
  "setMyResidence",
  "listSessions",
  "revokeOtherSessions",
]);
/** Fonctions publiques par nature (avant connexion) ou utilitaires sans donnée. */
const PUBLIC = new Set([
  // Réponses par lien : l'accès est donné par le jeton, puis par l'e-mail vérifié (tests dans liens.test.ts).
  "ouvrirLien",
  "marquerVu",
  "demanderCodeLien",
  "verifierCodeLien",
  "repondreParLien",
  "arreterEmails",
  "jetonArretValide",
  "joinWaitlist",
  "requestLoginCode",
  "verifyLoginCode",
  "getSessionUser",
  "normalizeEmail",
]);

describe("accès interdit", () => {
  for (const [name, { call, procheDenied }] of Object.entries(GUARDED)) {
    it(`${name} : une personne étrangère reçoit « introuvable »`, async () => {
      await expect(call(ctx.stranger)).rejects.toMatchObject({ status: 404 });
    });
    it(`${name} : un visiteur non connecté est refusé`, async () => {
      await expect(call(null)).rejects.toMatchObject({ status: 401 });
    });
    if (procheDenied) {
      it(`${name} : un proche est refusé`, async () => {
        await expect(call(ctx.proche)).rejects.toMatchObject({ status: 404 });
      });
    } else {
      it(`${name} : un proche est autorisé`, async () => {
        await expect(call(ctx.proche)).resolves.toBeDefined();
      });
    }
  }

  it("les fonctions personnelles refusent un visiteur non connecté", async () => {
    await expect(famille.getFamilyView(null)).rejects.toMatchObject({ status: 401 });
    await expect(famille.setMyName(null, "X")).rejects.toMatchObject({ status: 401 });
    await expect(famille.setMyLocale(null, "en")).rejects.toMatchObject({ status: 401 });
    await expect(famille.setMyResidence(null, "FR", "Europe/Paris")).rejects.toMatchObject({ status: 401 });
    await expect(
      famille.createFamily(null, {
        myName: "X",
        countryCode: "FR",
        timeZone: "Europe/Paris",
        children: ["Y"],
        otherParent: { name: "Z", locale: "fr" },
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("une réponse « introuvable » est identique pour une ressource inexistante", async () => {
    await expect(famille.addChild(ctx.stranger, "inexistant", "X")).rejects.toMatchObject({ status: 404, key: "erreurs.introuvable" });
    await expect(famille.addChild(ctx.stranger, ctx.groupId, "X")).rejects.toMatchObject({ status: 404, key: "erreurs.introuvable" });
  });

  it("chaque fonction serveur exportée a son test d'accès", () => {
    const exported = [...Object.entries(famille), ...Object.entries(auth), ...Object.entries(planning), ...Object.entries(liens)]
      .filter(([, v]) => typeof v === "function")
      .map(([k]) => k);
    const missing = exported.filter((k) => !(k in GUARDED) && !SELF_ONLY.has(k) && !PUBLIC.has(k));
    expect(missing).toEqual([]);
  });
});
