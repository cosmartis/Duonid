import { getRequestConfig } from "next-intl/server";
import { resolveRequestLocale } from "./resolve";
import { getMessages } from "./messages";

export default getRequestConfig(async () => {
  const locale = await resolveRequestLocale();
  return { locale, messages: getMessages(locale) as typeof import("../../messages/fr.json") };
});
