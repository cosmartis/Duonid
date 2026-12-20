import { getCurrentUser } from "@/server/session";
import { releveAffilie } from "@/server/affiliation";
import { AppError } from "@/server/errors";

export async function GET(req: Request) {
  const mois = new URL(req.url).searchParams.get("mois") ?? "";
  try {
    const pdf = await releveAffilie(await getCurrentUser(), mois);
    return new Response(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="commissions-${mois}.pdf"` },
    });
  } catch (e) {
    return new Response(null, { status: e instanceof AppError ? e.status : 500 });
  }
}
