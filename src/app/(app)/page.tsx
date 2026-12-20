import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { civilDateInZone, formatCivil } from "@/lib/dates";

export default async function CeSoirPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("ceSoir");
  const view = await getFamilyView(user);
  return (
    <>
      {view.groups.map((g) => {
        // « Ce soir » est la date du fuseau du groupe, jamais celui du serveur.
        const today = civilDateInZone(new Date(), g.timeZone);
        return (
          <section className="hero" key={g.id}>
            <p className="hd">{t("titre", { date: formatCivil(today, locale, { weekday: "long", day: "numeric", month: "long" }) })}</p>
            <h2>{g.children.map((c) => c.displayName).join(" · ")}</h2>
            <p className="soft">{t("enfantsDu", { count: g.children.length })}</p>
          </section>
        );
      })}
      <div className="pad">
        <p>{t("bientot")}</p>
      </div>
    </>
  );
}
