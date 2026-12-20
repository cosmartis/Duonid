import { headers } from "next/headers";
import { getCurrentUser } from "@/server/session";
import { visiterLienAffilie } from "@/server/affiliation";

/** Lien d'affilié : compte le clic (sans cookie) et envoie vers l'inscription avec le code. */
export async function GET(req: Request, ctx: RouteContext<"/a/[code]">) {
  const { code } = await ctx.params;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
  const cible = /^[a-z0-9]{1,24}$/.test(code) ? await visiterLienAffilie(code, ip, await getCurrentUser()) : "/connexion";
  return Response.redirect(new URL(cible, req.url), 303);
}
