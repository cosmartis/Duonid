/**
 * Jetons, codes et hachages. Sans dépendance au serveur web : utilisable aussi par le worker.
 * Le secret vient de AUTH_SECRET (fichier .env), jamais du code.
 */
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Variable d'environnement manquante : AUTH_SECRET (voir .env.example)");
  if (s.length < 32) throw new Error("AUTH_SECRET doit contenir au moins 32 caractères.");
  return s;
}

/** Jeton aléatoire (256 bits), pour les sessions et les liens. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Code à 6 chiffres. */
export function randomCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** Hachage avec sel serveur : ce qui est stocké en base ne permet pas de retrouver le jeton. */
export function hashSecret(value: string, purpose: string): string {
  return createHmac("sha256", authSecret()).update(`${purpose}:${value}`).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
