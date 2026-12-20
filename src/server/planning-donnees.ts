import "server-only";
import { db } from "./db";
import type { TypeRythme, Cote } from "@/lib/planning/rythmes";
import type { EchangeAccepte, PeriodeAcceptee, RythmeAccepte } from "@/lib/planning/resolution";

/** Données internes du planning (sans contrôle d'accès : l'appelant l'a déjà fait). */
export async function parentsDuGroupe(groupId: string) {
  const parents = await db.groupMember.findMany({
    where: { groupId, role: "PARENT", removedAt: null },
    include: { user: { select: { displayName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return parents.map((p) => ({ id: p.id, nom: p.user?.displayName ?? p.invitedName ?? "", userId: p.userId }));
}

/** Rythmes, périodes et échanges acceptés d'un groupe. */
export async function donneesAcceptees(groupId: string) {
  const acceptees = await db.planningDemande.findMany({
    where: { groupId, statut: "ACCEPTEE" },
    orderBy: { reponduLe: "asc" },
  });
  const parents = await parentsDuGroupe(groupId);
  const rythmes: RythmeAccepte[] = [];
  const periodes: PeriodeAcceptee[] = [];
  const echanges: EchangeAccepte[] = [];
  for (const d of acceptees) {
    if (d.type === "RYTHME" && d.debut && d.rythmeType && d.parentAId) {
      const b = parents.find((p) => p.id !== d.parentAId);
      if (!b) continue;
      rythmes.push({
        id: d.id,
        type: d.rythmeType as TypeRythme,
        debut: d.debut,
        impairesPourA: d.impairesPourA ?? undefined,
        jours: d.jours.length ? (d.jours as Cote[]) : undefined,
        parentA: d.parentAId,
        parentB: b.id,
      });
    } else if (d.type === "PERIODE" && d.premiereNuit && d.derniereNuit && d.parentId && d.mode) {
      const autre = parents.find((p) => p.id !== d.parentId);
      if (!autre) continue;
      periodes.push({
        id: d.id,
        premiereNuit: d.premiereNuit,
        derniereNuit: d.derniereNuit,
        mode: d.mode as "entiere" | "moitie",
        parent: d.parentId,
        autre: autre.id,
        relais: d.relais,
      });
    } else if (d.type === "ECHANGE" && d.nuit && d.parentId) {
      echanges.push({ id: d.id, nuit: d.nuit, parent: d.parentId });
    }
  }
  return { rythmes, periodes, echanges, parents };
}
