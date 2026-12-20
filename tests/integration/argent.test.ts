/** Argent : accord, solde de référence, autre devise au taux figé, remboursements, mensuelles, tickets, relevés. */
import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import * as argent from "@/server/argent";
import { creerReleve } from "@/server/releve";
import { db } from "@/server/db";
import { addDays, civilDateInZone } from "@/lib/dates";
import { convert } from "@/lib/money";
import { creerOccurrencesMensuelles, datesMensuelles } from "@/worker/mensuelles";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
let aujourdhui: string;

const dep = (o: Partial<argent.NouvelleDepense> = {}): argent.NouvelleDepense => ({
  libelle: "Cantine",
  montant: "62,40",
  devise: "EUR",
  partAutreBp: 5000,
  date: aujourdhui,
  mensuelle: false,
  ...o,
});

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB, "en");
  aujourdhui = civilDateInZone(new Date(), "Europe/Paris");
});

describe("solde", () => {
  it("référence : Ingrid paie 62,40 €, Jordan 45,00 €, moitié-moitié : Jordan doit 8,70 €", async () => {
    const d1 = await argent.ajouterDepense(A, groupId, dep());
    const d2 = await argent.ajouterDepense(B, groupId, dep({ libelle: "Chaussures", montant: "45" }));
    // En attente : rien ne compte encore.
    expect((await argent.getArgent(A, groupId)).solde.montant).toBe(0);
    await argent.repondreDepense(B, d1, true);
    await argent.repondreDepense(A, d2, true);
    const vA = await argent.getArgent(A, groupId);
    expect(vA.solde).toEqual({ montant: 870, jeDois: false, onMeDoit: true });
    const vB = await argent.getArgent(B, groupId);
    expect(vB.solde).toEqual({ montant: 870, jeDois: true, onMeDoit: false });
    expect(vB.detail.map((x) => x.effet).sort((a, b) => a - b)).toEqual([-3120, 2250]);
  });

  it("l'autre parent est prévenu, dans sa langue", async () => {
    const m = await db.message.findFirstOrThrow({ where: { groupId, type: "depense", auteurId: { not: undefined } }, orderBy: { createdAt: "asc" } });
    expect(m.payload).toMatchObject({ libelle: "Cantine", montant: 6240, part: 3120, devise: "EUR" });
  });

  it("on ne répond pas à sa propre dépense, et une seule réponse compte", async () => {
    const id = await argent.ajouterDepense(A, groupId, dep({ libelle: "Piscine", montant: "10" }));
    await expect(argent.repondreDepense(A, id, true)).rejects.toMatchObject({ key: "erreurs.reponsePropre" });
    const r = await Promise.allSettled([argent.repondreDepense(B, id, true), argent.repondreDepense(B, id, false)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const d = await db.depense.findUniqueOrThrow({ where: { id } });
    expect(d.montantGroupe === null).toBe(d.statut === "REFUSEE");
    // Une dépense traitée ne change plus, même en base.
    await expect(db.depense.update({ where: { id }, data: { montant: 1 } })).rejects.toThrow();
  });

  it("parts de 30, 40, 60 et 70 % : arrondi au centime, sans centime perdu", async () => {
    const g = await makeFamily({ otherEmail: uniqueEmail("x") });
    const ids: string[] = [];
    for (const p of [3000, 4000, 6000, 7000]) ids.push(await argent.ajouterDepense(g.parent, g.groupId, dep({ montant: "10,01", partAutreBp: p })));
    const v = await argent.getArgent(g.parent, g.groupId);
    expect(v.depenses.map((d) => d.partAutre).sort((a, b) => a - b)).toEqual([300, 400, 601, 701]);
  });

  it("validation : montant, libellé, date future, part", async () => {
    await expect(argent.ajouterDepense(A, groupId, dep({ montant: "abc" }))).rejects.toMatchObject({ key: "erreurs.montantInvalide" });
    await expect(argent.ajouterDepense(A, groupId, dep({ libelle: " " }))).rejects.toMatchObject({ key: "erreurs.libelleRequis" });
    await expect(argent.ajouterDepense(A, groupId, dep({ date: addDays(aujourdhui, 2) }))).rejects.toMatchObject({ key: "erreurs.dateFuture" });
    await expect(argent.ajouterDepense(A, groupId, dep({ partAutreBp: 1234 }))).rejects.toMatchObject({ status: 400 });
  });
});

describe("autre devise", () => {
  it("une dépense en dollars dans un groupe en euros : taux figé à l'acceptation", async () => {
    const emailB = uniqueEmail("y");
    const g = await makeFamily({ otherEmail: emailB });
    const gB = await signIn(emailB);
    await expect(argent.ajouterDepense(g.parent, g.groupId, dep({ montant: "100", devise: "USD" }))).rejects.toMatchObject({ key: "erreurs.tauxRequis" });
    const id = await argent.ajouterDepense(g.parent, g.groupId, dep({ montant: "100", devise: "USD", taux: "0,9234" }));
    await argent.repondreDepense(gB, id, true);
    const d = await db.depense.findUniqueOrThrow({ where: { id } });
    expect(d).toMatchObject({ montant: 10000, devise: "USD", deviseGroupe: "EUR", taux: "0.9234", tauxSource: "saisie", montantGroupe: convert(10000, "USD", "EUR", "0.9234") });
    expect(d.montantGroupe).toBe(9234);
    await expect(db.depense.update({ where: { id }, data: { taux: "1.5" } })).rejects.toThrow();
    expect((await argent.getArgent(g.parent, g.groupId)).solde.montant).toBe(4617);
  });
});

describe("remboursements", () => {
  it("comptent seulement quand celui qui reçoit confirme", async () => {
    const avant = (await argent.getArgent(A, groupId)).solde.montant;
    const r = await argent.noterRemboursement(B, groupId, { montant: "8,70", date: aujourdhui });
    expect((await argent.getArgent(A, groupId)).solde.montant).toBe(avant);
    await expect(argent.confirmerRemboursement(B, r, true)).rejects.toMatchObject({ status: 404 });
    await argent.confirmerRemboursement(A, r, true);
    expect((await argent.getArgent(A, groupId)).solde.montant).toBe(avant - 870);
    await expect(argent.confirmerRemboursement(A, r, false)).rejects.toMatchObject({ key: "erreurs.dejaRepondu" });
  });
});

describe("dépenses mensuelles", () => {
  it("dates : même jour, ou dernier jour du mois", () => {
    expect(datesMensuelles("2026-01-31", "2026-04-30")).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(datesMensuelles("2027-12-29", "2028-02-29")).toEqual(["2028-01-29", "2028-02-29"]);
  });

  it("occurrences créées une seule fois, puis arrêt", async () => {
    const emailB = uniqueEmail("z");
    const g = await makeFamily({ otherEmail: emailB });
    const gB = await signIn(emailB);
    const debut = addDays(aujourdhui, -65);
    const id = await argent.ajouterDepense(g.parent, g.groupId, dep({ libelle: "Cantine", montant: "50", date: debut, mensuelle: true }));
    await argent.repondreDepense(gB, id, true);
    const n = await creerOccurrencesMensuelles(db, new Date(), g.groupId);
    expect(n).toBe(datesMensuelles(debut, aujourdhui).length);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(await creerOccurrencesMensuelles(db, new Date(), g.groupId)).toBe(0);
    const v = await argent.getArgent(g.parent, g.groupId);
    expect(v.solde.montant).toBe(2500 * (n + 1));
    await argent.arreterMensuelle(gB, id);
    expect(await creerOccurrencesMensuelles(db, new Date(Date.now() + 70 * 86400000), g.groupId)).toBe(0);
  });
});

describe("tickets", () => {
  it("photo nettoyée, lisible par un lien court lié à la session", async () => {
    const jpeg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#ccc" } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Make: "Phone" } } })
      .toBuffer();
    const id = await argent.ajouterDepense(A, groupId, dep({ libelle: "Livres", montant: "12", ticket: { data: jpeg } }));
    const vB = await argent.getArgent(B, groupId);
    const lien = new URL(vB.depenses.find((d) => d.id === id)!.ticket!, "http://x");
    const f = await argent.lireTicket(B, id, lien.searchParams.get("e")!, lien.searchParams.get("s")!);
    expect(f.type).toBe("image/jpeg");
    expect((await sharp(f.data).metadata()).exif).toBeUndefined();
    // Le même lien ne vaut pas pour une autre session.
    await expect(argent.lireTicket(A, id, lien.searchParams.get("e")!, lien.searchParams.get("s")!)).rejects.toMatchObject({ status: 404 });
    // Lien expiré.
    const vieux = new URL(argent.lienTicket(id, B.sessionId, Date.now() - 10 * 60_000), "http://x");
    await expect(argent.lireTicket(B, id, vieux.searchParams.get("e")!, vieux.searchParams.get("s")!)).rejects.toMatchObject({ status: 404 });
    await expect(argent.ajouterDepense(A, groupId, dep({ ticket: { data: Buffer.from("pas une image") } }))).rejects.toMatchObject({
      key: "erreurs.ticketType",
    });
  });
});

describe("relevés PDF", () => {
  it("dépenses et échanges, dans la langue de chacun", async () => {
    const fr = await creerReleve(A, groupId, "depenses", addDays(aujourdhui, -30), aujourdhui);
    expect(fr.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(fr.nom).toMatch(/^releve-depenses-/);
    const en = await creerReleve(B, groupId, "echanges", addDays(aujourdhui, -30), aujourdhui);
    expect(en.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(en.nom).toMatch(/^message-history-/);
    await expect(creerReleve(A, groupId, "depenses", aujourdhui, addDays(aujourdhui, -1))).rejects.toMatchObject({ key: "erreurs.periodeInvalide" });
  });
});
