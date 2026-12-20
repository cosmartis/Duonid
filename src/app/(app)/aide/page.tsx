import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getPays } from "@/lib/pays";

/**
 * Numéros d'urgence du pays où vit le parent.
 * Pays non renseigné : on le demande, on n'affiche jamais les numéros français par défaut.
 */
export default async function AidePage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("aide");
  const pays = getPays(user.countryCode);
  const countryName = user.countryCode
    ? new Intl.DisplayNames([locale, "en"], { type: "region" }).of(user.countryCode)
    : null;
  return (
    <div className="pad">
      <h2>{t("titre")}</h2>
      <section aria-labelledby="urgences">
        <h3 id="urgences">{t("urgencesTitre")}</h3>
        {!pays ? (
          <>
            <p>{t("urgencesAucunPays")}</p>
            <Link className="go wide" href="/reglages">
              {t("choisirPays")}
            </Link>
          </>
        ) : pays.urgences.length === 0 ? (
          <p>{t("urgencesNonVerifies")}</p>
        ) : (
          <>
            <p className="soft">{t("urgencesPays", { pays: countryName ?? pays.code })}</p>
            {pays.urgences.map((u) => (
              <div className="row" key={u.numero}>
                <div className="it">
                  <b>{t(`urgences.${u.usage}`)}</b>
                  {!u.urgence ? <span className="soft">{t("pasUrgence")}</span> : null}
                </div>
                <a className="go" href={`tel:${u.numero}`} aria-label={t("appeler", { numero: u.numero })}>
                  <span className="num">{u.numero}</span>
                </a>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
