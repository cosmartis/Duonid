import { getCurrentUser } from "@/server/session";
import { creerReleve, type TypeReleve } from "@/server/releve";
import { AppError } from "@/server/errors";

/** Relevé PDF : lecture seule, réservé aux parents du groupe. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  try {
    const r = await creerReleve(
      await getCurrentUser(),
      u.searchParams.get("g") ?? "",
      (u.searchParams.get("type") ?? "depenses") as TypeReleve,
      u.searchParams.get("du") ?? "",
      u.searchParams.get("au") ?? "",
    );
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${r.nom}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response(null, { status: e.status });
    console.error("releve_echec", e instanceof Error ? e.name : "inconnu");
    return new Response(null, { status: 500 });
  }
}
