/**
 * Paiement entre parents (interrupteur PAIEMENT_PARENTS), derrière une interface remplaçable.
 * Stripe Connect en « paiement direct » : le paiement est créé sur le compte du parent qui reçoit,
 * l'argent ne passe jamais par un compte de la plateforme. Aucune commission n'est prélevée.
 */
import type Stripe from "stripe";

export type EvenementConnect =
  | { id: string; type: "compte"; compteId: string; pret: boolean }
  | { id: string; type: "paye"; paiementParentId: string; fournisseurId: string }
  | { id: string; type: "echoue"; paiementParentId: string }
  | { id: string; type: "ignore" };

export interface PaiementParents {
  readonly nom: "factice" | "stripe";
  creerCompte(v: { pays: string; email: string }): Promise<{ compteId: string }>;
  lienInscription(compteId: string, retourUrl: string, rafraichirUrl: string): Promise<string>;
  compteEstPret(compteId: string): Promise<boolean>;
  ouvrirPaiement(v: { compteId: string; montant: number; devise: string; libelle: string; paiementParentId: string; retourUrl: string }): Promise<{ url: string; fournisseurId: string | null }>;
  lireEvenement(corps: string, signature: string | null): Promise<EvenementConnect | null>;
}

/** Version factice : comptes prêts tout de suite, paiement confirmé sur une page de l'application. */
export class PaiementParentsFactice implements PaiementParents {
  readonly nom = "factice" as const;
  async creerCompte() {
    return { compteId: `acct_factice_${Math.random().toString(36).slice(2, 12)}` };
  }
  async lienInscription(compteId: string, retourUrl: string) {
    return `${retourUrl}${retourUrl.includes("?") ? "&" : "?"}compte=${encodeURIComponent(compteId)}`;
  }
  async compteEstPret() {
    return true;
  }
  async ouvrirPaiement(v: { paiementParentId: string }) {
    return { url: `/argent/payer/${v.paiementParentId}`, fournisseurId: null };
  }
  async lireEvenement() {
    return null;
  }
}

export class PaiementParentsStripe implements PaiementParents {
  readonly nom = "stripe" as const;
  constructor(
    private stripe: Stripe,
    private webhookSecret: string,
  ) {}

  async creerCompte(v: { pays: string; email: string }) {
    // Compte Express : Stripe vérifie l'identité du parent (KYC) pendant l'inscription.
    const a = await this.stripe.accounts.create({
      type: "express",
      country: v.pays,
      email: v.email,
      business_type: "individual",
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    });
    return { compteId: a.id };
  }

  async lienInscription(compteId: string, retourUrl: string, rafraichirUrl: string) {
    const l = await this.stripe.accountLinks.create({ account: compteId, return_url: retourUrl, refresh_url: rafraichirUrl, type: "account_onboarding" });
    return l.url;
  }

  async compteEstPret(compteId: string) {
    const a = await this.stripe.accounts.retrieve(compteId);
    return Boolean(a.charges_enabled);
  }

  async ouvrirPaiement(v: { compteId: string; montant: number; devise: string; libelle: string; paiementParentId: string; retourUrl: string }) {
    // Paiement direct sur le compte du parent qui reçoit (en-tête Stripe-Account).
    const s = await this.stripe.checkout.sessions.create(
      {
        mode: "payment",
        line_items: [{ quantity: 1, price_data: { currency: v.devise.toLowerCase(), unit_amount: v.montant, product_data: { name: v.libelle } } }],
        metadata: { paiementParentId: v.paiementParentId },
        payment_intent_data: { metadata: { paiementParentId: v.paiementParentId } },
        success_url: v.retourUrl,
        cancel_url: v.retourUrl,
      },
      { stripeAccount: v.compteId },
    );
    return { url: s.url!, fournisseurId: s.id };
  }

  async lireEvenement(corps: string, signature: string | null): Promise<EvenementConnect | null> {
    if (!signature) return null;
    let e: Stripe.Event;
    try {
      e = this.stripe.webhooks.constructEvent(corps, signature, this.webhookSecret);
    } catch {
      return null;
    }
    return evenementConnect(e);
  }
}

/** Événements reçus par le point d'arrivée Connect (comptes connectés). */
export function evenementConnect(e: Stripe.Event): EvenementConnect {
  switch (e.type) {
    case "account.updated": {
      const a = e.data.object;
      return { id: e.id, type: "compte", compteId: a.id, pret: Boolean(a.charges_enabled) };
    }
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = e.data.object;
      const id = s.metadata?.paiementParentId;
      if (!id || s.payment_status !== "paid") return { id: e.id, type: "ignore" };
      return { id: e.id, type: "paye", paiementParentId: id, fournisseurId: s.id };
    }
    case "checkout.session.async_payment_failed": {
      const id = e.data.object.metadata?.paiementParentId;
      return id ? { id: e.id, type: "echoue", paiementParentId: id } : { id: e.id, type: "ignore" };
    }
    default:
      return { id: e.id, type: "ignore" };
  }
}

export async function paiementParentsDepuisEnv(e: NodeJS.ProcessEnv = process.env): Promise<PaiementParents> {
  const nom = e.PAIEMENT ?? "factice";
  if (nom === "stripe") {
    if (!e.STRIPE_SECRET_KEY || !e.STRIPE_CONNECT_WEBHOOK_SECRET) throw new Error("STRIPE_SECRET_KEY ou STRIPE_CONNECT_WEBHOOK_SECRET manquant");
    const { default: StripeCtor } = await import("stripe");
    return new PaiementParentsStripe(new StripeCtor(e.STRIPE_SECRET_KEY), e.STRIPE_CONNECT_WEBHOOK_SECRET);
  }
  if (nom === "factice") {
    if (e.NODE_ENV === "production" && e.PAIEMENT_FACTICE_AUTORISE !== "1") throw new Error("Paiement factice interdit en production");
    return new PaiementParentsFactice();
  }
  throw new Error(`Paiement inconnu : ${nom}`);
}
