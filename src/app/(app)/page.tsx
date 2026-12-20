import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { getCeSoir, getMesCouleurs, listDemandes } from "@/server/planning";
import { suiviDemandes } from "@/server/liens";
import { diffDays, formatCivil } from "@/lib/dates";
import { TEXTE_SUR_COULEUR } from "@/lib/planning/couleurs";
import { couleurCss } from "@/components/planning/couleur";
import { Demandes } from "@/components/planning/Demandes";

export default async function CeSoirPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const format = await getFormatter();
  const t = await getTranslations("ceSoir");
  const tp = await getTranslations("planning");
  const view = await getFamilyView(user);
  const couleurs = await getMesCouleurs(user);
  const groupes = await Promise.all(
    view.groups.map(async (g) => ({
      g,
      soir: await getCeSoir(user, g.id),
      demandes: g.myRole === "PARENT" ? await listDemandes(user, g.id) : null,
      suivi: g.myRole === "PARENT" ? await suiviDemandes(user, g.id) : {},
    })),
  );
  return (
    <>
      {groupes.map(({ g, soir, demandes, suivi }) => {
        const enfants = format.list(soir.enfants, { type: "conjunction" });
        const c = soir.ceSoir;
        const couleur = c.estMoi === true ? couleurCss(couleurs.moi) : c.estMoi === false ? couleurCss(couleurs.autre) : null;
        const relais = soir.prochainRelais;
        const dateRelais = relais
          ? diffDays(relais, soir.aujourdhui) === 1
            ? t("demain")
            : formatCivil(relais, locale, { weekday: "long", day: "numeric", month: "long" })
          : null;
        return (
          <div key={g.id}>
            <section className="hero">
              <p className="hd">{t("titre", { date: formatCivil(soir.aujourdhui, locale, { weekday: "long", day: "numeric", month: "long" }) })}</p>
              <h2>
                {c.parentId
                  ? t("chez", { enfants, count: soir.enfants.length, moi: c.estMoi ? "oui" : "non", nom: c.parentNom ?? "" })
                  : enfants}
              </h2>
              {c.parentId ? null : <p className="soft">{t("sansRythme")}</p>}
              {relais && dateRelais ? (
                <div className="next" style={couleur ? { ["--c" as string]: couleur } : undefined}>
                  <span>{t("prochainRelais")}</span>
                  <b>{soir.relaisHeure ? t("relaisDateHeure", { date: dateRelais, heure: soir.relaisHeure }) : t("relaisDate", { date: dateRelais })}</b>
                  {soir.relaisLieu ? <span>{soir.relaisLieu}</span> : null}
                </div>
              ) : null}
              {c.parentId ? (
                <ol className="wk">
                  {soir.semaine.map((j) => (
                    <li
                      key={j.nuit}
                      style={
                        j.estMoi === null
                          ? undefined
                          : { background: couleurCss(j.estMoi ? couleurs.moi : couleurs.autre), color: TEXTE_SUR_COULEUR }
                      }
                      aria-label={t("semaineAria", {
                        date: formatCivil(j.nuit, locale, { weekday: "long", day: "numeric", month: "long" }),
                        moi: j.estMoi === true ? "oui" : j.estMoi === false ? "non" : "aucun",
                        nom: j.parentNom ?? "",
                      })}
                    >
                      <span aria-hidden="true">{formatCivil(j.nuit, locale, { weekday: "short" })}</span>
                      <b aria-hidden="true">{formatCivil(j.nuit, locale, { day: "numeric" })}</b>
                      <span aria-hidden="true">{j.estMoi ? tp("toi") : (j.parentNom ?? tp("aucun"))}</span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
            <div className="pad">
              {demandes ? <Demandes data={demandes} suivi={suivi} autreNom={g.otherParent?.displayName ?? ""} historique={false} /> : null}
              {g.myRole === "PARENT" ? (
                <div className="act">
                  {c.parentId ? (
                    <Link className="go wide" href={`/planning?${new URLSearchParams({ g: g.id, echanger: "1" }).toString()}`}>
                      {t("echanger")}
                    </Link>
                  ) : (
                    <Link className="go wide" href={`/planning?${new URLSearchParams({ g: g.id }).toString()}`}>
                      {t("choisirRythme")}
                    </Link>
                  )}
                  <Link className="alt wide" href={`/planning?${new URLSearchParams({ g: g.id }).toString()}`}>
                    {t("voirPlanning")}
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </>
  );
}
