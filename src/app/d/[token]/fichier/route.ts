import { ouvrirLienExterne } from "@/server/documents";
import { AppError } from "@/server/errors";

/** Ouverture par le destinataire : seulement en POST, avec le code (une simple visite ne consomme rien). */
export async function POST(req: Request, ctx: RouteContext<"/d/[token]/fichier">) {
  const { token } = await ctx.params;
  const form = await req.formData();
  const code = typeof form.get("code") === "string" ? (form.get("code") as string) : "";
  try {
    const f = await ouvrirLienExterne(token, code);
    return new Response(new Uint8Array(f.data), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${f.nom}"`,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (e) {
    const err = e instanceof AppError && e.status === 400 ? "code" : "invalide";
    return Response.redirect(new URL(`/d/${token}?${new URLSearchParams({ erreur: err }).toString()}`, req.url), 303);
  }
}
