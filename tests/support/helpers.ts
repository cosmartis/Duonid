import { setEmailSender, type EmailMessage } from "@/server/email";
import { getSessionUser, requestLoginCode, verifyLoginCode, type SessionUser } from "@/server/auth";
import { createFamily } from "@/server/famille";

export const outbox: EmailMessage[] = [];
setEmailSender({ send: async (m) => void outbox.push(m) });

let counter = 0;
export function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.test`;
}

export function lastCodeFor(email: string): string {
  const m = [...outbox].reverse().find((x) => x.to === email);
  const code = m?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`Aucun code pour ${email}`);
  return code;
}

/** Connexion complète par code, comme un vrai utilisateur. */
export async function signIn(email: string, locale = "fr"): Promise<SessionUser & { token: string }> {
  await requestLoginCode({ email, ip: null, locale });
  const { token } = await verifyLoginCode({ email, code: lastCodeFor(email), device: "test", locale });
  const user = await getSessionUser(token);
  if (!user) throw new Error("Session introuvable");
  return { ...user, token };
}

/** Crée une famille complète : parent A, enfants, invitation du parent B. */
export async function makeFamily(opts: { children?: string[]; otherEmail?: string; myName?: string } = {}) {
  const parent = await signIn(uniqueEmail("parent"));
  const r = await createFamily(parent, {
    myName: opts.myName ?? "Ingrid",
    countryCode: "FR",
    timeZone: "Europe/Paris",
    children: opts.children ?? ["Julian", "Thiago"],
    otherParent: { name: "Jordan", email: opts.otherEmail ?? null, phone: null, locale: "fr" },
  });
  if (r.status !== "cree") throw new Error("Famille non créée");
  return { parent, groupId: r.groupId };
}
