/** Paiement entre parents : interrupteur, pays et devise, compte de réception, montant exact, un seul effet, webhook signé. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Stripe from "stripe";
import * as pp from "@/server/paiement-parents";
import * as argent from "@/server/argent";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { PaiementParentsFactice, PaiementParentsStripe } from "@/lib/paiement-parents";
import { civilDateInZone } from "@/lib/dates";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
const avant = { f: process.env.DUONID_FONCTIONS_TEST, c: process.env.DUONID_CONNECT_TEST };

beforeAll(async () => {
  pp.setPaiementParents(new PaiementParentsFactice());
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB);
  await famille.setMyResidence(A, "FR", "Europe/Paris");
  await famille.setMyResidence(B, "FR", "Europe/Paris");
  // Jordan paie 62,40 €, moitié-moitié, acceptée par Ingrid : Ingrid doit 31,20 €.
  const d = await argent.ajouterDepense(B, groupId, { libelle: "Cantine", montant: "62,40", devise: "EUR", partAutreBp: 5000, date: civilDateInZone(new Date(), "Europe/Paris"), mensuelle: false });
  await argent.repondreDepense(A, d, true);
});
afterAll(() => {
  process.env.DUONID_FONCTIONS_TEST = avant.f;
  process.env.DUONID_CONNECT_TEST = avant.c;
  pp.setPaiementParents(null);
});

describe("paiement entre parents", () => {
  it("fermé sans l'interrupteur, ou si un pays n'est pas pris en charge", async () => {
    process.env.DUONID_FONCTIONS_TEST = "";
    process.env.DUONID_CONNECT_TEST = "FR";
    expect(await pp.getPaiementParents(A, groupId)).toEqual({ disponible: false });
    process.env.DUONID_FONCTIONS_TEST = "PAIEMENT_PARENTS";
    process.env.DUONID_CONNECT_TEST = "";
    expect(await pp.getPaiementParents(A, groupId)).toEqual({ disponible: false });
    await expect(pp.payerSolde(A, groupId, 3120)).rejects.toMatchObject({ status: 404 });
    process.env.DUONID_CONNECT_TEST = "FR";
    await famille.setMyResidence(B, "SE", "Europe/Stockholm");
    process.env.DUONID_CONNECT_TEST = "FR,SE";
    expect(await pp.getPaiementParents(A, groupId)).toEqual({ disponible: false }); // SEK ≠ EUR
    await famille.setMyResidence(B, "FR", "Europe/Paris");
    process.env.DUONID_CONNECT_TEST = "FR";
  });

  it("l'autre parent active la réception ; le montant exact est exigé ; le paiement devient un remboursement accepté", async () => {
    const v = await pp.getPaiementParents(A, groupId);
    expect(v).toMatchObject({ disponible: true, jeDois: 3120, autrePeutRecevoir: false });
    await expect(pp.payerSolde(A, groupId, 3120)).rejects.toMatchObject({ key: "erreurs.paiementParents.compteAutre" });
    await pp.ouvrirCompteReception(B, groupId);
    expect(await pp.actualiserCompteReception(B)).toBe(true);
    await expect(pp.payerSolde(A, groupId, 3000)).rejects.toMatchObject({ key: "erreurs.montantChange" });
    await expect(pp.payerSolde(B, groupId, 3120)).rejects.toMatchObject({ key: "erreurs.paiementParents.rienADevoir" });
    const url = await pp.payerSolde(A, groupId, 3120);
    const id = url.split("/").pop()!;
    // Seul celui qui paie confirme (version factice).
    await expect(pp.confirmerPaiementFactice(B, id)).rejects.toMatchObject({ status: 404 });
    await pp.confirmerPaiementFactice(A, id);
    await pp.confirmerPaiementFactice(A, id); // un seul effet
    expect(await db.remboursement.count({ where: { groupId, statut: "ACCEPTEE", montant: 3120 } })).toBe(1);
    expect((await argent.getArgent(A, groupId)).solde.montant).toBe(0);
    const m = await db.message.findFirstOrThrow({ where: { groupId, type: "paiementRecu" } });
    expect(m.payload).toMatchObject({ montant: 3120, devise: "EUR" });
  });

  it("une personne étrangère ne paie ni ne confirme rien", async () => {
    const X = await signIn(uniqueEmail("x"));
    await expect(pp.getPaiementParents(X, groupId)).rejects.toMatchObject({ status: 404 });
    const pa = await db.paiementParent.findFirstOrThrow({ where: { groupId } });
    await expect(pp.confirmerPaiementFactice(X, pa.id)).rejects.toMatchObject({ status: 404 });
  });

  it("webhook Connect signé : compte prêt et paiement, chacun traité une seule fois", async () => {
    const secret = "whsec_test_connect";
    const stripe = new Stripe("sk_test_x");
    const ps = new PaiementParentsStripe(stripe, secret);
    const c = await db.compteReception.findUniqueOrThrow({ where: { userId: B.id } });
    await db.compteReception.update({ where: { id: c.id }, data: { pret: false } });
    const compte = JSON.stringify({ id: `evt_acct_${c.id}`, object: "event", type: "account.updated", account: c.fournisseurId, data: { object: { id: c.fournisseurId, object: "account", charges_enabled: true } } });
    expect(await ps.lireEvenement(compte, "t=1,v1=faux")).toBeNull();
    const e1 = await ps.lireEvenement(compte, stripe.webhooks.generateTestHeaderString({ payload: compte, secret }));
    expect(e1).toMatchObject({ type: "compte", pret: true });
    expect(await pp.traiterEvenementConnect(e1!)).toBe(true);
    expect(await pp.traiterEvenementConnect(e1!)).toBe(false);
    expect((await db.compteReception.findUniqueOrThrow({ where: { id: c.id } })).pret).toBe(true);
    // Nouvelle dépense, puis paiement confirmé par Stripe.
    const d = await argent.ajouterDepense(B, groupId, { libelle: "Judo", montant: "40", devise: "EUR", partAutreBp: 5000, date: civilDateInZone(new Date(), "Europe/Paris"), mensuelle: false });
    await argent.repondreDepense(A, d, true);
    const id = (await pp.payerSolde(A, groupId, 2000)).split("/").pop()!;
    const paye = JSON.stringify({ id: `evt_cs_${id}`, object: "event", type: "checkout.session.completed", account: c.fournisseurId, data: { object: { id: `cs_${id}`, object: "checkout.session", payment_status: "paid", metadata: { paiementParentId: id } } } });
    const e2 = await ps.lireEvenement(paye, stripe.webhooks.generateTestHeaderString({ payload: paye, secret }));
    expect(e2).toMatchObject({ type: "paye", paiementParentId: id });
    expect(await pp.traiterEvenementConnect(e2!)).toBe(true);
    expect(await pp.traiterEvenementConnect(e2!)).toBe(false);
    expect((await argent.getArgent(B, groupId)).solde.montant).toBe(0);
  });
});
