/**
 * Paiement de l'abonnement derrière une interface remplaçable (section 4) :
 * - « factice » : pour le développement et les tests, aucune carte, aucun argent ;
 * - « stripe » : Stripe Billing (page de paiement, portail client, factures, webhooks signés).
 * Les taxes restent dans ce module : Stripe Tax ou un revendeur officiel pourra s'y brancher
 * sans toucher au reste (décision de Hamid avec un professionnel avant un deuxième pays).
 */
import type Stripe from "stripe";

export type Intervalle = "month" | "year";

export interface OuvertureAbonnement {
  abonnementId: string;
  libelle: string;
  montant: number;
  devise: string;
  intervalle: Intervalle;
  email: string;
  locale: string;
  /** Premier prélèvement à cette date (fin d'essai), sinon tout de suite. */
  premierPaiementLe: Date | null;
  clientId: string | null;
  retourUrl: string;
  annulUrl: string;
}

export interface Programmation {
  abonnementId: string;
  libelle: string;
  clientId: string;
  montant: number;
  devise: string;
  intervalle: Intervalle;
  /** Date de début : la fin de la période déjà payée. Rien n'est prélevé avant. */
  debut: Date;
}

/** Événement normalisé, déjà vérifié (signature). */
export type EvenementPaiement =
  | { id: string; type: "souscrit"; abonnementId: string; clientId: string | null; fournisseurId: string | null }
  | {
      id: string;
      type: "paye";
      abonnementId: string | null;
      fournisseurId: string | null;
      reference: string;
      montant: number;
      /** Part de taxe incluse dans le montant (TVA ou taxe locale), pour calculer le hors taxes. */
      taxe: number;
      devise: string;
      debut: Date;
      fin: Date;
    }
  | {
      /** Remboursement ou contestation d'un paiement déjà reçu : une nouvelle ligne, jamais une réécriture. */
      id: string;
      type: "rembourse";
      reference: string;
      /** Référence du paiement concerné (facture). */
      paiementReference: string | null;
      paymentIntent?: string | null;
      montant: number;
      motif: "remboursement" | "contestation";
    }
  | { id: string; type: "echec"; abonnementId: string | null; fournisseurId: string | null }
  | { id: string; type: "arret"; abonnementId: string | null; fournisseurId: string | null; finPeriode: boolean }
  | { id: string; type: "termine"; abonnementId: string | null; fournisseurId: string | null }
  | { id: string; type: "ignore" };

export interface Paiement {
  readonly nom: "factice" | "stripe";
  ouvrir(o: OuvertureAbonnement): Promise<{ url: string; fournisseurId: string | null }>;
  programmer(p: Programmation): Promise<{ fournisseurId: string | null }>;
  arreterFinPeriode(fournisseurId: string | null): Promise<void>;
  /** Annule un arrêt demandé, avant la fin de la période. */
  reprendre(fournisseurId: string | null): Promise<void>;
  /** Annule un abonnement programmé qui n'a pas encore commencé. */
  annulerProgramme(fournisseurId: string | null): Promise<void>;
  portail(clientId: string, retourUrl: string): Promise<string | null>;
  lireEvenement(corps: string, signature: string | null): Promise<EvenementPaiement | null>;
}

/** Ajoute des mois ou des années en UTC, au dernier jour du mois si besoin (31 janvier + 1 mois = 28 ou 29 février). */
export function ajouterPeriode(d: Date, intervalle: Intervalle, n = 1): Date {
  const mois = intervalle === "year" ? 12 * n : n;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + mois;
  const dernier = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), dernier), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
}

/* ------------------------------------------------------------------ */
/* Version factice                                                     */
/* ------------------------------------------------------------------ */

export class PaiementFactice implements Paiement {
  readonly nom = "factice" as const;
  async ouvrir(o: OuvertureAbonnement) {
    return { url: `/abonnement/factice/${o.abonnementId}`, fournisseurId: null };
  }
  async programmer() {
    return { fournisseurId: null };
  }
  async arreterFinPeriode() {}
  async reprendre() {}
  async annulerProgramme() {}
  async portail() {
    return null;
  }
  async lireEvenement(): Promise<EvenementPaiement | null> {
    return null; // la version factice n'a pas de webhook : elle appelle le traitement directement.
  }
}

/* ------------------------------------------------------------------ */
/* Stripe                                                              */
/* ------------------------------------------------------------------ */

export class PaiementStripe implements Paiement {
  readonly nom = "stripe" as const;
  constructor(
    private readonly stripe: Stripe,
    private readonly webhookSecret: string,
    private readonly taxeAuto: boolean,
  ) {}

  async ouvrir(o: OuvertureAbonnement) {
    const essai = o.premierPaiementLe && o.premierPaiementLe.getTime() > Date.now() + 49 * 3600_000 ? Math.floor(o.premierPaiementLe.getTime() / 1000) : undefined;
    const s = await this.stripe.checkout.sessions.create({
      mode: "subscription",
      ...(o.clientId ? { customer: o.clientId } : { customer_email: o.email }),
      locale: (o.locale.split("-")[0] as Stripe.Checkout.SessionCreateParams.Locale) ?? "auto",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: o.devise.toLowerCase(),
            unit_amount: o.montant,
            recurring: { interval: o.intervalle },
            product_data: { name: o.libelle },
          },
        },
      ],
      success_url: o.retourUrl,
      cancel_url: o.annulUrl,
      client_reference_id: o.abonnementId,
      metadata: { abonnementId: o.abonnementId },
      subscription_data: { metadata: { abonnementId: o.abonnementId }, ...(essai ? { trial_end: essai } : {}) },
      ...(this.taxeAuto ? { automatic_tax: { enabled: true } } : {}),
    });
    if (!s.url) throw new Error("Stripe n'a pas donné de page de paiement");
    return { url: s.url, fournisseurId: null };
  }

  async programmer(p: Programmation) {
    // Nouvel abonnement qui ne prélève rien avant la fin de la période déjà payée.
    const produit = await this.stripe.products.create({ name: p.libelle });
    const sub = await this.stripe.subscriptions.create({
      customer: p.clientId,
      items: [{ price_data: { currency: p.devise.toLowerCase(), unit_amount: p.montant, recurring: { interval: p.intervalle }, product: produit.id } }],
      trial_end: Math.floor(p.debut.getTime() / 1000),
      metadata: { abonnementId: p.abonnementId },
      ...(this.taxeAuto ? { automatic_tax: { enabled: true } } : {}),
    });
    return { fournisseurId: sub.id };
  }

  async arreterFinPeriode(fournisseurId: string | null) {
    if (fournisseurId) await this.stripe.subscriptions.update(fournisseurId, { cancel_at_period_end: true });
  }

  async reprendre(fournisseurId: string | null) {
    if (fournisseurId) await this.stripe.subscriptions.update(fournisseurId, { cancel_at_period_end: false });
  }

  async annulerProgramme(fournisseurId: string | null) {
    if (fournisseurId) await this.stripe.subscriptions.cancel(fournisseurId);
  }

  async portail(clientId: string, retourUrl: string) {
    const s = await this.stripe.billingPortal.sessions.create({ customer: clientId, return_url: retourUrl });
    return s.url;
  }

  async lireEvenement(corps: string, signature: string | null): Promise<EvenementPaiement | null> {
    if (!signature) return null;
    let e: Stripe.Event;
    try {
      e = this.stripe.webhooks.constructEvent(corps, signature, this.webhookSecret);
    } catch {
      return null;
    }
    const ev = evenementStripe(e);
    if (ev.type === "rembourse" && !ev.paiementReference && ev.paymentIntent) {
      // Retrouve la facture payée par ce paiement.
      const l = await this.stripe.invoicePayments.list({ payment: { type: "payment_intent", payment_intent: ev.paymentIntent }, limit: 1 });
      return { ...ev, paiementReference: idDe(l.data[0]?.invoice as string | { id: string } | null) };
    }
    return ev;
  }
}

const idDe = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : (x?.id ?? null));

/** Traduit un événement Stripe en événement DuoNid. */
export function evenementStripe(e: Stripe.Event): EvenementPaiement {
  switch (e.type) {
    case "checkout.session.completed": {
      const s = e.data.object;
      const abonnementId = s.metadata?.abonnementId ?? s.client_reference_id;
      if (!abonnementId) return { id: e.id, type: "ignore" };
      return { id: e.id, type: "souscrit", abonnementId, clientId: idDe(s.customer), fournisseurId: idDe(s.subscription) };
    }
    case "invoice.paid": {
      const i = e.data.object;
      const sd = i.parent?.subscription_details;
      const ligne = i.lines.data[0];
      if (!sd || !ligne) return { id: e.id, type: "ignore" };
      return {
        id: e.id,
        type: "paye",
        abonnementId: sd.metadata?.abonnementId ?? null,
        fournisseurId: idDe(sd.subscription),
        reference: i.id!,
        montant: i.amount_paid,
        taxe: (i.total_taxes ?? []).reduce((n, t) => n + t.amount, 0),
        devise: i.currency.toUpperCase(),
        debut: new Date(ligne.period.start * 1000),
        fin: new Date(ligne.period.end * 1000),
      };
    }
    case "invoice.payment_failed": {
      const sd = e.data.object.parent?.subscription_details;
      return { id: e.id, type: "echec", abonnementId: sd?.metadata?.abonnementId ?? null, fournisseurId: idDe(sd?.subscription) };
    }
    case "customer.subscription.updated": {
      const s = e.data.object;
      return { id: e.id, type: "arret", abonnementId: s.metadata?.abonnementId ?? null, fournisseurId: s.id, finPeriode: Boolean(s.cancel_at_period_end || s.cancel_at) };
    }
    case "refund.created": {
      const r = e.data.object;
      if (r.status === "failed" || r.status === "canceled") return { id: e.id, type: "ignore" };
      return { id: e.id, type: "rembourse", reference: r.id, paiementReference: null, paymentIntent: idDe(r.payment_intent), montant: r.amount, motif: "remboursement" };
    }
    case "charge.dispute.created": {
      const d = e.data.object;
      return { id: e.id, type: "rembourse", reference: d.id, paiementReference: null, paymentIntent: idDe(d.payment_intent), montant: d.amount, motif: "contestation" };
    }
    case "customer.subscription.deleted": {
      const s = e.data.object;
      return { id: e.id, type: "termine", abonnementId: s.metadata?.abonnementId ?? null, fournisseurId: s.id };
    }
    default:
      return { id: e.id, type: "ignore" };
  }
}

export async function paiementDepuisEnv(e: NodeJS.ProcessEnv = process.env): Promise<Paiement> {
  const nom = e.PAIEMENT ?? "factice";
  if (nom === "stripe") {
    if (!e.STRIPE_SECRET_KEY || !e.STRIPE_WEBHOOK_SECRET) throw new Error("STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET sont nécessaires");
    const { default: StripeCtor } = await import("stripe");
    return new PaiementStripe(new StripeCtor(e.STRIPE_SECRET_KEY), e.STRIPE_WEBHOOK_SECRET, e.STRIPE_TAXE_AUTO === "1");
  }
  if (nom === "factice") {
    if (e.NODE_ENV === "production" && e.PAIEMENT_FACTICE_AUTORISE !== "1") throw new Error("Paiement factice interdit en production");
    return new PaiementFactice();
  }
  throw new Error(`Paiement inconnu : ${nom}`);
}
