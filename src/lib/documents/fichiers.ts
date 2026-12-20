/**
 * Préparation des documents : chaque page (photo ou PDF) est vérifiée sur son contenu,
 * redressée si demandé, débarrassée de ses métadonnées, puis tout est assemblé en un seul PDF.
 * Aucune lecture du contenu : ni reconnaissance de texte, ni extraction de numéros.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export const TAILLE_MAX_PAGE = 10 * 1024 * 1024;
export const PAGES_MAX = 20;
const IMAGES = new Set(["jpeg", "png", "webp", "heif"]);

export type ErreurFichier = "taille" | "type" | "pdfProtege" | "tropDePages";
export type Resultat = { ok: true; pdf: Buffer; pages: number } | { ok: false; erreur: ErreurFichier };

function estPdf(b: Buffer) {
  return b.subarray(0, 5).toString("latin1") === "%PDF-";
}
function estHeic(b: Buffer) {
  const marque = b.subarray(8, 12).toString("latin1");
  return b.subarray(4, 8).toString("latin1") === "ftyp" && ["heic", "heix", "mif1", "msf1", "hevc"].includes(marque);
}

/** Image réencodée en JPEG, orientée, sans aucune métadonnée (position, appareil, date). */
async function imageNettoyee(entree: Buffer, rotation: number): Promise<Buffer | null> {
  let base: Sharp | null = null;
  try {
    const meta = await sharp(entree, { failOn: "error" }).metadata();
    if (meta.format && IMAGES.has(meta.format)) base = sharp(entree).rotate();
  } catch {
    base = null;
  }
  if (!base && estHeic(entree)) {
    // HEIC (iPhone) : décodé en JavaScript, puis converti.
    const { default: decode } = await import("heic-decode");
    const img = await decode({ buffer: entree });
    base = sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: 4 } });
  }
  if (!base) return null;
  return base
    .rotate(rotation || undefined)
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

/** Assemble les pages en un seul PDF, dans l'ordre donné. `rotations` en degrés (0, 90, 180, 270). */
export async function assemblerDocument(entrees: Buffer[], rotations: number[] = []): Promise<Resultat> {
  if (entrees.length === 0) return { ok: false, erreur: "type" };
  if (entrees.some((b) => b.length === 0 || b.length > TAILLE_MAX_PAGE)) return { ok: false, erreur: "taille" };
  const sortie = await PDFDocument.create({ updateMetadata: false });
  for (const [i, b] of entrees.entries()) {
    const rot = [90, 180, 270].includes(rotations[i]) ? rotations[i] : 0;
    if (estPdf(b)) {
      let src: PDFDocument;
      try {
        src = await PDFDocument.load(b, { updateMetadata: false });
      } catch (e) {
        return { ok: false, erreur: e instanceof Error && /encrypt/i.test(e.message) ? "pdfProtege" : "type" };
      }
      // Seules les pages sont recopiées : ni informations du fichier, ni métadonnées XMP.
      const pages = await sortie.copyPages(src, src.getPageIndices());
      for (const p of pages) {
        if (rot) p.setRotation(degrees((p.getRotation().angle + rot) % 360));
        sortie.addPage(p);
      }
    } else {
      const jpg = await imageNettoyee(b, rot);
      if (!jpg) return { ok: false, erreur: "type" };
      const img = await sortie.embedJpg(jpg);
      const page = sortie.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    if (sortie.getPageCount() > PAGES_MAX) return { ok: false, erreur: "tropDePages" };
  }
  return { ok: true, pdf: Buffer.from(await sortie.save()), pages: sortie.getPageCount() };
}

let police: Buffer | null = null;
async function policeFiligrane() {
  police ??= await readFile(path.join(process.cwd(), "assets/pdf/instrument-sans-latin-600-normal.woff"));
  return police;
}

/** Ajoute un filigrane en diagonale et une ligne en bas de chaque page. */
export async function filigraner(pdf: Buffer, texte: string): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await policeFiligrane(), { subset: true });
  // Caractères absents de la police : remplacés, pour ne jamais échouer.
  const sur = [...texte].map((c) => (font.getCharacterSet().includes(c.codePointAt(0)!) ? c : "?")).join("");
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const taille = Math.max(10, Math.min(width, height) / 22);
    const largeur = font.widthOfTextAtSize(sur, taille);
    for (let k = -1; k <= 1; k++) {
      page.drawText(sur, {
        x: width / 2 - (largeur / 2) * Math.cos(Math.PI / 6),
        y: height / 2 + k * height * 0.28 - (largeur / 2) * Math.sin(Math.PI / 6),
        size: taille,
        font,
        color: rgb(0.45, 0.45, 0.45),
        opacity: 0.3,
        rotate: degrees(30),
      });
    }
    page.drawText(sur, { x: 12, y: 10, size: Math.max(7, taille / 2), font, color: rgb(0.3, 0.3, 0.3), opacity: 0.8 });
  }
  return Buffer.from(await doc.save());
}

/** Plusieurs PDF en un seul (téléchargement « en dossier »). */
export async function fusionner(pdfs: Buffer[]): Promise<Buffer> {
  const sortie = await PDFDocument.create({ updateMetadata: false });
  for (const b of pdfs) {
    const src = await PDFDocument.load(b, { updateMetadata: false });
    for (const p of await sortie.copyPages(src, src.getPageIndices())) sortie.addPage(p);
  }
  return Buffer.from(await sortie.save());
}
