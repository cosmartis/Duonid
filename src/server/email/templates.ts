import "server-only";
import { createTranslator } from "next-intl";
import { getMessages } from "@/i18n/messages";
import { env } from "../env";
import type { EmailMessage } from "./index";
import type frMessages from "../../../messages/fr.json";

/** E-mail du code de connexion, dans la langue du destinataire. */
export async function emailCodeMessage(input: { to: string; code: string; locale: string }): Promise<EmailMessage> {
  const t = createTranslator({ locale: input.locale, messages: getMessages(input.locale) as typeof frMessages, namespace: "email" });
  const values = { app: env.appName, code: input.code };
  return { to: input.to, kind: "code_connexion", subject: t("codeSujet", values), text: t("codeCorps", values) };
}
