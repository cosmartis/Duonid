import "server-only";
import { db } from "./db";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { NotFoundError, ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import { fonctionActive } from "@/lib/pays";

/**
 * Position partagée (règle 8 et interrupteur POSITION) : seulement par le parent lui-même,
 * 1 heure au plus, tant que la page est ouverte (mise à jour au moins toutes les 2 minutes),
 * arrêt immédiat. Seul le dernier point est gardé, puis effacé. Le journal ne garde jamais de coordonnées.
 * Jamais visible par les proches ni transmise à l'IA.
 */

export const DUREE_MAX_MS = 60 * 60 * 1000;
export const SILENCE_MAX_MS = 2 * 60 * 1000;

async function verifierFonction(groupId: string) {
  const g = await db.coparentGroup.findUnique({ where: { id: groupId }, select: { countryCode: true } });
  if (!g || !fonctionActive("POSITION", g.countryCode)) throw new NotFoundError();
}

export function positionValide(p: { finLe: Date; majLe: Date }, now = new Date()): boolean {
  return p.finLe > now && now.getTime() - p.majLe.getTime() <= SILENCE_MAX_MS;
}

/** Démarre ou met à jour le partage. Retourne la fin prévue. */
export async function partagerPosition(actor: SessionUser | null, groupId: string, pos: { lat: number; lng: number; precision: number }) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  await verifierFonction(groupId);
  const { lat, lng } = pos;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ValidationError();
  const precision = Math.max(0, Math.min(100_000, Math.round(pos.precision || 0)));
  const now = new Date();
  const existante = await db.positionPartagee.findUnique({ where: { groupId_memberId: { groupId, memberId: me.id } } });
  if (existante && positionValide(existante, now)) {
    await db.positionPartagee.update({ where: { id: existante.id }, data: { lat, lng, precision, majLe: now } });
    return existante.finLe;
  }
  const finLe = new Date(now.getTime() + DUREE_MAX_MS);
  await db.$transaction(async (tx) => {
    await tx.positionPartagee.deleteMany({ where: { groupId, memberId: me.id } });
    await tx.positionPartagee.create({ data: { groupId, memberId: me.id, lat, lng, precision, debut: now, finLe, majLe: now } });
    await appendJournal(tx, groupId, me.id, "position.partagee", { finLe: finLe.toISOString() });
  });
  return finLe;
}

/** Arrêt immédiat : le point est effacé. */
export async function arreterPosition(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  await db.$transaction(async (tx) => {
    const r = await tx.positionPartagee.deleteMany({ where: { groupId, memberId: me.id } });
    if (r.count) await appendJournal(tx, groupId, me.id, "position.arretee", {});
  });
}

/** Ce que voit un parent : son propre partage, et celui de l'autre parent s'il est en cours. */
export async function getPositions(actor: SessionUser | null, groupId: string) {
  const me = await requireMember(actor, groupId, "famille.gerer");
  const g = await db.coparentGroup.findUnique({ where: { id: groupId }, select: { countryCode: true } });
  const active = fonctionActive("POSITION", g?.countryCode);
  if (!active) return { active, mienne: null, autre: null };
  const now = new Date();
  const toutes = (await db.positionPartagee.findMany({ where: { groupId } })).filter((p) => positionValide(p, now));
  const mienne = toutes.find((p) => p.memberId === me.id);
  const autre = toutes.find((p) => p.memberId !== me.id);
  return {
    active,
    mienne: mienne ? { debut: mienne.debut.toISOString(), finLe: mienne.finLe.toISOString() } : null,
    autre: autre ? { lat: autre.lat, lng: autre.lng, precision: autre.precision, majLe: autre.majLe.toISOString(), finLe: autre.finLe.toISOString() } : null,
  };
}
