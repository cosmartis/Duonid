import { getPaiementParentsFournisseur, traiterEvenementConnect } from "@/server/paiement-parents";

/** Webhook Connect (comptes des parents) : signature vérifiée, chaque événement traité une seule fois. */
export async function POST(req: Request) {
  const p = await getPaiementParentsFournisseur();
  const e = await p.lireEvenement(await req.text(), req.headers.get("stripe-signature"));
  if (!e) return new Response(null, { status: 400 });
  try {
    await traiterEvenementConnect(e);
  } catch (err) {
    console.error("connect_evenement_echec", err instanceof Error ? err.name : "inconnu");
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}
