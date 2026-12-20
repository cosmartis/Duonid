"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { env } from "../env";
import { getCurrentUser } from "../session";
import * as liens from "../liens";
import { availableLocales, LOCALE_COOKIE } from "@/i18n/locales";
import { runAction, str, type ActionState } from "./result";

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
}

/** Appelé quand le demandeur ouvre le partage de son téléphone. */
export async function marquerPartageAction(demandeId: string): Promise<void> {
  try {
    await liens.marquerPartage(await getCurrentUser(), demandeId);
    revalidatePath("/", "layout");
  } catch {
    /* le partage lui-même a déjà eu lieu sur le téléphone */
  }
}

/** Appelé par le script de la page du lien : un vrai affichage, pas un robot. */
export async function marquerVuAction(token: string): Promise<void> {
  await liens.marquerVu(token);
}

export async function demanderCodeLienAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await liens.demanderCodeLien({ token: str(form, "token"), email: str(form, "email"), ip: await clientIp() });
    return { ok: true, data: { email: str(form, "email"), etape: "code" } };
  });
}

export async function verifierCodeLienAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const appareil = await liens.verifierCodeLien({ token: str(form, "token"), email: str(form, "email"), code: str(form, "code") });
    (await cookies()).set(liens.APPAREIL_COOKIE, appareil, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: liens.APPAREIL_TTL_MS / 1000,
    });
    revalidatePath(`/r/${str(form, "token")}`);
  });
  if (state?.error) return { ...state, data: { email: str(form, "email"), etape: "code" } };
  return state;
}

export async function repondreLienAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await liens.repondreParLien({
      token: str(form, "token"),
      accepte: str(form, "reponse") === "oui",
      viewer: await getCurrentUser(),
      appareil: (await cookies()).get(liens.APPAREIL_COOKIE)?.value,
    });
    revalidatePath(`/r/${str(form, "token")}`);
  });
}

export async function changerLangueAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const locale = str(form, "locale");
    if (!availableLocales().some((l) => l.code === locale)) return { error: "erreurs.invalide" };
    (await cookies()).set(LOCALE_COOKIE, locale, { sameSite: "lax", path: "/", maxAge: 365 * 24 * 3600 });
    revalidatePath("/", "layout");
  });
}

export async function arretAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const ok = await liens.arreterEmails(str(form, "jeton"));
    return ok ? { ok: true } : { error: "arret.invalide" };
  });
}
