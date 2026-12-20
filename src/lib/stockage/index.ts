/**
 * Stockage des fichiers (photos de tickets, plus tard documents) derrière une interface remplaçable.
 * - « local » : dossier .stockage/, pour le développement et les tests seulement ;
 * - « s3 » : stockage compatible S3 dans l'Union européenne (identifiants dans .env).
 * Le serveur web ne garde aucun fichier sur son disque en production.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Stockage {
  put(cle: string, data: Buffer, type: string): Promise<void>;
  get(cle: string): Promise<{ data: Buffer; type: string } | null>;
  delete(cle: string): Promise<void>;
}

const DOSSIER = path.join(process.cwd(), ".stockage");

function cheminSur(cle: string): string {
  if (!/^[a-z0-9/_-]+(\.[a-z0-9]+)?$/i.test(cle) || cle.includes("..")) throw new Error("Clé de stockage invalide");
  return path.join(DOSSIER, cle);
}

export class StockageLocal implements Stockage {
  async put(cle: string, data: Buffer, type: string) {
    const p = cheminSur(cle);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, data);
    await writeFile(`${p}.type`, type);
  }
  async get(cle: string) {
    try {
      const p = cheminSur(cle);
      return { data: await readFile(p), type: await readFile(`${p}.type`, "utf8") };
    } catch {
      return null;
    }
  }
  async delete(cle: string) {
    const p = cheminSur(cle);
    await rm(p, { force: true });
    await rm(`${p}.type`, { force: true });
  }
}

export class StockageS3 implements Stockage {
  private client: Promise<import("@aws-sdk/client-s3").S3Client>;
  constructor(private cfg: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string }) {
    this.client = import("@aws-sdk/client-s3").then(
      ({ S3Client }) =>
        new S3Client({
          endpoint: cfg.endpoint,
          region: cfg.region,
          forcePathStyle: true,
          credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
        }),
    );
  }
  async put(cle: string, data: Buffer, type: string) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client).send(
      new PutObjectCommand({ Bucket: this.cfg.bucket, Key: cle, Body: data, ContentType: type, ServerSideEncryption: "AES256" }),
    );
  }
  async get(cle: string) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    try {
      const r = await (await this.client).send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: cle }));
      const bytes = await r.Body?.transformToByteArray();
      return bytes ? { data: Buffer.from(bytes), type: r.ContentType ?? "application/octet-stream" } : null;
    } catch {
      return null;
    }
  }
  async delete(cle: string) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client).send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: cle }));
  }
}

export function stockageDepuisEnv(e: NodeJS.ProcessEnv = process.env): Stockage {
  const choix = e.STOCKAGE ?? "local";
  if (choix === "local") {
    if (e.NODE_ENV === "production") throw new Error("Le stockage local est interdit en production (voir STOCKAGE dans .env.example).");
    return new StockageLocal();
  }
  if (choix === "s3") {
    const need = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
    for (const n of need) if (!e[n]) throw new Error(`Variable d'environnement manquante : ${n} (voir .env.example)`);
    return new StockageS3({
      endpoint: e.S3_ENDPOINT!,
      region: e.S3_REGION!,
      bucket: e.S3_BUCKET!,
      accessKeyId: e.S3_ACCESS_KEY_ID!,
      secretAccessKey: e.S3_SECRET_ACCESS_KEY!,
    });
  }
  throw new Error(`Stockage inconnu : ${choix}`);
}
