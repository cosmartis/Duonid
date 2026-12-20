/**
 * Envoi d'e-mails derrière une interface remplaçable, utilisable par le serveur web et le worker.
 * - « fichier » : version factice (développement et tests), écrit chaque e-mail dans .outbox/ ;
 * - « brevo » : API transactionnelle de Brevo (POST https://api.brevo.com/v3/smtp/email, en-tête api-key).
 * Aucun contenu d'e-mail n'est écrit dans les journaux.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Catégorie, pour les limites et les statistiques (sans donnée personnelle). */
  kind: string;
  /** Adresse de réponse (tickets d'aide). */
  replyTo?: string;
  /** Clé qui évite un double envoi si la tâche est rejouée. */
  idempotencyKey?: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export const OUTBOX_DIR = path.join(process.cwd(), ".outbox");

export class FileOutbox implements EmailSender {
  constructor(private from: string) {}
  async send(message: EmailMessage): Promise<void> {
    await mkdir(OUTBOX_DIR, { recursive: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
    await writeFile(
      path.join(OUTBOX_DIR, name),
      JSON.stringify({ from: this.from, ...message, sentAt: new Date().toISOString() }, null, 2),
    );
  }
}

/** « Nom <adresse> » ou « adresse ». */
export function parseFrom(from: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1] || undefined, email: m[2] } : { email: from.trim() };
}

export class BrevoSender implements EmailSender {
  constructor(
    private apiKey: string,
    private from: string,
    private doFetch: typeof fetch = fetch,
  ) {}
  async send(message: EmailMessage): Promise<void> {
    const res = await this.doFetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": this.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: parseFrom(this.from),
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        htmlContent: message.html ?? `<pre style="font-family:inherit;white-space:pre-wrap">${escapeHtml(message.text)}</pre>`,
        tags: [message.kind],
        ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
        ...(message.idempotencyKey ? { headers: { IdempotencyKey: message.idempotencyKey } } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    // Brevo répond 201 si l'e-mail est accepté. Le corps d'erreur n'est jamais journalisé (il peut contenir l'adresse).
    if (res.status !== 201 && res.status !== 202) throw new Error(`brevo_${res.status}`);
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Fournisseur choisi par la configuration (EMAIL_PROVIDER). */
export function expediteurDepuisEnv(e: NodeJS.ProcessEnv = process.env): EmailSender {
  const from = e.EMAIL_FROM;
  if (!from) throw new Error("Variable d'environnement manquante : EMAIL_FROM (voir .env.example)");
  const provider = e.EMAIL_PROVIDER ?? "fichier";
  if (provider === "fichier") {
    if (e.NODE_ENV === "production") throw new Error("La boîte factice est interdite en production.");
    return new FileOutbox(from);
  }
  if (provider === "brevo") {
    if (!e.BREVO_API_KEY) throw new Error("Variable d'environnement manquante : BREVO_API_KEY (voir .env.example)");
    return new BrevoSender(e.BREVO_API_KEY, from);
  }
  throw new Error(`Fournisseur d'e-mail inconnu : ${provider}`);
}
