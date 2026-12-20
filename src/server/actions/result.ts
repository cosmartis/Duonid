import "server-only";
import { AppError } from "../errors";

/** Résultat d'une action de formulaire : clé de traduction d'erreur, jamais de texte. */
export type ActionState = { ok?: boolean; error?: string; field?: string; data?: Record<string, string> } | null;

export async function runAction(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: true };
  } catch (e) {
    if (e instanceof AppError) return { error: e.key };
    // Les erreurs de redirection de Next doivent remonter.
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("action_error", e instanceof Error ? e.name : "unknown");
    return { error: "erreurs.inconnue" };
  }
}

export function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}
