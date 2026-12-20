import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../env";

/**
 * Envoi d'e-mails derrière une interface remplaçable.
 * - « fichier » : version factice pour le développement et les tests,
 *   écrit chaque e-mail dans .outbox/ (jamais dans les journaux).
 * - Brevo sera branché à l'étape 3, après lecture de sa documentation officielle.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Catégorie, pour les limites et les statistiques (sans donnée personnelle). */
  kind: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export const OUTBOX_DIR = path.join(process.cwd(), ".outbox");

class FileOutbox implements EmailSender {
  async send(message: EmailMessage): Promise<void> {
    await mkdir(OUTBOX_DIR, { recursive: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
    await writeFile(
      path.join(OUTBOX_DIR, name),
      JSON.stringify({ from: env.emailFrom, ...message, sentAt: new Date().toISOString() }, null, 2),
    );
  }
}

let sender: EmailSender | null = null;

export function getEmailSender(): EmailSender {
  if (sender) return sender;
  switch (env.emailProvider) {
    case "fichier":
      if (env.isProduction) throw new Error("La boîte factice est interdite en production.");
      sender = new FileOutbox();
      return sender;
    default:
      throw new Error(`Fournisseur d'e-mail inconnu : ${env.emailProvider}`);
  }
}

/** Pour les tests : remplacer le fournisseur. */
export function setEmailSender(s: EmailSender | null): void {
  sender = s;
}
