/**
 * Documents (parcours 12) : « Moi seul » invisible pour l'autre parent, partage avec filigrane,
 * retrait d'accès, lien hors famille limité, proches exclus, chiffrement, antivirus, corbeille, rappels.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import * as documents from "@/server/documents";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { stockageDepuisEnv } from "@/lib/stockage";
import { dechiffrer } from "@/lib/documents/chiffrement";
import { effacerDocuments, moisAvant, rappelsExpiration } from "@/worker/documents";
import { addDays, civilDateInZone } from "@/lib/dates";
import type { SessionUser } from "@/server/auth";
import { lastCodeFor, makeFamily, outbox, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let P: SessionUser;
let groupId: string;
let julian: string;
let passeport: string;
let png: Buffer;
const avant = process.env.DUONID_FONCTIONS_TEST;
const stockage = stockageDepuisEnv();

async function verifier(u: SessionUser) {
  await documents.demanderCodeDocuments(u);
  const code = lastCodeFor(u.email);
  await documents.verifierCodeDocuments(u, code);
}
function parties(lien: string) {
  const u = new URL(lien, "http://x");
  return [u.searchParams.get("m")!, u.searchParams.get("e")!, u.searchParams.get("s")!] as const;
}
const lire = (u: SessionUser, id: string, mode: "voir" | "telecharger" = "telecharger", pour = u) =>
  documents.lireDocument(u, id, ...parties(documents.lienDocument(id, pour.sessionId, mode)));

beforeAll(async () => {
  process.env.DUONID_FONCTIONS_TEST = "DOCUMENTS";
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB);
  const pe = uniqueEmail("papi");
  await famille.inviteProche(A, groupId, { name: "Papi", relation: "Grand-père", email: pe });
  P = await signIn(pe);
  julian = (await db.child.findFirstOrThrow({ where: { groupId, displayName: "Julian" } })).id;
  // Photo avec métadonnées (auteur, appareil) : elles doivent disparaître.
  png = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#cdc5ea" } })
    .withMetadata({ exif: { IFD0: { Artist: "SecretArtistXYZ", Make: "PhoneMakerXYZ" } } })
    .jpeg()
    .toBuffer();
});
afterAll(() => {
  process.env.DUONID_FONCTIONS_TEST = avant;
});

describe("documents", () => {
  it("interrupteur fermé : introuvable", async () => {
    process.env.DUONID_FONCTIONS_TEST = "";
    await expect(documents.listDocuments(A, groupId)).rejects.toMatchObject({ status: 404 });
    process.env.DUONID_FONCTIONS_TEST = "DOCUMENTS";
  });

  it("nouvelle vérification par code, puis après 15 minutes d'inactivité", async () => {
    await expect(documents.listDocuments(A, groupId)).rejects.toMatchObject({ key: "erreurs.verificationDocuments" });
    await documents.demanderCodeDocuments(A);
    await expect(documents.verifierCodeDocuments(A, "000000")).rejects.toMatchObject({ status: 400 });
    await documents.verifierCodeDocuments(A, lastCodeFor(A.email));
    await expect(documents.listDocuments(A, groupId)).resolves.toBeTruthy();
    await db.session.update({ where: { id: A.sessionId }, data: { docsVerifieLe: new Date(Date.now() - 16 * 60_000) } });
    await expect(documents.listDocuments(A, groupId)).rejects.toMatchObject({ status: 403 });
    await verifier(A);
    await verifier(B);
  });

  it("ajout : un seul PDF chiffré, sans métadonnées, plusieurs pages", async () => {
    const pdfSrc = await PDFDocument.create();
    pdfSrc.addPage();
    pdfSrc.setAuthor("AuteurCacheXYZ");
    const pdf = Buffer.from(await pdfSrc.save());
    passeport = await documents.ajouterDocument(A, groupId, { type: "passeport", childId: julian, titre: "Passeport de Julian", expireLe: "2031-05-01", visibilite: "PRIVE" }, [png, pdf], [90, 0]);
    const d = await db.document.findUniqueOrThrow({ where: { id: passeport } });
    expect(d.pages).toBe(2);
    const brut = (await stockage.get(d.cleStockage!))!.data;
    expect(brut.subarray(0, 5).toString("latin1")).not.toBe("%PDF-"); // chiffré
    const clair = dechiffrer(brut, d.cleChiffree!);
    expect(clair.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    for (const secret of ["SecretArtistXYZ", "PhoneMakerXYZ", "AuteurCacheXYZ"]) expect(clair.includes(Buffer.from(secret))).toBe(false);
    // Le propriétaire reçoit l'original.
    const o = await lire(A, passeport);
    expect(Buffer.compare(o.data, clair)).toBe(0);
  });

  it("« Moi seul » : l'autre parent ne voit rien, ni liste, ni total, ni lien deviné", async () => {
    const l = await documents.listDocuments(B, groupId);
    expect(l.documents.map((d) => d.id)).not.toContain(passeport);
    expect(l.utilise).toBe(0);
    expect(JSON.stringify(l)).not.toContain("Passeport");
    await expect(documents.getDocument(B, passeport)).rejects.toMatchObject({ status: 404 });
    await expect(lire(B, passeport)).rejects.toMatchObject({ status: 404 });
    // Lien signé pour la session d'Ingrid, utilisé par Jordan : refusé.
    await expect(lire(B, passeport, "voir", A)).rejects.toMatchObject({ status: 404 });
    await expect(documents.partagerHorsFamille(B, passeport, { destinataire: "École", but: "x", jours: 7, ouvertures: 1 })).rejects.toMatchObject({ status: 404 });
  });

  it("les proches ne voient jamais les documents", async () => {
    await expect(documents.listDocuments(P, groupId)).rejects.toMatchObject({ status: 404 });
    await expect(documents.getDocument(P, passeport)).rejects.toMatchObject({ status: 404 });
  });

  it("partagé : l'autre parent télécharge une copie avec filigrane, journal tenu", async () => {
    await documents.changerVisibilite(A, passeport, "PARTAGE");
    const l = await documents.listDocuments(B, groupId);
    expect(l.documents.map((d) => d.id)).toContain(passeport);
    const original = await lire(A, passeport);
    const copie = await lire(B, passeport);
    expect(Buffer.compare(copie.data, original.data)).not.toBe(0);
    expect(copie.data.length).toBeGreaterThan(original.data.length);
    // Seul celui qui l'a ajouté le gère.
    await expect(documents.changerVisibilite(B, passeport, "PRIVE")).rejects.toMatchObject({ status: 403 });
    await expect(documents.supprimerDocument(B, passeport)).rejects.toMatchObject({ status: 403 });
    const fiche = await documents.getDocument(A, passeport);
    expect(fiche.journal.map((e) => e.action)).toEqual(expect.arrayContaining(["ajoute", "visibilite", "telecharge"]));
    await expect(db.documentEvenement.updateMany({ where: { documentId: passeport }, data: { action: "x" } })).rejects.toThrow();
  });

  it("retrait : le lien de l'autre parent ne marche plus, ses liens hors famille sont annulés", async () => {
    const lienB = documents.lienDocument(passeport, B.sessionId, "voir");
    const ext = await documents.partagerHorsFamille(B, passeport, { destinataire: "Mairie", but: "Carte", jours: 3, ouvertures: 2 });
    await documents.changerVisibilite(A, passeport, "PRIVE");
    await expect(documents.lireDocument(B, passeport, ...parties(lienB))).rejects.toMatchObject({ status: 404 });
    const token = ext.url.split("/d/")[1];
    expect((await documents.etatLienExterne(token)).valide).toBe(false);
  });

  it("lien hors famille : code exigé, ouvertures limitées, expiration, annulation", async () => {
    const r = await documents.partagerHorsFamille(A, passeport, { destinataire: "École des Lilas", but: "Voyage scolaire", jours: 7, ouvertures: 2 });
    const token = r.url.split("/d/")[1];
    expect((await documents.etatLienExterne(token)).valide).toBe(true);
    await expect(documents.ouvrirLienExterne(token, "000000")).rejects.toMatchObject({ status: 400 });
    const f = await documents.ouvrirLienExterne(token, r.code);
    expect(f.data.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    await documents.ouvrirLienExterne(token, r.code);
    await expect(documents.ouvrirLienExterne(token, r.code)).rejects.toMatchObject({ status: 404 });
    // Expiration à la date prévue.
    const r2 = await documents.partagerHorsFamille(A, passeport, { destinataire: "Médecin", but: "Dossier", jours: 1, ouvertures: 5 });
    const t2 = r2.url.split("/d/")[1];
    await db.lienDocument.update({ where: { id: r2.lienId }, data: { expireLe: new Date(Date.now() - 1000) } });
    await expect(documents.ouvrirLienExterne(t2, r2.code)).rejects.toMatchObject({ status: 404 });
    // Annulation à tout moment.
    const r3 = await documents.partagerHorsFamille(A, passeport, { destinataire: "Centre", but: "Inscription", jours: 7, ouvertures: 5 });
    await documents.annulerLienDocument(A, r3.lienId);
    await expect(documents.ouvrirLienExterne(r3.url.split("/d/")[1], r3.code)).rejects.toMatchObject({ status: 404 });
    // Durée de plus de 7 jours refusée.
    await expect(documents.partagerHorsFamille(A, passeport, { destinataire: "X", but: "Y", jours: 8, ouvertures: 1 })).rejects.toMatchObject({ status: 400 });
    // Trop d'essais de code : lien bloqué.
    const r4 = await documents.partagerHorsFamille(A, passeport, { destinataire: "Club", but: "Licence", jours: 7, ouvertures: 5 });
    const t4 = r4.url.split("/d/")[1];
    for (let i = 0; i < 5; i++) await expect(documents.ouvrirLienExterne(t4, "999999")).rejects.toBeTruthy();
    await expect(documents.ouvrirLienExterne(t4, r4.code)).rejects.toMatchObject({ status: 404 });
  });

  it("antivirus et type de fichier vérifiés à l'envoi", async () => {
    const eicar = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
    await expect(documents.ajouterDocument(A, groupId, { type: "autre", titre: "Virus", visibilite: "PRIVE" }, [eicar])).rejects.toMatchObject({ key: "erreurs.fichierRefuse" });
    await expect(documents.ajouterDocument(A, groupId, { type: "autre", titre: "Texte", visibilite: "PRIVE" }, [Buffer.from("bonjour")])).rejects.toMatchObject({ key: "erreurs.document.type" });
  });

  it("demande de document : une demande ordinaire à l'autre parent", async () => {
    await documents.demanderDocument(B, groupId, { type: "mutuelle", childId: julian });
    const m = await db.message.findFirstOrThrow({ where: { groupId, type: "documentDemande" } });
    expect(m.payload).toMatchObject({ type: "mutuelle", enfant: "Julian" });
  });

  it("téléchargement en dossier : un seul PDF des documents visibles", async () => {
    await documents.ajouterDocument(A, groupId, { type: "mutuelle", titre: "Mutuelle", visibilite: "PARTAGE" }, [png]);
    const lien = new URL(documents.lienDossier(groupId, B.sessionId), "http://x");
    const f = await documents.telechargerDossier(B, groupId, lien.searchParams.get("e")!, lien.searchParams.get("s")!);
    const doc = await PDFDocument.load(f.data);
    expect(doc.getPageCount()).toBe(1); // le passeport privé n'y est pas
  });

  it("corbeille 30 jours, restauration, puis effacement réel", async () => {
    await documents.supprimerDocument(A, passeport);
    expect((await documents.listDocuments(A, groupId)).corbeille.map((d) => d.id)).toContain(passeport);
    await expect(lire(A, passeport)).rejects.toMatchObject({ status: 404 });
    await documents.restaurerDocument(A, passeport);
    await expect(lire(A, passeport)).resolves.toBeTruthy();
    await documents.supprimerDocument(A, passeport);
    const cle = (await db.document.findUniqueOrThrow({ where: { id: passeport } })).cleStockage!;
    expect(await effacerDocuments(db, stockage, new Date(Date.now() + 29 * 24 * 3600_000))).toBe(0);
    expect(await effacerDocuments(db, stockage, new Date(Date.now() + 31 * 24 * 3600_000))).toBeGreaterThanOrEqual(1);
    const d = await db.document.findUniqueOrThrow({ where: { id: passeport } });
    expect(d.cleChiffree).toBeNull();
    expect(d.effaceLe).not.toBeNull();
    expect(await stockage.get(cle)).toBeNull();
  });

  it("rappels 3 mois puis 1 mois avant l'expiration d'une pièce d'identité partagée", async () => {
    expect(moisAvant("2027-05-31", 3)).toBe("2027-02-28");
    const today = civilDateInZone(new Date(), "Europe/Paris");
    const cni = await documents.ajouterDocument(A, groupId, { type: "cni", childId: julian, titre: "CNI", expireLe: addDays(today, 80), visibilite: "PARTAGE" }, [png]);
    const prive = await documents.ajouterDocument(A, groupId, { type: "cni", titre: "CNI privée", expireLe: addDays(today, 20), visibilite: "PRIVE" }, [png]);
    const avantMsg = await db.message.count({ where: { groupId, type: "documentExpire" } });
    await rappelsExpiration(db);
    await rappelsExpiration(db); // rejouable sans double envoi
    expect(await db.message.count({ where: { groupId, type: "documentExpire" } })).toBe(avantMsg + 1);
    expect((await db.document.findUniqueOrThrow({ where: { id: cni } })).rappel3mLe).not.toBeNull();
    expect((await db.document.findUniqueOrThrow({ where: { id: prive } })).rappel3mLe).toBeNull();
    await rappelsExpiration(db, new Date(Date.now() + 60 * 24 * 3600_000));
    expect((await db.document.findUniqueOrThrow({ where: { id: cni } })).rappel1mLe).not.toBeNull();
    expect(await db.message.count({ where: { groupId, type: "documentExpire" } })).toBe(avantMsg + 2);
    expect(outbox.length).toBeGreaterThan(0);
  });
});
