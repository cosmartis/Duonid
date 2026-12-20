/** Abonnement : essai, lecture seule, mensuel, annuel, partage, arrêt, préavis, webhooks (version factice et Stripe signé). */
import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import * as abonnement from "@/server/abonnement";
import * as argent from "@/server/argent";
import { creerReleve } from "@/server/releve";
import { db } from "@/server/db";
import { appliquerEcheances, envoyerPreavis, traiterEvenement } from "@/lib/abonnement";
import { ajouterPeriode, PaiementFactice, PaiementStripe } from "@/lib/paiement";
import { civilDateInZone } from "@/lib/dates";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

const p = new PaiementFactice();
const HEURE = 3600_000;
const aujourdhui = () => civilDateInZone(new Date(), "Europe/Paris");

async function duo() {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB, children: ["Julian"] });
  const B = await signIn(emailB);
  const idOf = async (u: SessionUser) => (await db.groupMember.findFirstOrThrow({ where: { groupId: f.groupId, userId: u.id } })).id;
  return { A: f.parent, B, groupId: f.groupId, idA: await idOf(f.parent), idB: await idOf(B) };
}
const finEssai = (groupId: string) => db.coparentGroup.update({ where: { id: groupId }, data: { essaiFin: new Date(Date.now() - HEURE) } });
async function payer(u: SessionUser, groupId: string, formule: "FAMILLE_MENSUEL" | "PARENT_MENSUEL" | "FAMILLE_ANNUEL") {
  const url = await abonnement.souscrire(u, groupId, formule);
  const id = url.split("/").pop()!;
  await abonnement.payerFactice(u, id);
  return db.abonnement.findUniqueOrThrow({ where: { id } });
}
const paiements = (abonnementId: string) => db.paiementAbonnement.findMany({ where: { abonnementId }, orderBy: { createdAt: "asc" } });

describe("essai et lecture seule", () => {
  it("une nouvelle famille a 7 jours d'essai sans carte, aux prix du pays", async () => {
    const { A, groupId } = await duo();
    const v = await abonnement.getAbonnement(A, groupId);
    expect(v.etat).toBe("essai");
    const jours = (new Date(v.essaiFin!).getTime() - Date.now()) / 86_400_000;
    expect(jours).toBeGreaterThan(6.9);
    expect(jours).toBeLessThanOrEqual(7);
    expect(v.prix).toMatchObject({ devise: "EUR", mensuelFamille: 700, mensuelParent: 350, annuelFamille: 6500, comparaison: { annuel: 6500, douzeMois: 8400 } });
  });

  it("après l'essai : lecture et export pour les deux, plus de création ni de réponse", async () => {
    const { A, B, groupId } = await duo();
    const dep = await argent.ajouterDepense(A, groupId, { libelle: "Cantine", montant: "10", devise: "EUR", partAutreBp: 5000, date: aujourdhui(), mensuelle: false });
    await finEssai(groupId);
    expect((await abonnement.getAbonnement(B, groupId)).etat).toBe("lecture");
    await expect(argent.ajouterDepense(A, groupId, { libelle: "X", montant: "1", devise: "EUR", partAutreBp: 5000, date: aujourdhui(), mensuelle: false })).rejects.toMatchObject({
      status: 403,
      key: "erreurs.lectureSeule",
    });
    await expect(argent.repondreDepense(B, dep, true)).rejects.toMatchObject({ key: "erreurs.lectureSeule" });
    // Lecture, export et annulation restent possibles.
    await expect(argent.getArgent(B, groupId)).resolves.toBeDefined();
    await expect(creerReleve(B, groupId, "depenses", aujourdhui(), aujourdhui())).resolves.toBeDefined();
    await argent.annulerDepense(A, dep);
    // L'un des deux s'abonne : tout revient.
    const a = await payer(B, groupId, "FAMILLE_MENSUEL");
    expect(a.statut).toBe("ACTIF");
    expect((await paiements(a.id)).map((x) => x.montant)).toEqual([700]);
    expect((await abonnement.getAbonnement(A, groupId)).etat).toBe("abonne");
    await expect(argent.ajouterDepense(A, groupId, { libelle: "Y", montant: "1", devise: "EUR", partAutreBp: 5000, date: aujourdhui(), mensuelle: false })).resolves.toBeDefined();
    // L'autre parent voit qui paie, sans rien payer.
    const vueA = await abonnement.getAbonnement(A, groupId);
    expect(vueA.mien).toBeNull();
    expect(vueA.sien).toMatchObject({ formule: "FAMILLE_MENSUEL", montant: 700 });
    await expect(abonnement.souscrire(A, groupId, "FAMILLE_MENSUEL")).rejects.toMatchObject({ key: "erreurs.dejaCouvert" });
  });

  it("souscrire pendant l'essai : rien n'est prélevé avant la fin de l'essai, puis un seul paiement par mois", async () => {
    const { A, groupId } = await duo();
    const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
    const a = await payer(A, groupId, "FAMILLE_MENSUEL");
    expect(a.finPeriode?.getTime()).toBe(g.essaiFin!.getTime());
    expect((await paiements(a.id)).map((x) => x.montant)).toEqual([0]);
    const apres = new Date(g.essaiFin!.getTime() + HEURE);
    expect(await appliquerEcheances(db, p, apres, groupId)).toBe(1);
    expect(await appliquerEcheances(db, p, apres, groupId)).toBe(0);
    const b = await db.abonnement.findUniqueOrThrow({ where: { id: a.id } });
    expect(b.finPeriode?.getTime()).toBe(ajouterPeriode(g.essaiFin!, "month").getTime());
    expect((await paiements(a.id)).map((x) => x.montant)).toEqual([0, 700]);
  });
});

describe("partage à 3,50 € chacun", () => {
  it("proposé, accepté, puis arrêté par l'un : jamais de hausse sans accord", async () => {
    const { A, B, groupId, idA } = await duo();
    await finEssai(groupId);
    const famille = await payer(A, groupId, "FAMILLE_MENSUEL");
    await expect(abonnement.souscrire(B, groupId, "PARENT_MENSUEL")).rejects.toMatchObject({ key: "erreurs.partageNonPropose" });
    await abonnement.proposerPartage(A, groupId);
    const msg = await db.message.findFirstOrThrow({ where: { groupId, type: "abonnement" } });
    expect(msg.payload).toMatchObject({ cas: "propose", montant: 350 });
    expect((await abonnement.getAbonnement(B, groupId)).sien).toMatchObject({ partagePropose: true });

    const moitieB = await payer(B, groupId, "PARENT_MENSUEL");
    expect((await paiements(moitieB.id)).map((x) => x.montant)).toEqual([350]);
    // La formule famille de A passe à 3,50 € à sa prochaine échéance, sans double paiement.
    const programme = await db.abonnement.findFirstOrThrow({ where: { groupId, memberId: idA, statut: "PROGRAMME" } });
    expect(programme).toMatchObject({ formule: "PARENT_MENSUEL", montant: 350, debutPrevu: famille.finPeriode });
    expect((await db.abonnement.findUniqueOrThrow({ where: { id: famille.id } })).arretFinPeriode).toBe(true);
    await expect(abonnement.apercuAnnuel(B, groupId)).rejects.toMatchObject({ key: "erreurs.arreterPartageAvant" });

    await appliquerEcheances(db, p, new Date(famille.finPeriode!.getTime() + HEURE), groupId);
    expect((await db.abonnement.findUniqueOrThrow({ where: { id: famille.id } })).statut).toBe("TERMINE");
    expect((await paiements(programme.id)).map((x) => x.montant)).toEqual([350]);
    expect((await abonnement.getAbonnement(A, groupId)).etat).toBe("abonne");

    // B arrête le partage : A est prévenu, son prélèvement n'augmente pas.
    await abonnement.arreterAbonnement(B, groupId);
    const messages = (await db.message.findMany({ where: { groupId, type: "abonnement" } })).map((m) => m.payload as { cas: string });
    expect(messages.find((m) => m.cas === "arrete")).toMatchObject({ cas: "arrete", montant: 700 });
    expect(messages.find((m) => m.cas === "moitie")).toMatchObject({ montant: 350 });
    const finB = (await db.abonnement.findUniqueOrThrow({ where: { id: moitieB.id } })).finPeriode!;
    await appliquerEcheances(db, p, new Date(finB.getTime() + HEURE), groupId);
    const aA = await db.abonnement.findUniqueOrThrow({ where: { id: programme.id } });
    expect(aA).toMatchObject({ statut: "ACTIF", montant: 350, arretFinPeriode: true });
    const tous = await db.paiementAbonnement.findMany({ where: { abonnement: { memberId: idA, groupId } } });
    expect(Math.max(...tous.map((x) => x.montant))).toBe(700);
    expect(tous.filter((x) => x.montant > 350)).toHaveLength(1);
  });

  it("après l'arrêt du partage, continuer seul à 7 € avec son accord", async () => {
    const { A, B, groupId, idB } = await duo();
    await finEssai(groupId);
    await payer(A, groupId, "FAMILLE_MENSUEL");
    await abonnement.proposerPartage(A, groupId);
    const moitieB = await payer(B, groupId, "PARENT_MENSUEL");
    await abonnement.arreterAbonnement(A, groupId); // A arrête tout, y compris sa moitié programmée
    await abonnement.reprendreFamille(B, groupId);
    const prog = await db.abonnement.findFirstOrThrow({ where: { groupId, memberId: idB, statut: "PROGRAMME" } });
    expect(prog).toMatchObject({ formule: "FAMILLE_MENSUEL", montant: 700, debutPrevu: moitieB.finPeriode });
    await appliquerEcheances(db, p, new Date(moitieB.finPeriode!.getTime() + HEURE), groupId);
    expect((await db.abonnement.findUniqueOrThrow({ where: { id: prog.id } })).statut).toBe("ACTIF");
    expect(await abonnement.getAbonnement(B, groupId).then((v) => v.mien?.formule)).toBe("FAMILLE_MENSUEL");
  });
});

describe("annuel et résiliation", () => {
  it("passage à l'annuel : montant exact affiché, commence à la fin du mois payé", async () => {
    const { A, groupId } = await duo();
    await finEssai(groupId);
    const mensuel = await payer(A, groupId, "FAMILLE_MENSUEL");
    const ap = await abonnement.apercuAnnuel(A, groupId);
    expect(ap).toMatchObject({ montant: 6500, devise: "EUR", le: mensuel.finPeriode });
    await expect(abonnement.passerAnnuel(A, groupId, 5900)).rejects.toMatchObject({ key: "erreurs.montantChange" });
    await abonnement.passerAnnuel(A, groupId, 6500);
    await appliquerEcheances(db, p, new Date(mensuel.finPeriode!.getTime() + HEURE), groupId);
    const annuel = await db.abonnement.findFirstOrThrow({ where: { groupId, formule: "FAMILLE_ANNUEL" } });
    expect(annuel.statut).toBe("ACTIF");
    expect(annuel.finPeriode?.getTime()).toBe(ajouterPeriode(mensuel.finPeriode!, "year").getTime());
    expect((await paiements(annuel.id)).map((x) => x.montant)).toEqual([6500]);
    expect((await paiements(mensuel.id)).map((x) => x.montant)).toEqual([700]);
  });

  it("e-mail avant le renouvellement annuel, dans la fenêtre légale, une seule fois", async () => {
    const { A, groupId } = await duo();
    await finEssai(groupId);
    const a = await payer(A, groupId, "FAMILLE_ANNUEL");
    const envoyes: { montant: number; le: Date }[] = [];
    const envoyer = async (v: { montant: number; le: Date }) => void envoyes.push(v);
    const delais = () => ({ min: 30, max: 90 });
    const fin = a.finPeriode!;
    expect(await envoyerPreavis(db, envoyer, delais, new Date(fin.getTime() - 100 * 86_400_000), groupId)).toBe(0);
    expect(await envoyerPreavis(db, envoyer, delais, new Date(fin.getTime() - 59 * 86_400_000), groupId)).toBe(1);
    expect(await envoyerPreavis(db, envoyer, delais, new Date(fin.getTime() - 40 * 86_400_000), groupId)).toBe(0);
    expect(envoyes[0]).toMatchObject({ montant: 6500, le: fin });
  });

  it("résiliation en ligne : tout reste jusqu'à la fin, puis lecture seule ; reprise possible avant", async () => {
    const { A, B, groupId } = await duo();
    await finEssai(groupId);
    const a = await payer(A, groupId, "FAMILLE_MENSUEL");
    await abonnement.arreterAbonnement(A, groupId);
    expect((await abonnement.getAbonnement(A, groupId)).mien).toMatchObject({ arret: true });
    await abonnement.reprendreAbonnement(A, groupId);
    expect((await abonnement.getAbonnement(A, groupId)).mien).toMatchObject({ arret: false });
    await abonnement.arreterAbonnement(A, groupId);
    expect((await abonnement.getAbonnement(B, groupId)).etat).toBe("abonne");
    await appliquerEcheances(db, p, new Date(a.finPeriode!.getTime() + HEURE), groupId);
    expect((await db.abonnement.findUniqueOrThrow({ where: { id: a.id } })).statut).toBe("TERMINE");
    expect((await abonnement.getAbonnement(B, groupId)).etat).toBe("lecture");
    await expect(argent.getArgent(B, groupId)).resolves.toBeDefined();
  });
});

describe("webhooks", () => {
  it("un événement reçu deux fois n'a qu'un effet", async () => {
    const { A, groupId } = await duo();
    await finEssai(groupId);
    const a = await payer(A, groupId, "FAMILLE_MENSUEL");
    const e = { id: `evt_${a.id}`, type: "paye" as const, abonnementId: a.id, fournisseurId: null, reference: `in_${a.id}`, montant: 700, taxe: 0, devise: "EUR", debut: a.finPeriode!, fin: ajouterPeriode(a.finPeriode!, "month") };
    const [r1, r2] = await Promise.allSettled([traiterEvenement(db, p, e), traiterEvenement(db, p, e)]);
    const ok = [r1, r2].filter((r) => r.status === "fulfilled" && r.value === true);
    expect(ok).toHaveLength(1);
    expect(await traiterEvenement(db, p, e)).toBe(false);
    expect((await paiements(a.id)).map((x) => x.montant)).toEqual([700, 700]);
    await expect(db.paiementAbonnement.updateMany({ where: { abonnementId: a.id }, data: { montant: 1 } })).rejects.toThrow();
  });

  it("Stripe : signature vérifiée, facture payée traduite et appliquée", async () => {
    const { A, groupId } = await duo();
    const secret = "whsec_test_uniquement";
    const stripe = new Stripe("sk_test_uniquement");
    const ps = new PaiementStripe(stripe, secret, false);
    const a = await db.abonnement.create({ data: { groupId, memberId: (await db.groupMember.findFirstOrThrow({ where: { groupId, userId: A.id } })).id, formule: "FAMILLE_MENSUEL", montant: 700, devise: "EUR", pays: "FR", fournisseur: "stripe" } });
    const debut = Math.floor(Date.now() / 1000);
    const corps = JSON.stringify({
      id: `evt_stripe_${a.id}`,
      object: "event",
      type: "invoice.paid",
      data: {
        object: {
          id: `in_${a.id}`,
          object: "invoice",
          amount_paid: 700,
          currency: "eur",
          parent: { type: "subscription_details", subscription_details: { subscription: `sub_${a.id}`, metadata: { abonnementId: a.id } } },
          lines: { data: [{ period: { start: debut, end: debut + 30 * 86400 } }] },
        },
      },
    });
    expect(await ps.lireEvenement(corps, "t=1,v1=faux")).toBeNull();
    expect(await ps.lireEvenement(corps, null)).toBeNull();
    const sig = stripe.webhooks.generateTestHeaderString({ payload: corps, secret });
    const e = await ps.lireEvenement(corps, sig);
    expect(e).toMatchObject({ type: "paye", abonnementId: a.id, fournisseurId: `sub_${a.id}`, montant: 700, devise: "EUR" });
    expect(await traiterEvenement(db, ps, e!)).toBe(true);
    expect(await traiterEvenement(db, ps, (await ps.lireEvenement(corps, sig))!)).toBe(false);
    expect(await db.abonnement.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ statut: "ACTIF", fournisseurId: `sub_${a.id}` });
  });
});
