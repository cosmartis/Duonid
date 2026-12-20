/**
 * Notifications push (Web Push, clés VAPID) derrière une interface remplaçable.
 * - « fichier » : version factice (développement et tests), écrit chaque notification dans .outbox/ ;
 * - « webpush » : envoi réel, chiffré de bout en bout jusqu'au téléphone (bibliothèque web-push).
 * Sans clés VAPID en production, le push est désactivé et l'e-mail prend le relais.
 * Aucun contenu de notification n'est écrit dans les journaux.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { sendNotification, WebPushError } from "web-push";

export interface AbonnementPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface NotificationPush {
  titre: string;
  texte: string;
  /** Chemin dans l'appli ouvert au toucher (toujours relatif). */
  url: string;
  /** Regroupe les notifications d'une même demande. */
  tag?: string;
  urgent?: boolean;
}

/** « ok » : remis au service ; « expire » : abonnement à supprimer. Toute autre erreur est levée. */
export type ResultatPush = "ok" | "expire";

export interface PushSender {
  /** Clé publique VAPID à donner au navigateur. */
  clePublique: string;
  envoyer(a: AbonnementPush, n: NotificationPush): Promise<ResultatPush>;
}

const OUTBOX_DIR = path.join(process.cwd(), ".outbox");

export class PushFichier implements PushSender {
  /** Clé de démonstration valide (point P-256), jamais utilisée pour un vrai envoi. */
  clePublique = "BB4YUy_UdUwC8wQdnHXOszuD_9gax85P6ILMscmLxYlupGwxHE4v9A3ZajZT5uRURdMt_khuztdcepDGoYiBwKM";
  async envoyer(a: AbonnementPush, n: NotificationPush): Promise<ResultatPush> {
    if (a.endpoint.includes("expire")) return "expire";
    await mkdir(OUTBOX_DIR, { recursive: true });
    const name = `push-${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
    await writeFile(path.join(OUTBOX_DIR, name), JSON.stringify({ push: true, endpoint: a.endpoint, ...n }, null, 2));
    return "ok";
  }
}

export class PushWeb implements PushSender {
  constructor(
    public clePublique: string,
    private clePrivee: string,
    private sujet: string,
  ) {}
  async envoyer(a: AbonnementPush, n: NotificationPush): Promise<ResultatPush> {
    try {
      await sendNotification(
        { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
        JSON.stringify({ titre: n.titre, texte: n.texte, url: n.url, tag: n.tag }),
        {
          vapidDetails: { subject: this.sujet, publicKey: this.clePublique, privateKey: this.clePrivee },
          TTL: 24 * 3600,
          urgency: n.urgent ? "high" : "normal",
          timeout: 10_000,
        },
      );
      return "ok";
    } catch (e) {
      // 404 et 410 : l'appareil s'est désabonné ou l'appli a été supprimée.
      if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) return "expire";
      throw e;
    }
  }
}

/** null : push désactivé (production sans clés). */
export function pushDepuisEnv(): PushSender | null {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const sujet = process.env.VAPID_SUBJECT;
  if (pub && priv && sujet) return new PushWeb(pub, priv, sujet);
  if (process.env.NODE_ENV === "production" && process.env.PUSH !== "fichier") return null;
  return new PushFichier();
}
