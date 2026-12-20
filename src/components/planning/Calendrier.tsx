import { getLocale, getTranslations } from "next-intl/server";
import { addDays, formatCivil, isoWeek, startOfWeek, toEpochDay, type CivilDate, type FirstDay } from "@/lib/dates";
import { TEXTE_SUR_COULEUR } from "@/lib/planning/couleurs";
import type { JourPlanning } from "@/server/planning";
import { couleurCss } from "./couleur";

/** Un mois en grille : premier jour selon la région, numéro de semaine ISO, prénom dans chaque case. */
export async function Calendrier({
  mois,
  jours,
  premierJour,
  aujourdhui,
  couleurs,
}: {
  mois: CivilDate; // premier jour du mois
  jours: JourPlanning[];
  premierJour: FirstDay;
  aujourdhui: CivilDate;
  couleurs: { moi: number; autre: number };
}) {
  const locale = await getLocale();
  const t = await getTranslations("planning");
  const parNuit = new Map(jours.map((j) => [j.nuit, j]));
  const debut = startOfWeek(mois, premierJour);
  const moisNum = mois.slice(0, 7);
  const semaines: CivilDate[][] = [];
  for (let d = debut; semaines.length < 6; ) {
    const s = Array.from({ length: 7 }, (_, i) => addDays(d, i));
    if (semaines.length > 0 && !s.some((x) => x.startsWith(moisNum))) break;
    semaines.push(s);
    d = addDays(d, 7);
  }
  const entetes = semaines[0].map((d) => formatCivil(d, locale, { weekday: "narrow" }));
  const entetesLongs = semaines[0].map((d) => formatCivil(d, locale, { weekday: "long" }));
  return (
    <table className="cal">
      <caption>{formatCivil(mois, locale, { month: "long", year: "numeric" })}</caption>
      <thead>
        <tr>
          <th scope="col" className="wkn">
            {t("semaine")}
          </th>
          {entetes.map((e, i) => (
            <th scope="col" key={i}>
              <abbr title={entetesLongs[i]}>{e}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {semaines.map((s) => {
          // Le numéro ISO est celui du jeudi de la semaine affichée.
          const jeudi = s.find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 4) ?? s[0];
          const n = isoWeek(jeudi).week;
          return (
            <tr key={s[0]}>
              <th scope="row" className="wkn" aria-label={t("semaineAria", { n })}>
                {t("semaineNum", { n })}
              </th>
              {s.map((d) => {
                const j = parNuit.get(d);
                const horsMois = !d.startsWith(moisNum);
                const moi = j?.estMoi === true ? "oui" : j?.estMoi === false ? "non" : "aucun";
                const fond = j?.estMoi === true ? couleurCss(couleurs.moi) : j?.estMoi === false ? couleurCss(couleurs.autre) : undefined;
                const nom = j?.estMoi === true ? t("toi") : (j?.parentNom ?? t("aucun"));
                const auj = toEpochDay(d) === toEpochDay(aujourdhui);
                return (
                  <td
                    key={d}
                    className={`cell${horsMois ? " hors" : ""}${auj ? " auj" : ""}${j?.enAttente ? " attente" : ""}`}
                    style={fond ? { background: fond, color: TEXTE_SUR_COULEUR } : undefined}
                    aria-label={t("celluleAria", {
                      date: formatCivil(d, locale, { weekday: "long", day: "numeric", month: "long" }),
                      moi,
                      nom: j?.parentNom ?? "",
                      attente: j?.enAttente ? "oui" : "non",
                      aujourdhui: auj ? "oui" : "non",
                    })}
                  >
                    <b>{formatCivil(d, locale, { day: "numeric" })}</b>
                    <span>{nom}</span>
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
