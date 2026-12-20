import { db } from "@/server/db";
import { getPaiement } from "@/server/abonnement";
import { traiterEvenement } from "@/lib/abonnement";

/** Webhook du fournisseur de paiement : signature vérifiée, chaque événement traité une seule fois. */
export async function POST(req: Request) {
  const p = await getPaiement();
  const corps = await req.text();
  const e = await p.lireEvenement(corps, req.headers.get("stripe-signature"));
  if (!e) return new Response(null, { status: 400 });
  try {
    await traiterEvenement(db, p, e);
  } catch (err) {
    console.error("paiement_evenement_echec", err instanceof Error ? err.name : "inconnu");
    return new Response(null, { status: 500 }); // le fournisseur réessaiera
  }
  return new Response(null, { status: 200 });
}
