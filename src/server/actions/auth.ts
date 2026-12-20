"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { noterVisiteAffilie } from "../affiliation";
import {
  getSessionUser,
  requestLoginCode,
  revokeOtherSessions,
  revokeSession,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  verifyLoginCode,
} from "../auth";
import { getCurrentUser } from "../session";
import { env } from "../env";
import { runAction, str, type ActionState } from "./result";

async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
}

/** Description courte de l'appareil, sans identifiant unique. */
function describeDevice(ua: string | null): string | null {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  const nav = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  return [nav, os].filter(Boolean).join(" · ") || null;
}

export async function askCodeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const email = str(form, "email");
  return runAction(async () => {
    await requestLoginCode({ email, ip: await clientIp(), locale: await getLocale() });
    return { ok: true, data: { email: email.trim().toLowerCase() } };
  });
}

export async function verifyCodeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const email = str(form, "email");
  const state = await runAction(async () => {
    const { token } = await verifyLoginCode({
      email,
      code: str(form, "code"),
      device: describeDevice((await headers()).get("user-agent")),
      locale: await getLocale(),
    });
    (await cookies()).set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_MS / 1000,
    });
    // Arrivée par un lien d'affilié : le code passe par le parcours d'inscription, sans cookie.
    const aff = str(form, "aff");
    if (aff) await noterVisiteAffilie(await getSessionUser(token), aff, await clientIp()).catch(() => undefined);
  });
  if (state?.error) return { ...state, data: { email } };
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) await revokeSession(user, user.sessionId).catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/connexion");
}

export async function revokeSessionAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await revokeSession(await getCurrentUser(), str(form, "sessionId"));
    revalidatePath("/reglages");
  });
}

export async function revokeOthersAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) await revokeOtherSessions(user);
  revalidatePath("/reglages");
}
