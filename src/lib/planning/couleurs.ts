/**
 * Palette douce du planning (reprise de la maquette), version claire et sombre.
 * Le texte posé sur une couleur est toujours TEXTE_SUR_COULEUR ; le prénom reste écrit dans chaque case.
 */
export const PALETTE = [
  { cle: "lavande", clair: "#cdc5ea", sombre: "#a69ccf" },
  { cle: "sable", clair: "#f3ddb8", sombre: "#d6bd92" },
  { cle: "sauge", clair: "#c5dccb", sombre: "#8fb39a" },
  { cle: "ciel", clair: "#c6dcef", sombre: "#8eb0cf" },
  { cle: "rose", clair: "#efc9cf", sombre: "#c99aa2" },
  { cle: "peche", clair: "#f6cdb4", sombre: "#d7a083" },
  { cle: "menthe", clair: "#bfe5dc", sombre: "#86beb1" },
  { cle: "perle", clair: "#d9d9de", sombre: "#a7a7ae" },
] as const;

export const TEXTE_SUR_COULEUR = "#241f2c";
export const COULEUR_MOI_DEFAUT = 0; // lavande
export const COULEUR_AUTRE_DEFAUT = 1; // sable

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Rapport de contraste WCAG entre deux couleurs. */
export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

export function couleursValides(moi: number, autre: number): boolean {
  return Number.isInteger(moi) && Number.isInteger(autre) && moi !== autre && moi >= 0 && autre >= 0 && moi < PALETTE.length && autre < PALETTE.length;
}
