/**
 * Affiliation (parcours 11) : lien, rattachement, commission sur le hors taxes à l'unité près,
 * remboursement, passage à l'annuel, partage à deux, versements, contrôles, aucune donnée des familles.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as affiliation from "@/server/affiliation";
import * as abonnement from "@/server/abonnement";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { traiterEvenement } from "@/lib/abonnement";
import { ajouterPeriode, PaiementFactice } from "@/lib/paiement";
import { calculCommission, preparerVersements, REGLES, rendrePayables } from "@/lib/affiliation";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

const p = new PaiementFactice();
const JOUR = 86_400_000;
const avant = { f: process.env.DUONID_FONCTIONS_TEST, a: process.env.ADMIN_EMAILS, seuil: REGLES.seuilVersement.EUR };
const IBAN = "FR7630006000011234567890189";
let admin: SessionUser;
let X: SessionUser; // affilié
let code: string;
let affilieId: string;

async function residence(u: SessionUser) {
  await famille.setMyResidence(u, "FR", "Europe/Paris");
  return { ...u, countryCode: "FR", timeZone: "Europe/Paris" };
}
async function duo() {
  const emailB = uniqueEmail("coparent");
  const f = await makeFamily({ otherEmail: emailB, children: ["Tom"] });
  const B = await signIn(emailB);
  return { A: f.parent, B, groupId: f.groupId };
}
const finEssai = (groupId: string) => db.coparentGroup.update({ where: { id: groupId }, data: { essaiFin: new Date(Date.now() - 3600_000) } });
async function payer(u: SessionUser, groupId: string, formule: "FAMILLE_MENSUEL" | "PARENT_MENSUEL") {
  const id = (await abonnement.souscrire(u, groupId, formule)).split("/").pop()!;
  await abonnement.payerFactice(u, id);
  return db.abonnement.findUniqueOrThrow({ where: { id } });
}
async function renouveler(abonnementId: string, montant: number, taxe: number, n: number) {
  const a = await db.abonnement.findUniqueOrThrow({ where: { id: abonnementId } });
  const debut = a.finPeriode ?? new Date();
  const ref = `in_test_${abonnementId}_${n}`;
  await traiterEvenement(db, p, { id: `evt_${ref}`, type: "paye", abonnementId, fournisseurId: null, reference: ref, montant, taxe, devise: "EUR", debut, fin: ajouterPeriode(debut, "month") });
  return ref;
}
const commissions = () => db.commissionAffilie.findMany({ where: { affilieId }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  process.env.DUONID_FONCTIONS_TEST = "AFFILIATION";
  const emailAdmin = uniqueEmail("hamid");
  process.env.ADMIN_EMAILS = emailAdmin;
  admin = await signIn(emailAdmin);
  X = await residence(await signIn(uniqueEmail("createur")));
  await affiliation.candidater(
    X,
    { nomPublic: "Blog Parents", statutEntreprise: "micro_entreprise", site: "https://blog.example.test", titulaire: "Camille Martin", iban: IBAN, pasAvocatNiMediateur: true, conditions: true },
    "203.0.113.7",
  );
  const a = await db.affilie.findUniqueOrThrow({ where: { userId: X.id } });
  affilieId = a.id;
  code = a.code;
});
afterAll(() => {
  process.env.DUONID_FONCTIONS_TEST = avant.f;
  process.env.ADMIN_EMAILS = avant.a;
  REGLES.seuilVersement.EUR = avant.seuil;
});

describe("affiliation", () => {
  it("calcul arrondi à l'unité, sans unité perdue", () => {
    expect(calculCommission(583, 1500)).toBe(87); // 87,45
    expect(calculCommission(5417, 1500)).toBe(813); // 812,55
    expect(calculCommission(700, 1500)).toBe(105);
    expect(calculCommission(-583, 1500)).toBe(-87);
  });

  it("candidature : coordonnées chiffrées, validation manuelle, raison écrite pour un refus", async () => {
    const a = await db.affilie.findUniqueOrThrow({ where: { id: affilieId } });
    expect(a.statut).toBe("CANDIDAT");
    expect(a.paiementChiffre).not.toContain(IBAN);
    expect(a.paiementChiffre).not.toContain("Camille");
    await expect(affiliation.candidater(X, {}, null)).rejects.toMatchObject({ status: 400 });
    // IBAN invalide refusé.
    const Y = await residence(await signIn(uniqueEmail("autre")));
    await expect(
      affiliation.candidater(Y, { nomPublic: "Y", statutEntreprise: "societe", site: "https://y.test", titulaire: "Y Y", iban: "FR7630006000011234567890188", pasAvocatNiMediateur: true, conditions: true }, null),
    ).rejects.toMatchObject({ status: 400 });
    // Seul l'administrateur décide.
    await expect(affiliation.deciderAffilie(X, affilieId, "VALIDE", "")).rejects.toMatchObject({ status: 404 });
    await expect(affiliation.deciderAffilie(admin, affilieId, "REFUSE", "")).rejects.toMatchObject({ key: "erreurs.affiliation.raison" });
    await affiliation.deciderAffilie(admin, affilieId, "VALIDE", "");
    expect((await affiliation.getEspaceAffilie(X)).affilie?.statut).toBe("VALIDE");
  });

  it("parcours 11 : trois mois, remboursement du troisième, passage à l'annuel, commission juste à l'unité", async () => {
    const { A, groupId } = await duo();
    expect(await affiliation.visiterLienAffilie(code, "198.51.100.1", null)).toBe(`/connexion?aff=${code}`);
    await affiliation.noterVisiteAffilie(A, code, "198.51.100.1");
    await finEssai(groupId);
    const m = await payer(A, groupId, "FAMILLE_MENSUEL"); // 7 € (factice, sans taxe séparée) : 1,05 €
    await renouveler(m.id, 700, 117, 2); // 5,83 € HT : 0,87 €
    const r3 = await renouveler(m.id, 700, 117, 3); // 0,87 €, puis remboursé
    const rembourse = { id: `evt_refund_${r3}`, type: "rembourse" as const, reference: `re_${r3}`, paiementReference: r3, montant: 700, motif: "remboursement" as const };
    expect(await traiterEvenement(db, p, rembourse)).toBe(true);
    expect(await traiterEvenement(db, p, rembourse)).toBe(false); // reçu deux fois : un seul effet
    // Passage à l'annuel : 65 € dont 10,83 € de taxe, soit 54,17 € HT : 8,13 €.
    await abonnement.passerAnnuel(A, groupId, 6500);
    const annuel = await db.abonnement.findFirstOrThrow({ where: { groupId, formule: "FAMILLE_ANNUEL" } });
    const debut = annuel.debutPrevu ?? new Date();
    await traiterEvenement(db, p, { id: `evt_an_${annuel.id}`, type: "paye", abonnementId: annuel.id, fournisseurId: null, reference: `in_an_${annuel.id}`, montant: 6500, taxe: 1083, devise: "EUR", debut, fin: ajouterPeriode(debut, "year") });
    const c = await commissions();
    expect(c.map((x) => [x.baseHT, x.montant, x.statut])).toEqual([
      [700, 105, "EN_ATTENTE"],
      [583, 87, "EN_ATTENTE"],
      [583, 87, "ANNULEE"],
      [5417, 813, "EN_ATTENTE"],
    ]);
    const valides = c.filter((x) => x.statut !== "ANNULEE").reduce((n, x) => n + x.montant, 0);
    expect(valides).toBe(1005);
    // L'affilié ne voit aucune donnée de la famille.
    const espace = JSON.stringify(await affiliation.getEspaceAffilie(X));
    for (const secret of [A.email, "Ingrid", "Jordan", "Tom", groupId, A.id]) expect(espace).not.toContain(secret);
    expect(espace).toContain('"abonnesActifs":1');
  });

  it("partage à 3,50 € chacun : commission sur les deux paiements, au même affilié", async () => {
    const { A, B, groupId } = await duo();
    await affiliation.noterVisiteAffilie(A, code, null);
    await finEssai(groupId);
    await payer(A, groupId, "FAMILLE_MENSUEL");
    await abonnement.proposerPartage(A, groupId);
    const avantB = (await commissions()).length;
    await payer(B, groupId, "PARENT_MENSUEL");
    const c = await commissions();
    expect(c.length).toBe(avantB + 1);
    expect(c.at(-1)).toMatchObject({ baseHT: 350, montant: 53, affilieId }); // 52,5 arrondi
  });

  it("l'affilié par son propre lien : aucune commission", async () => {
    const f = await makeFamily({ children: ["Léo"] });
    // L'affilié crée sa propre famille avec son compte.
    const g = await famille.createAnotherGroup(X, { myName: "Camille", countryCode: "FR", timeZone: "Europe/Paris", children: ["Lou"], otherParent: { name: "Sam", email: null, phone: null, locale: "fr" } });
    if (g.status !== "cree") throw new Error("groupe");
    await affiliation.visiterLienAffilie(code, null, X);
    await finEssai(g.groupId);
    const n = (await commissions()).length;
    await payer(X, g.groupId, "FAMILLE_MENSUEL");
    expect((await commissions()).length).toBe(n);
    expect(await db.abonneAffilie.findUnique({ where: { userId: X.id } })).toBeNull();
    expect(f.groupId).toBeTruthy();
  });

  it("lien suivi plus de 30 jours avant le premier paiement : pas de rattachement", async () => {
    const { A, groupId } = await duo();
    await affiliation.noterVisiteAffilie(A, code, null);
    await db.visiteAffilie.update({ where: { userId: A.id }, data: { le: new Date(Date.now() - 31 * JOUR) } });
    await finEssai(groupId);
    await payer(A, groupId, "FAMILLE_MENSUEL");
    expect(await db.abonneAffilie.findUnique({ where: { userId: A.id } })).toBeNull();
  });

  it("même adresse IP que l'affilié : rattachement bloqué pour vérification manuelle", async () => {
    const { A, groupId } = await duo();
    await affiliation.noterVisiteAffilie(A, code, "203.0.113.7");
    await finEssai(groupId);
    const n = (await commissions()).length;
    await payer(A, groupId, "FAMILLE_MENSUEL");
    expect(await db.abonneAffilie.findUnique({ where: { userId: A.id } })).toMatchObject({ bloque: true, raison: "meme_ip" });
    expect((await commissions()).length).toBe(n);
    expect((await affiliation.listeAffiliesAdmin(admin)).bloques.length).toBeGreaterThan(0);
  });

  it("payable après 30 jours, versement à partir du seuil, remboursement après versement retiré du suivant", async () => {
    expect(await rendrePayables(db, new Date(Date.now() + 29 * JOUR))).toBe(0);
    expect(await rendrePayables(db, new Date(Date.now() + 31 * JOUR))).toBeGreaterThan(0);
    REGLES.seuilVersement.EUR = 100_000;
    expect(await preparerVersements(db, "2027-01")).toBe(0); // sous le seuil : reporté
    REGLES.seuilVersement.EUR = 500;
    await affiliation.preparerVersementsAdmin(admin, "2027-01");
    await affiliation.preparerVersementsAdmin(admin, "2027-01"); // rejouable
    const v = await db.versementAffilie.findFirstOrThrow({ where: { affilieId, mois: "2027-01" } });
    const attendu = (await db.commissionAffilie.aggregate({ where: { versementId: v.id }, _sum: { montant: true } }))._sum.montant;
    expect(v.montant).toBe(attendu);
    const csv = await affiliation.exportVersementsAdmin(admin);
    expect(csv).toContain(IBAN);
    await expect(affiliation.exportVersementsAdmin(X)).rejects.toMatchObject({ status: 404 });
    await affiliation.marquerVersementPayeAdmin(admin, v.id, "VIR-2027-01");
    expect(await db.commissionAffilie.count({ where: { versementId: v.id, statut: { not: "VERSEE" } } })).toBe(0);
    // Remboursement d'un paiement dont la commission est déjà versée : ligne négative pour le prochain versement.
    const versee = await db.commissionAffilie.findFirstOrThrow({ where: { versementId: v.id, montant: { gt: 0 } } });
    const pa = await db.paiementAbonnement.findUniqueOrThrow({ where: { id: versee.paiementId } });
    await traiterEvenement(db, p, { id: `evt_re2_${pa.id}`, type: "rembourse", reference: `re2_${pa.id}`, paiementReference: pa.reference, montant: pa.montant, motif: "contestation" });
    expect(await db.commissionAffilie.findFirstOrThrow({ where: { correctionDe: versee.id } })).toMatchObject({ montant: -versee.montant, statut: "PAYABLE" });
  });

  it("suspension : commissions non versées annulées, avec une raison écrite", async () => {
    await affiliation.deciderAffilie(admin, affilieId, "SUSPENDU", "Publicité sur le nom de l'application");
    expect(await db.commissionAffilie.count({ where: { affilieId, statut: { in: ["EN_ATTENTE", "PAYABLE"] } } })).toBe(0);
    expect((await affiliation.getEspaceAffilie(X)).affilie).toMatchObject({ statut: "SUSPENDU", raison: "Publicité sur le nom de l'application" });
  });

  it("interrupteur fermé : aucune candidature ni commission", async () => {
    process.env.DUONID_FONCTIONS_TEST = "";
    const Z = await residence(await signIn(uniqueEmail("z")));
    await expect(affiliation.candidater(Z, {}, null)).rejects.toMatchObject({ status: 404 });
    expect(await affiliation.visiterLienAffilie(code, null, null)).toBe("/connexion");
    process.env.DUONID_FONCTIONS_TEST = "AFFILIATION";
  });
});
