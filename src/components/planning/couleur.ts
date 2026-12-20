import { PALETTE } from "@/lib/planning/couleurs";

/** Couleur CSS d'une case : version claire et sombre de la palette. */
export function couleurCss(index: number): string {
  const c = PALETTE[index] ?? PALETTE[0];
  return `light-dark(${c.clair}, ${c.sombre})`;
}
