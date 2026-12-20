/** Position : interrupteur, 1 heure au plus, dernier point seulement, effacement, jamais pour un proche. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as position from "@/server/position";
import * as famille from "@/server/famille";
import { db } from "@/server/db";
import { effacerPositions } from "@/worker/positions";
import type { SessionUser } from "@/server/auth";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

let A: SessionUser;
let B: SessionUser;
let groupId: string;
const avant = process.env.DUONID_FONCTIONS_TEST;

beforeAll(async () => {
  const emailB = uniqueEmail("jordan");
  const f = await makeFamily({ otherEmail: emailB });
  A = f.parent;
  groupId = f.groupId;
  B = await signIn(emailB);
});
afterAll(() => {
  process.env.DUONID_FONCTIONS_TEST = avant;
});

describe("position", () => {
  it("interrupteur fermé : rien ne s'ouvre", async () => {
    process.env.DUONID_FONCTIONS_TEST = "";
    await expect(position.partagerPosition(A, groupId, { lat: 48.85, lng: 2.35, precision: 20 })).rejects.toMatchObject({ status: 404 });
    expect(await position.getPositions(B, groupId)).toEqual({ active: false, mienne: null, autre: null });
  });

  it("partage par le parent lui-même, vu par l'autre, dernier point seulement, arrêt immédiat", async () => {
    process.env.DUONID_FONCTIONS_TEST = "POSITION";
    const fin = await position.partagerPosition(A, groupId, { lat: 48.85, lng: 2.35, precision: 20 });
    expect(fin.getTime() - Date.now()).toBeLessThanOrEqual(3600_000);
    expect(fin.getTime() - Date.now()).toBeGreaterThan(3590_000);
    const fin2 = await position.partagerPosition(A, groupId, { lat: 48.86, lng: 2.36, precision: 10 });
    expect(fin2.getTime()).toBe(fin.getTime()); // une mise à jour ne prolonge pas l'heure
    expect(await db.positionPartagee.count({ where: { groupId } })).toBe(1);
    const vueB = await position.getPositions(B, groupId);
    expect(vueB.autre).toMatchObject({ lat: 48.86, lng: 2.36, precision: 10 });
    expect((await position.getPositions(A, groupId)).autre).toBeNull();
    // Le journal ne garde aucune coordonnée.
    const j = await db.journalEntry.findMany({ where: { groupId, type: { startsWith: "position." } } });
    expect(JSON.stringify(j.map((x) => x.payload))).not.toMatch(/48\.8|2\.3/);
    await position.arreterPosition(A, groupId);
    expect(await db.positionPartagee.count({ where: { groupId } })).toBe(0);
    expect((await position.getPositions(B, groupId)).autre).toBeNull();
  });

  it("page fermée ou heure écoulée : invisible tout de suite, puis effacé", async () => {
    process.env.DUONID_FONCTIONS_TEST = "POSITION";
    await position.partagerPosition(B, groupId, { lat: 45.5, lng: -73.6, precision: 30 });
    await db.positionPartagee.updateMany({ where: { groupId }, data: { majLe: new Date(Date.now() - 3 * 60_000) } });
    expect((await position.getPositions(A, groupId)).autre).toBeNull();
    expect(await effacerPositions(db)).toBeGreaterThanOrEqual(1);
    expect(await db.positionPartagee.count({ where: { groupId } })).toBe(0);
    await position.partagerPosition(B, groupId, { lat: 45.5, lng: -73.6, precision: 30 });
    expect(await effacerPositions(db, new Date(Date.now() + 3600_001))).toBeGreaterThanOrEqual(1);
    expect(await db.positionPartagee.count({ where: { groupId } })).toBe(0);
  });

  it("un proche ne voit ni ne partage jamais de position", async () => {
    process.env.DUONID_FONCTIONS_TEST = "POSITION";
    const emailP = uniqueEmail("papi");
    await famille.inviteProche(A, groupId, { name: "Papi", relation: "Grand-père", email: emailP });
    const P = await signIn(emailP);
    await expect(position.getPositions(P, groupId)).rejects.toMatchObject({ status: 404 });
    await expect(position.partagerPosition(P, groupId, { lat: 1, lng: 1, precision: 1 })).rejects.toMatchObject({ status: 404 });
  });
});
