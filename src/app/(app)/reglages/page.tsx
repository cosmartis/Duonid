import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { listSessions } from "@/server/auth";
import { countryOptions, localeOptions } from "@/server/options";
import { logoutAction, revokeOthersAction, revokeSessionAction } from "@/server/actions/auth";
import { OneClick } from "../famille/EditSheet";
import { CouleursForm, LocaleForm, NewsletterForm, ResidenceForm } from "./ReglagesForms";
import { getMaNewsletter } from "@/server/newsletter";
import { getMesCouleurs } from "@/server/planning";
import Link from "next/link";
import { fonctionActive } from "@/lib/pays";
import { estAdmin } from "@/server/affiliation";
import { Installation } from "@/components/pwa/Pwa";
import { clePubliquePush, nombreAppareilsPush } from "@/server/push";
import { env } from "@/server/env";

export default async function ReglagesPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("reglages");
  const format = await getFormatter();
  const sessions = await listSessions(user);
  const couleurs = await getMesCouleurs(user);
  const appareils = await nombreAppareilsPush(user);
  const newsletter = await getMaNewsletter(user);
  return (
    <div className="pad fam">
      <h2>{t("titre")}</h2>
      <section>
        <LocaleForm locales={localeOptions(locale)} current={locale} />
      </section>
      <section>
        <ResidenceForm countries={countryOptions(locale)} country={user.countryCode} zone={user.timeZone} />
      </section>
      <section>
        <CouleursForm moi={couleurs.moi} autre={couleurs.autre} />
      </section>
      <section>
        <NewsletterForm inscrit={newsletter !== null} appName={env.appName} />
      </section>
      <section>
        <Installation clePush={clePubliquePush()} appName={env.appName} appareils={appareils} />
      </section>
      <section>
        <h3>{t("sessions")}</h3>
        <p className="soft">{t("sessionsInfo")}</p>
        {sessions.map((s) => (
          <div className="row" key={s.id}>
            <div className="it">
              <b>{s.device ?? t("appareilInconnu")}</b>
              <span className="soft">
                {s.id === user.sessionId
                  ? t("cetAppareil")
                  : t("vuLe", {
                      date: format.dateTime(s.lastSeenAt, { dateStyle: "medium", timeStyle: "short", timeZone: user.timeZone ?? undefined }),
                    })}
              </span>
            </div>
            {s.id !== user.sessionId ? (
              <OneClick action={revokeSessionAction} fields={{ sessionId: s.id }} label={t("fermerSession")} />
            ) : null}
          </div>
        ))}
        {sessions.length > 1 ? (
          <form action={revokeOthersAction}>
            <button className="alt wide" type="submit">
              {t("fermerAutres")}
            </button>
          </form>
        ) : null}
      </section>
      {fonctionActive("AFFILIATION", user.countryCode) ? (
        <Link className="alt wide" href="/affiliation">
          {t("affiliation")}
        </Link>
      ) : null}
      {estAdmin(user) ? (
        <Link className="alt wide" href="/admin/affiliation">
          {t("admin")}
        </Link>
      ) : null}
      <form action={logoutAction}>
        <button className="go wide" type="submit">
          {t("deconnexion")}
        </button>
      </form>
    </div>
  );
}
