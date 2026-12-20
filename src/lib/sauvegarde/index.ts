/**
 * Sauvegarde quotidienne de la base : pg_dump, chiffrement AES-256-GCM, copie hors du serveur
 * (stockage compatible S3 distinct de celui de l'appli), 30 jours conservés. Restauration complète.
 * La clé (SAUVEGARDE_CLE) vit seulement dans .env et dans le coffre de Hamid : sans elle, rien n'est lisible.
 * Aucun contenu de la base n'est écrit dans les journaux.
 */
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { StockageLocal, StockageS3, type Stockage } from "../stockage";

const ENTETE = Buffer.from("DNSV1");
export const JOURS_CONSERVES = 30;

export function chiffrer(data: Buffer, cle: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle, iv);
  const corps = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([ENTETE, iv, corps, c.getAuthTag()]);
}

export function dechiffrer(data: Buffer, cle: Buffer): Buffer {
  if (!data.subarray(0, ENTETE.length).equals(ENTETE)) throw new Error("Fichier de sauvegarde inconnu");
  const iv = data.subarray(ENTETE.length, ENTETE.length + 12);
  const tag = data.subarray(data.length - 16);
  const d = createDecipheriv("aes-256-gcm", cle, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data.subarray(ENTETE.length + 12, data.length - 16)), d.final()]);
}

export function cleDepuisEnv(e: NodeJS.ProcessEnv = process.env): Buffer {
  const b = Buffer.from(e.SAUVEGARDE_CLE ?? "", "base64");
  if (b.length !== 32) throw new Error("SAUVEGARDE_CLE doit faire 32 octets en base64 (voir .env.example)");
  return b;
}

/** Stockage des sauvegardes : jamais le même que celui de l'appli, pour une vraie copie hors du serveur. */
export function stockageSauvegardeDepuisEnv(e: NodeJS.ProcessEnv = process.env): Stockage {
  if ((e.SAUVEGARDE ?? "local") === "local") {
    if (e.NODE_ENV === "production") throw new Error("En production, les sauvegardes vont hors du serveur (SAUVEGARDE=s3).");
    return new StockageLocal();
  }
  const need = ["SAUVEGARDE_S3_ENDPOINT", "SAUVEGARDE_S3_REGION", "SAUVEGARDE_S3_BUCKET", "SAUVEGARDE_S3_ACCESS_KEY_ID", "SAUVEGARDE_S3_SECRET_ACCESS_KEY"];
  for (const n of need) if (!e[n]) throw new Error(`Variable d'environnement manquante : ${n} (voir .env.example)`);
  return new StockageS3({
    endpoint: e.SAUVEGARDE_S3_ENDPOINT!,
    region: e.SAUVEGARDE_S3_REGION!,
    bucket: e.SAUVEGARDE_S3_BUCKET!,
    accessKeyId: e.SAUVEGARDE_S3_ACCESS_KEY_ID!,
    secretAccessKey: e.SAUVEGARDE_S3_SECRET_ACCESS_KEY!,
  });
}

/** Paramètres libpq tirés de l'adresse de la base : le mot de passe passe par l'environnement, jamais en argument. */
export function envPostgres(url: string): Record<string, string> {
  const u = new URL(url);
  return {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
  };
}

function lancer(cmd: string, args: string[], env: Record<string, string>): Promise<Buffer> {
  return new Promise((ok, ko) => {
    const p = spawn(cmd, args, { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", ko);
    // Message d'erreur de l'outil seulement (jamais le contenu de la base).
    p.on("close", (code) => (code === 0 ? ok(Buffer.concat(out)) : ko(new Error(`${cmd} a échoué (${code}) : ${err.slice(0, 300)}`))));
  });
}

export const cleDuJour = (jour: string) => `sauvegardes/${jour}-base.enc`;

function jourUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Sauvegarde du jour, puis effacement de celles qui dépassent 30 jours. Retourne la clé et la taille. */
export async function sauvegarder(v: { databaseUrl: string; stockage: Stockage; cle: Buffer; maintenant?: Date }) {
  const maintenant = v.maintenant ?? new Date();
  const dump = await lancer("pg_dump", ["--format=custom", "--no-owner", "--no-acl"], envPostgres(v.databaseUrl));
  const chiffre = chiffrer(dump, v.cle);
  const cle = cleDuJour(jourUtc(maintenant));
  await v.stockage.put(cle, chiffre, "application/octet-stream");
  // Vérification immédiate : la copie se relit et se déchiffre.
  const relu = await v.stockage.get(cle);
  if (!relu || !dechiffrer(relu.data, v.cle).equals(dump)) throw new Error("La sauvegarde relue ne correspond pas");
  for (let j = JOURS_CONSERVES + 1; j <= JOURS_CONSERVES + 15; j++) {
    await v.stockage.delete(cleDuJour(jourUtc(new Date(maintenant.getTime() - j * 864e5)))).catch(() => undefined);
  }
  return { cle, taille: chiffre.length };
}

/** Restauration complète d'une sauvegarde dans la base cible (remplace son contenu). */
export async function restaurer(v: { jour: string; cibleUrl: string; stockage: Stockage; cle: Buffer }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.jour)) throw new Error("Date attendue : AAAA-MM-JJ");
  const f = await v.stockage.get(cleDuJour(v.jour));
  if (!f) throw new Error(`Aucune sauvegarde pour le ${v.jour}`);
  const dossier = await mkdtemp(path.join(tmpdir(), "restauration-"));
  try {
    const fichier = path.join(dossier, "base.dump");
    await writeFile(fichier, dechiffrer(f.data, v.cle), { mode: 0o600 });
    await lancer("pg_restore", ["--clean", "--if-exists", "--no-owner", "--no-acl", "--single-transaction", `--dbname=${envPostgres(v.cibleUrl).PGDATABASE}`, fichier], envPostgres(v.cibleUrl));
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

/** Nombre de lignes de chaque table du schéma public (pour comparer une restauration à l'original). */
export async function compterLignes(url: string): Promise<Record<string, number>> {
  const { Client } = await import("pg");
  const c = new Client(envConnexion(url));
  await c.connect();
  try {
    const tables = await c.query<{ t: string }>("select tablename as t from pg_tables where schemaname = 'public' order by 1");
    const out: Record<string, number> = {};
    for (const { t } of tables.rows) out[t] = Number((await c.query(`select count(*)::int as n from public."${t.replace(/"/g, '""')}"`)).rows[0].n);
    return out;
  } finally {
    await c.end();
  }
}

function envConnexion(url: string) {
  const e = envPostgres(url);
  return { host: e.PGHOST, port: Number(e.PGPORT), user: e.PGUSER, password: e.PGPASSWORD, database: e.PGDATABASE };
}

/**
 * Test de restauration complète : la sauvegarde du jour est restaurée dans une base temporaire,
 * chaque table est comparée à l'original, puis la base temporaire est supprimée.
 */
export async function testerRestauration(v: { databaseUrl: string; jour: string; stockage: Stockage; cle: Buffer }) {
  const { Client } = await import("pg");
  const nom = `restauration_test_${Date.now()}`;
  const admin = new Client(envConnexion(v.databaseUrl));
  await admin.connect();
  await admin.query(`create database ${nom}`);
  try {
    const cible = new URL(v.databaseUrl);
    cible.pathname = `/${nom}`;
    cible.search = "";
    await restaurer({ jour: v.jour, cibleUrl: cible.toString(), stockage: v.stockage, cle: v.cle });
    const [a, b] = await Promise.all([compterLignes(v.databaseUrl), compterLignes(cible.toString())]);
    const ecarts = Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);
    return { tables: Object.keys(b).length, lignes: Object.values(b).reduce((s, n) => s + n, 0), ecarts };
  } finally {
    await admin.query(`drop database if exists ${nom} with (force)`);
    await admin.end();
  }
}
