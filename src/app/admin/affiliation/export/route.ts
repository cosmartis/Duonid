import { getCurrentUser } from "@/server/session";
import { exportVersementsAdmin } from "@/server/affiliation";
import { AppError } from "@/server/errors";

/** Liste des virements à faire (administrateur seulement). */
export async function GET() {
  try {
    const csv = await exportVersementsAdmin(await getCurrentUser());
    return new Response(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store", "Content-Disposition": 'attachment; filename="versements.csv"' },
    });
  } catch (e) {
    return new Response(null, { status: e instanceof AppError && e.status === 401 ? 401 : 404 });
  }
}
