import { agendaIcs } from "@/server/agenda";

/**
 * Abonnement d'agenda (Google, Apple) : lecture seule, rien n'est modifié par l'ouverture du lien.
 * Un lien coupé ou inconnu répond 404, sans dire lequel des deux.
 */
export async function GET(_: Request, { params }: RouteContext<"/agenda/[token]">) {
  const { token } = await params;
  const ics = await agendaIcs(token.replace(/\.ics$/, ""));
  if (!ics) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
