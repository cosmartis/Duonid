import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { nettoyerImage } from "@/lib/images";

describe("photos de tickets", () => {
  it("efface les métadonnées, dont la position GPS", async () => {
    const avec = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#cdc5ea" } })
      .jpeg()
      .withExif({ IFD0: { Make: "Telephone", Model: "X" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 51/1 0/1" } })
      .toBuffer();
    expect((await sharp(avec).metadata()).exif).toBeTruthy();
    const r = await nettoyerImage(avec);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const m = await sharp(r.data).metadata();
      expect(m.exif).toBeUndefined();
      expect(m.format).toBe("jpeg");
    }
  });
  it("refuse ce qui n'est pas une image, et les fichiers trop lourds", async () => {
    expect(await nettoyerImage(Buffer.from("%PDF-1.7 faux"))).toEqual({ ok: false, erreur: "type" });
    expect(await nettoyerImage(Buffer.alloc(11 * 1024 * 1024))).toEqual({ ok: false, erreur: "taille" });
  });
});
