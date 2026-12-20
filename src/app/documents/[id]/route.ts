import { getCurrentUser } from "@/server/session";
import { lireDocument } from "@/server/documents";
import { AppError } from "@/server/errors";

/** Document : lien court, signé et lié à la session. Original pour le propriétaire, copie avec filigrane sinon. */
export async function GET(req: Request, ctx: RouteContext<"/documents/[id]">) {
  const { id } = await ctx.params;
  const u = new URL(req.url);
  const mode = u.searchParams.get("m") ?? "";
  try {
    const f = await lireDocument(await getCurrentUser(), id, mode, u.searchParams.get("e") ?? "", u.searchParams.get("s") ?? "");
    return new Response(new Uint8Array(f.data), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `${mode === "telecharger" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.nom)}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return new Response(null, { status: e instanceof AppError && (e.status === 401 || e.status === 403) ? e.status : 404 });
  }
}
