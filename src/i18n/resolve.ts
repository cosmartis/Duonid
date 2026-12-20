import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getCurrentUser } from "@/server/session";
import { availableLocales, findLocale, LOCALE_COOKIE, matchLocale, parseAcceptLanguage } from "./locales";

/** Langue : réglage du compte, sinon choix mémorisé, sinon navigateur. */
export const resolveRequestLocale = cache(async (): Promise<string> => {
  const allowed = new Set(availableLocales().map((l) => l.code));
  const user = await getCurrentUser();
  if (user && allowed.has(user.locale)) return user.locale;
  const fromCookie = findLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  if (fromCookie && allowed.has(fromCookie.code)) return fromCookie.code;
  return matchLocale(parseAcceptLanguage((await headers()).get("accept-language")));
});
