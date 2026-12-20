/**
 * Dépenses mensuelles : une occurrence par mois, même jour (ou dernier jour du mois),
 * jusqu'à aujourd'hui dans le fuseau du groupe. L'accord donné à la dépense mensuelle vaut
 * pour ses occurrences, au même montant et au même taux figé. Rejouable : (origineId, date) est unique.
 */
import type { PrismaClient } from "../generated/prisma/client";
import { civilDateInZone, parseCivil, toEpochDay } from "../lib/dates";

/** Dates d'occurrence après la date d'origine, jusqu'à `jusquA` inclus. */
export function datesMensuelles(origine: string, jusquA: string): string[] {
  const { y, m, day } = parseCivil(origine);
  const out: string[] = [];
  for (let i = 1; i < 1200; i++) {
    const mm = m - 1 + i;
    const yy = y + Math.floor(mm / 12);
    const mois = (mm % 12) + 1;
    const dernier = new Date(Date.UTC(yy, mois, 0)).getUTCDate();
    const d = `${String(yy).padStart(4, "0")}-${String(mois).padStart(2, "0")}-${String(Math.min(day, dernier)).padStart(2, "0")}`;
    if (toEpochDay(d) > toEpochDay(jusquA)) break;
    out.push(d);
  }
  return out;
}

export async function creerOccurrencesMensuelles(db: PrismaClient, now = new Date(), groupId?: string): Promise<number> {
  const origines = await db.depense.findMany({
    where: { mensuelle: true, origineId: null, statut: "ACCEPTEE", ...(groupId ? { groupId } : {}) },
    include: { group: { select: { timeZone: true } } },
  });
  let n = 0;
  for (const o of origines) {
    const fin = civilDateInZone(o.arreteeLe && o.arreteeLe < now ? o.arreteeLe : now, o.group.timeZone);
    for (const date of datesMensuelles(o.date, fin)) {
      const r = await db.depense.createMany({
        data: [
          {
            groupId: o.groupId,
            payeParId: o.payeParId,
            libelle: o.libelle,
            montant: o.montant,
            devise: o.devise,
            deviseGroupe: o.deviseGroupe,
            taux: o.taux,
            tauxSource: o.tauxSource,
            tauxDate: o.tauxDate,
            montantGroupe: o.montantGroupe,
            partAutreBp: o.partAutreBp,
            date,
            mensuelle: false,
            origineId: o.id,
            statut: "ACCEPTEE",
            reponduParId: o.reponduParId,
            reponduLe: now,
          },
        ],
        skipDuplicates: true,
      });
      if (r.count) {
        n++;
        await db.journalEntry.create({ data: { groupId: o.groupId, actorId: null, type: "depense.occurrence", payload: { origine: o.id, date } } });
      }
    }
  }
  return n;
}
