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
import * as enfants from "@/server/enfants";
import * as argent from "@/server/argent";
import * as releve from "@/server/releve";
import * as abonnement from "@/server/abonnement";
import * as position from "@/server/position";
import * as assistant from "@/server/assistant";
import * as documents from "@/server/documents";
import * as affiliation from "@/server/affiliation";
import * as paiementParents from "@/server/paiement-parents";
import * as agenda from "@/server/agenda";
import * as push from "@/server/push";
import * as newsletter from "@/server/newsletter";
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
  activiteId: string;
  devoirId: string;
  messageId: string;
  depenseId: string;
  remboursementId: string;
  ticket: string;
  abonnementId: string;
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
  const activiteId = await enfants.ajouterActivite(parent, groupId, { titre: "Judo", date: dans10, hebdo: true });
  const devoirId = await enfants.ajouterDevoir(parent, groupId, { childId: view.groups[0].children[0].id, texte: "Lire", pourLe: dans10 });
  const { db } = await import("@/server/db");
  const messageId = (await db.message.findFirstOrThrow({ where: { groupId } })).id;
  const depenseId = await argent.ajouterDepense(parent, groupId, {
    libelle: "Cantine",
    montant: "62,40",
    devise: "EUR",
    partAutreBp: 5000,
    date: civilDateInZone(new Date(), "Europe/Paris"),
    mensuelle: false,
  });
  const remboursementId = await argent.noterRemboursement(parent, groupId, { montant: "5", date: civilDateInZone(new Date(), "Europe/Paris") });
  const abonnementId = (await abonnement.souscrire(parent, groupId, "FAMILLE_MENSUEL")).split("/").pop()!;
  ctx = {
    abonnementId,
    depenseId,
    remboursementId,
    ticket: argent.lienTicket(depenseId, parent.sessionId),
    activiteId,
    devoirId,
    messageId,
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
  getPaiementParents: { call: (a) => paiementParents.getPaiementParents(a, ctx.groupId), procheDenied: true },
  ouvrirCompteReception: { call: (a) => paiementParents.ouvrirCompteReception(a, ctx.groupId), procheDenied: true },
  payerSolde: { call: (a) => paiementParents.payerSolde(a, ctx.groupId, 1), procheDenied: true },
  confirmerPaiementFactice: { call: (a) => paiementParents.confirmerPaiementFactice(a, "pp-inconnu"), procheDenied: true },
  // Administration : réservée aux adresses de ADMIN_EMAILS.
  listeAffiliesAdmin: { call: (a) => affiliation.listeAffiliesAdmin(a), procheDenied: true },
  deciderAffilie: { call: (a) => affiliation.deciderAffilie(a, "x", "VALIDE", ""), procheDenied: true },
  deciderRattachement: { call: (a) => affiliation.deciderRattachement(a, "x", true), procheDenied: true },
  preparerVersementsAdmin: { call: (a) => affiliation.preparerVersementsAdmin(a, "2027-01"), procheDenied: true },
  exportVersementsAdmin: { call: (a) => affiliation.exportVersementsAdmin(a), procheDenied: true },
  marquerVersementPayeAdmin: { call: (a) => affiliation.marquerVersementPayeAdmin(a, "x", "r"), procheDenied: true },
  listDocuments: { call: (a) => documents.listDocuments(a, ctx.groupId), procheDenied: true },
  getDocument: { call: (a) => documents.getDocument(a, "doc-inconnu"), procheDenied: true },
  lireDocument: { call: (a) => documents.lireDocument(a, "doc-inconnu", "voir", "0", "x"), procheDenied: true },
  telechargerDossier: { call: (a) => documents.telechargerDossier(a, ctx.groupId, "0", "x"), procheDenied: true },
  ajouterDocument: { call: (a) => documents.ajouterDocument(a, ctx.groupId, {}, []), procheDenied: true },
  modifierDocument: { call: (a) => documents.modifierDocument(a, "doc-inconnu", {}), procheDenied: true },
  changerVisibilite: { call: (a) => documents.changerVisibilite(a, "doc-inconnu", "PARTAGE"), procheDenied: true },
  supprimerDocument: { call: (a) => documents.supprimerDocument(a, "doc-inconnu"), procheDenied: true },
  restaurerDocument: { call: (a) => documents.restaurerDocument(a, "doc-inconnu"), procheDenied: true },
  demanderDocument: { call: (a) => documents.demanderDocument(a, ctx.groupId, { type: "cni" }), procheDenied: true },
  partagerHorsFamille: { call: (a) => documents.partagerHorsFamille(a, "doc-inconnu", {}), procheDenied: true },
  annulerLienDocument: { call: (a) => documents.annulerLienDocument(a, "lien-inconnu"), procheDenied: true },
  getAssistant: { call: (a) => assistant.getAssistant(a, ctx.groupId), procheDenied: true },
  poserQuestion: { call: (a) => assistant.poserQuestion(a, ctx.groupId, "Bonjour"), procheDenied: true },
  effacerConversation: { call: (a) => assistant.effacerConversation(a, ctx.groupId), procheDenied: true },
  partagerPosition: { call: (a) => position.partagerPosition(a, ctx.groupId, { lat: 1, lng: 1, precision: 1 }), procheDenied: true },
  arreterPosition: { call: (a) => position.arreterPosition(a, ctx.groupId), procheDenied: true },
  getPositions: { call: (a) => position.getPositions(a, ctx.groupId), procheDenied: true },
  getAbonnement: { call: (a) => abonnement.getAbonnement(a, ctx.groupId), procheDenied: true },
  souscrire: { call: (a) => abonnement.souscrire(a, ctx.groupId, "FAMILLE_MENSUEL"), procheDenied: true },
  payerFactice: { call: (a) => abonnement.payerFactice(a, ctx.abonnementId), procheDenied: true },
  proposerPartage: { call: (a) => abonnement.proposerPartage(a, ctx.groupId), procheDenied: true },
  apercuAnnuel: { call: (a) => abonnement.apercuAnnuel(a, ctx.groupId), procheDenied: true },
  passerAnnuel: { call: (a) => abonnement.passerAnnuel(a, ctx.groupId, 6500), procheDenied: true },
  reprendreFamille: { call: (a) => abonnement.reprendreFamille(a, ctx.groupId), procheDenied: true },
  arreterAbonnement: { call: (a) => abonnement.arreterAbonnement(a, ctx.groupId), procheDenied: true },
  reprendreAbonnement: { call: (a) => abonnement.reprendreAbonnement(a, ctx.groupId), procheDenied: true },
  portailClient: { call: (a) => abonnement.portailClient(a, ctx.groupId), procheDenied: true },
  getArgent: { call: (a) => argent.getArgent(a, ctx.groupId), procheDenied: true },
  ajouterDepense: {
    call: (a) => argent.ajouterDepense(a, ctx.groupId, { libelle: "X", montant: "1", devise: "EUR", partAutreBp: 5000, date: "2026-01-05", mensuelle: false }),
    procheDenied: true,
  },
  repondreDepense: { call: (a) => argent.repondreDepense(a, ctx.depenseId, true), procheDenied: true },
  annulerDepense: { call: (a) => argent.annulerDepense(a, ctx.depenseId), procheDenied: true },
  arreterMensuelle: { call: (a) => argent.arreterMensuelle(a, ctx.depenseId), procheDenied: true },
  noterRemboursement: { call: (a) => argent.noterRemboursement(a, ctx.groupId, { montant: "1", date: "2026-01-05" }), procheDenied: true },
  confirmerRemboursement: { call: (a) => argent.confirmerRemboursement(a, ctx.remboursementId, true), procheDenied: true },
  lireTicket: {
    call: (a) => {
      const u = new URL(ctx.ticket, "http://x");
      return argent.lireTicket(a, ctx.depenseId, u.searchParams.get("e")!, u.searchParams.get("s")!);
    },
    procheDenied: true,
  },
  creerReleve: { call: (a) => releve.creerReleve(a, ctx.groupId, "depenses", "2026-01-01", "2026-01-31"), procheDenied: true },
  getEnfants: { call: (a) => enfants.getEnfants(a, ctx.groupId), procheDenied: false },
  ajouterActivite: { call: (a) => enfants.ajouterActivite(a, ctx.groupId, { titre: "X", date: ctx.dans10, hebdo: false }), procheDenied: true },
  retirerActivite: { call: (a) => enfants.retirerActivite(a, ctx.activiteId), procheDenied: true },
  ajouterDevoir: { call: (a) => enfants.ajouterDevoir(a, ctx.groupId, { childId: ctx.childId, texte: "X", pourLe: ctx.dans10 }), procheDenied: true },
  cocherDevoir: { call: (a) => enfants.cocherDevoir(a, ctx.devoirId, true), procheDenied: true },
  setInfoEnfant: { call: (a) => enfants.setInfoEnfant(a, ctx.childId, "ecole", "X"), procheDenied: true },
  envoyerCarnet: { call: (a) => enfants.envoyerCarnet(a, ctx.groupId, { sac: ["X"], nouvelles: "" }), procheDenied: true },
  bienArrives: { call: (a) => enfants.bienArrives(a, ctx.groupId), procheDenied: true },
  demanderNouvelles: { call: (a) => enfants.demanderNouvelles(a, ctx.groupId), procheDenied: true },
  marquerMessageLu: { call: (a) => enfants.marquerMessageLu(a, ctx.messageId), procheDenied: true },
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
  creerLienAgenda: { call: (a) => agenda.creerLienAgenda(a, ctx.groupId), procheDenied: true },
  revoquerLienAgenda: { call: (a) => agenda.revoquerLienAgenda(a, ctx.groupId), procheDenied: true },
  etatLienAgenda: { call: (a) => agenda.etatLienAgenda(a, ctx.groupId), procheDenied: true },
};

/** Fonctions qui n'agissent que sur la personne elle-même (aucun identifiant de ressource en entrée). */
const SELF_ONLY = new Set([
  // Newsletter : chacun ne gère que sa propre inscription (tests dans newsletter.test.ts).
  "getMaNewsletter",
  "setMaNewsletter",
  // Notifications : chaque utilisateur ne gère que ses appareils (tests dans installation.test.ts).
  "abonnerPush",
  "desabonnerPush",
  "nombreAppareilsPush",
  "actualiserCompteReception",
  "candidater",
  "getEspaceAffilie",
  "releveAffilie",
  "noterVisiteAffilie",
  "documentsVerifies",
  "demanderCodeDocuments",
  "verifierCodeDocuments",
  "consentirIA",
  "envoyerTicket",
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
  // Remplacement du fournisseur, pour les tests seulement.
  "setNewsletter",
  // Agenda : l'accès est donné par le jeton haché et révocable (tests dans installation.test.ts).
  "agendaIcs",
  "getPush",
  "clePubliquePush",
  // Webhook Connect : signature du fournisseur vérifiée avant (tests dans paiement-parents.test.ts).
  "traiterEvenementConnect",
  "getPaiementParentsFournisseur",
  "setPaiementParents",
  // Lien d'affilié : compte un clic, sans donnée ; IBAN : calcul pur ; estAdmin : lecture de la configuration.
  "visiterLienAffilie",
  "ibanValide",
  "estAdmin",
  // Lien hors famille : jeton puis code (tests dans documents.test.ts). Liens signés : fabriques sans donnée.
  "etatLienExterne",
  "ouvrirLienExterne",
  "lienDocument",
  "lienDossier",
  "setAntivirus",
  "setAssistantIA",
  "plafondMensuel",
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
  // Fabrique un lien signé ; la lecture du ticket (lireTicket) est testée ci-dessus.
  "lienTicket",
  // Fournisseur de paiement configuré (aucune donnée).
  "getPaiement",
  "positionValide",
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
    const exported = [...Object.entries(famille), ...Object.entries(auth), ...Object.entries(planning), ...Object.entries(liens), ...Object.entries(enfants), ...Object.entries(argent), ...Object.entries(releve), ...Object.entries(abonnement), ...Object.entries(position), ...Object.entries(assistant), ...Object.entries(documents), ...Object.entries(affiliation), ...Object.entries(paiementParents), ...Object.entries(agenda), ...Object.entries(push), ...Object.entries(newsletter)]
      .filter(([, v]) => typeof v === "function")
      .map(([k]) => k);
    const missing = exported.filter((k) => !(k in GUARDED) && !SELF_ONLY.has(k) && !PUBLIC.has(k));
    expect(missing).toEqual([]);
  });
});
