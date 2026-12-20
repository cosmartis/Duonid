import { getCurrentUser } from "@/server/session";
import { telechargerDossier } from "@/server/documents";
import { AppError } from "@/server/errors";

/** Tous les documents visibles, en un seul PDF. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  try {
    const f = await telechargerDossier(await getCurrentUser(), u.searchParams.get("g") ?? "", u.searchParams.get("e") ?? "", u.searchParams.get("s") ?? "");
    return new Response(new Uint8Array(f.data), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${f.nom}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return new Response(null, { status: e instanceof AppError && (e.status === 401 || e.status === 403) ? e.status : 404 });
  }
}
