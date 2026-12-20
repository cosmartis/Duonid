/**
 * Accès réservé pendant la mise en ligne privée : seules les adresses listées dans
 * ACCES_RESERVE_EMAILS (séparées par des virgules, ou « @domaine » pour tout un domaine) peuvent se connecter.
 * Variable vide ou absente : accès ouvert. Les réponses par lien de l'autre parent restent possibles.
 */
export function accesAutorise(email: string, e: NodeJS.ProcessEnv = process.env): boolean {
  const liste = (e.ACCES_RESERVE_EMAILS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (liste.length === 0) return true;
  const m = email.trim().toLowerCase();
  return liste.some((x) => (x.startsWith("@") ? m.endsWith(x) : m === x));
}
