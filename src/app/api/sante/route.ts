import { db } from "@/server/db";

/**
 * Contrôle de santé pour la surveillance externe (alerte e-mail à Hamid).
 * 200 si la base répond et qu'une sauvegarde a moins de 26 heures ; 503 sinon.
 * Ne donne que des états, aucune donnée.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  let base = false;
  let sauvegarde: "ok" | "ancienne" | "aucune" | "inconnue" = "inconnue";
  try {
    await db.$queryRaw`select 1`;
    base = true;
    const derniere = await db.sauvegarde.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    sauvegarde = !derniere ? "aucune" : Date.now() - derniere.createdAt.getTime() < 26 * 3600 * 1000 ? "ok" : "ancienne";
  } catch {
    base = false;
  }
  // Avant la première nuit sur le serveur, l'absence de sauvegarde peut être tolérée (SANTE_SANS_SAUVEGARDE=1).
  const sauvegardeOk = sauvegarde === "ok" || (sauvegarde === "aucune" && process.env.SANTE_SANS_SAUVEGARDE === "1");
  const ok = base && sauvegardeOk;
  return Response.json({ ok, base, sauvegarde }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
