/**
 * Chiffrement des documents : chaque fichier a sa propre clé (AES-256-GCM),
 * elle-même chiffrée par la clé principale, gardée hors de la base (DOCUMENTS_CLE_PRINCIPALE, dans .env).
 * Effacer la clé chiffrée rend le fichier illisible, sauvegardes comprises.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";

export function clePrincipale(e: NodeJS.ProcessEnv = process.env): Buffer {
  const v = e.DOCUMENTS_CLE_PRINCIPALE;
  if (v) {
    const k = Buffer.from(v, "base64");
    if (k.length !== 32) throw new Error("DOCUMENTS_CLE_PRINCIPALE doit faire 32 octets en base64.");
    return k;
  }
  if (e.NODE_ENV === "production") throw new Error("Variable d'environnement manquante : DOCUMENTS_CLE_PRINCIPALE");
  // Développement et tests : clé dérivée du secret local, jamais utilisée en production.
  if (!e.AUTH_SECRET) throw new Error("AUTH_SECRET manquant");
  return Buffer.from(hkdfSync("sha256", e.AUTH_SECRET, "duonid", "documents-dev", 32));
}

function scelle(cle: Buffer, clair: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle, iv);
  const ct = Buffer.concat([c.update(clair), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

function ouvre(cle: Buffer, scelle: Buffer): Buffer {
  const d = createDecipheriv("aes-256-gcm", cle, scelle.subarray(0, 12));
  d.setAuthTag(scelle.subarray(12, 28));
  return Buffer.concat([d.update(scelle.subarray(28)), d.final()]);
}

export function chiffrer(clair: Buffer, principale = clePrincipale()): { donnees: Buffer; cleChiffree: string } {
  const cle = randomBytes(32);
  return { donnees: scelle(cle, clair), cleChiffree: `${VERSION}:${scelle(principale, cle).toString("base64")}` };
}

export function dechiffrer(donnees: Buffer, cleChiffree: string, principale = clePrincipale()): Buffer {
  const [version, b64] = cleChiffree.split(":");
  if (version !== VERSION || !b64) throw new Error("cle_inconnue");
  return ouvre(ouvre(principale, Buffer.from(b64, "base64")), donnees);
}
