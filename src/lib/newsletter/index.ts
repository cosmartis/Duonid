/**
 * Inscription à la newsletter derrière une interface remplaçable.
 * - « fichier » : version factice (développement et tests), garde les inscrits en mémoire ;
 * - « brevo » : API Contacts de Brevo (POST /v3/contacts, puis retrait d'une liste).
 * Aucune adresse n'est écrite dans les journaux, ni dans les messages d'erreur.
 */

export interface NewsletterContact {
  email: string;
  prenom?: string | null;
}

export interface Newsletter {
  inscrire(contact: NewsletterContact): Promise<void>;
  desinscrire(email: string): Promise<void>;
}

/** Version factice : les inscrits sont gardés en mémoire, pour les tests. */
export class NewsletterFactice implements Newsletter {
  readonly inscrits = new Map<string, NewsletterContact>();
  async inscrire(contact: NewsletterContact): Promise<void> {
    this.inscrits.set(contact.email.toLowerCase(), contact);
  }
  async desinscrire(email: string): Promise<void> {
    this.inscrits.delete(email.toLowerCase());
  }
}

const API = "https://api.brevo.com/v3";

export class BrevoNewsletter implements Newsletter {
  constructor(
    private apiKey: string,
    private listId: number,
    private doFetch: typeof fetch = fetch,
  ) {}

  private headers() {
    return { "api-key": this.apiKey, "content-type": "application/json", accept: "application/json" };
  }

  async inscrire({ email, prenom }: NewsletterContact): Promise<void> {
    const res = await this.doFetch(`${API}/contacts`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        email: email.toLowerCase(),
        ...(prenom ? { attributes: { PRENOM: prenom } } : {}),
        listIds: [this.listId],
        // Contact déjà connu de Brevo : il est ajouté à la liste au lieu d'être refusé.
        updateEnabled: true,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    // 201 : créé ; 204 : contact existant mis à jour.
    if (res.status !== 201 && res.status !== 204) throw new Error(`brevo_newsletter_${res.status}`);
  }

  async desinscrire(email: string): Promise<void> {
    const res = await this.doFetch(`${API}/contacts/lists/${this.listId}/contacts/remove`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ emails: [email.toLowerCase()] }),
      signal: AbortSignal.timeout(15_000),
    });
    // 400 ou 404 : le contact n'était pas (ou plus) dans la liste. Le résultat voulu est atteint.
    if (res.status === 400 || res.status === 404) return;
    if (!res.ok) throw new Error(`brevo_newsletter_${res.status}`);
  }
}

/** Fournisseur choisi par la configuration (NEWSLETTER_PROVIDER). */
export function newsletterDepuisEnv(e: NodeJS.ProcessEnv = process.env): Newsletter {
  const provider = e.NEWSLETTER_PROVIDER ?? "fichier";
  if (provider === "fichier") {
    if (e.NODE_ENV === "production") throw new Error("La newsletter factice est interdite en production.");
    return new NewsletterFactice();
  }
  if (provider === "brevo") {
    if (!e.BREVO_API_KEY) throw new Error("Variable d'environnement manquante : BREVO_API_KEY (voir .env.example)");
    const listId = Number(e.BREVO_NEWSLETTER_LIST_ID);
    if (!Number.isInteger(listId) || listId < 1) {
      throw new Error("Variable d'environnement manquante : BREVO_NEWSLETTER_LIST_ID (voir .env.example)");
    }
    return new BrevoNewsletter(e.BREVO_API_KEY, listId);
  }
  throw new Error(`Fournisseur de newsletter inconnu : ${provider}`);
}
