import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/server/session";
import { APPAREIL_COOKIE, ouvrirLien } from "@/server/liens";
import { env } from "@/server/env";
import { getMessages } from "@/i18n/messages";
import { availableLocales, findLocale, LOCALE_COOKIE } from "@/i18n/locales";
import { decrireDemande } from "@/lib/email/modeles";
import { localeOptions } from "@/server/options";
import { Logo } from "@/components/Brand";
import { LienVu, ReponseLien, Verification, ChoixLangue } from "./LienForms";

/**
 * Page du lien reçu par l'autre parent. L'afficher ne change rien :
 * « vu » est noté par un script (pas par les robots de prévisualisation), et répondre exige un bouton.
 */
export default async function LienPage({ params }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const viewer = await getCurrentUser();
  const jar = await cookies();
  const v = await ouvrirLien(token, viewer, jar.get(APPAREIL_COOKIE)?.value);
  // Langue : choix fait sur cette page, sinon celle du destinataire, sinon celle du visiteur.
  const allowed = new Set(availableLocales().map((l) => l.code));
  const choisie = findLocale(jar.get(LOCALE_COOKIE)?.value)?.code;
  const locale = [choisie, v.locale, viewer?.locale].find((l): l is string => Boolean(l && allowed.has(l))) ?? availableLocales()[0].code;
  const t = await getTranslations({ locale, namespace: "lien" });
  const dir = findLocale(locale)?.dir ?? "ltr";

  return (
    <NextIntlClientProvider locale={locale} messages={getMessages(locale)}>
      <main className="center lien" lang={locale} dir={dir}>
        <Logo />
        {v.etat === "invalide" ? (
          <p>{t("invalide")}</p>
        ) : (
          <>
            <LienVu token={token} />
            <h1>{t("titre", { auteur: v.auteur! })}</h1>
            <p className="sms">{decrireDemande(locale, v.demande!, v.memberId!, v.auteur!)}</p>
            <p className="soft">{t("quiEcrit", { auteur: v.auteur!, app: env.appName })}</p>
            {v.etat === "repondre" ? <ReponseLien token={token} /> : null}
            {v.etat === "verifier" ? <Verification token={token} auteur={v.auteur!} /> : null}
            {v.etat === "propre" ? <p className="alerte">{t("propre")}</p> : null}
            {v.etat === "repondue" ? (
              <p className="ok" role="status">
                {v.demande!.reponduParId === v.memberId
                  ? t(v.demande!.statut === "ACCEPTEE" ? "reponduOui" : "reponduNon", { auteur: v.auteur! })
                  : t("dejaRepondu")}
              </p>
            ) : null}
            {v.etat === "annulee" ? <p className="soft">{t("annulee")}</p> : null}
            {v.etat !== "propre" ? (
              <a className="lk" href="/connexion">
                {t("espace")}
              </a>
            ) : null}
          </>
        )}
        <ChoixLangue locales={localeOptions(locale)} current={locale} />
      </main>
    </NextIntlClientProvider>
  );
}
