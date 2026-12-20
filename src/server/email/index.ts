import "server-only";
import { expediteurDepuisEnv, type EmailSender } from "@/lib/email";

export { OUTBOX_DIR, type EmailMessage, type EmailSender } from "@/lib/email";

let sender: EmailSender | null = null;

export function getEmailSender(): EmailSender {
  sender ??= expediteurDepuisEnv();
  return sender;
}

/** Pour les tests : remplacer le fournisseur. */
export function setEmailSender(s: EmailSender | null): void {
  sender = s;
}
