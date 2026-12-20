/**
 * Photos de tickets : type vérifié sur le contenu (pas sur le nom), 10 Mo au plus,
 * image réencodée en JPEG sans aucune métadonnée (position GPS, appareil, date).
 */
import sharp from "sharp";

export const TAILLE_MAX = 10 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp", "heif"]);

export type ResultatImage = { ok: true; data: Buffer; type: "image/jpeg" } | { ok: false; erreur: "taille" | "type" };

export async function nettoyerImage(entree: Buffer): Promise<ResultatImage> {
  if (entree.length === 0 || entree.length > TAILLE_MAX) return { ok: false, erreur: "taille" };
  try {
    const meta = await sharp(entree, { failOn: "error" }).metadata();
    if (!meta.format || !FORMATS.has(meta.format)) return { ok: false, erreur: "type" };
    // rotate() applique l'orientation, puis aucune métadonnée n'est recopiée (pas de withMetadata).
    const data = await sharp(entree)
      .rotate()
      .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return { ok: true, data, type: "image/jpeg" };
  } catch {
    return { ok: false, erreur: "type" };
  }
}
