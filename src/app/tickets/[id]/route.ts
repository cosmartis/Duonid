import { getCurrentUser } from "@/server/session";
import { lireTicket } from "@/server/argent";
import { UnauthenticatedError } from "@/server/errors";

/** Photo d'un ticket : lien court, signé et lié à la session. */
export async function GET(req: Request, ctx: RouteContext<"/tickets/[id]">) {
  const { id } = await ctx.params;
  const u = new URL(req.url);
  try {
    const f = await lireTicket(await getCurrentUser(), id, u.searchParams.get("e") ?? "", u.searchParams.get("s") ?? "");
    return new Response(new Uint8Array(f.data), {
      headers: { "Content-Type": f.type, "Cache-Control": "private, no-store", "Content-Disposition": "inline" },
    });
  } catch (e) {
    if (e instanceof UnauthenticatedError) return new Response(null, { status: 401 });
    return new Response(null, { status: 404 });
  }
}
