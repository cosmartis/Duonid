import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getEspaceAffilie, STATUTS_ENTREPRISE } from "@/server/affiliation";
import { candidaterAction } from "@/server/actions/affiliation";
import { REGLES } from "@/lib/affiliation";
import { formatMoney } from "@/lib/money";
import { ActionForm, Submit } from "@/components/ActionForm";

/** Espace affilié : candidature, lien, chiffres et versements. Aucune donnée des familles. */
export default async function AffiliationPage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("affiliation");
  const e = await getEspaceAffilie(user);
  const taux = (e.affilie?.tauxBp ?? REGLES.tauxBp) / 100;
  const sommes = (l: { devise: string; montant: number }[]) => (l.length ? l.map((x) => formatMoney({ amount: x.montant, currency: x.devise }, locale)).join(", ") : t("aucun"));
  const moisCourant = new Date().toISOString().slice(0, 7);

  return (
    <div className="pad fam">
      <h2>{t("titre")}</h2>
      {!e.affilie && !e.ouvert ? <p>{t("pasOuvert")}</p> : null}
      {!e.affilie && e.ouvert ? (
        <>
          <p>{t("intro", { taux })}</p>
          <section>
            <h3>{t("conditionsTitre")}</h3>
            {(["c1", "c2", "c3", "c4", "c5", "c6", "c7"] as const).map((k) => (
              <p key={k} className="soft">
                {t(`conditions.${k}`, { taux })}
              </p>
            ))}
          </section>
          <ActionForm action={candidaterAction}>
            <h3>{t("candidature")}</h3>
            <label>
              {t("nomPublic")}
              <input name="nomPublic" maxLength={60} required />
            </label>
            <label>
              {t("statutEntreprise")}
              <select name="statutEntreprise" defaultValue="micro_entreprise">
                {STATUTS_ENTREPRISE.map((s) => (
                  <option key={s} value={s}>
                    {t(`statuts.${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("numeroEntreprise")}
              <input name="numeroEntreprise" maxLength={30} />
            </label>
            <label>
              {t("site")}
              <input name="site" type="url" inputMode="url" required />
            </label>
            <label>
              {t("titulaire")}
              <input name="titulaire" maxLength={80} required autoComplete="name" />
            </label>
            <label>
              {t("iban")}
              <input name="iban" maxLength={42} required autoComplete="off" />
              <span className="soft">{t("ibanAide")}</span>
            </label>
            <label className="ck">
              <input type="checkbox" name="pasAvocat" value="1" required />
              {t("pasAvocat")}
            </label>
            <label className="ck">
              <input type="checkbox" name="conditions" value="1" required />
              {t("accepteConditions", { version: REGLES.conditionsVersion })}
            </label>
            <Submit wide>{t("envoyer")}</Submit>
          </ActionForm>
        </>
      ) : null}
      {e.affilie ? (
        <>
          <p role="status">{t(`etat.${e.affilie.statut}`, { raison: e.affilie.raison ?? "" })}</p>
          {e.affilie.statut === "VALIDE" ? (
            <section>
              <h3>{t("tonLien")}</h3>
              <p className="lnk">
                <b>{e.affilie.lien}</b>
                <span>{t("tonCode", { code: e.affilie.code })}</span>
              </p>
              <p className="soft">{t("mention")}</p>
            </section>
          ) : null}
          <section>
            <h3>{t("chiffres")}</h3>
            {(
              [
                ["clics", String(e.affilie.clics)],
                ["essais", String(e.affilie.essais)],
                ["abonnes", String(e.affilie.abonnesActifs)],
                ["enAttente", sommes(e.affilie.enAttente)],
                ["payables", sommes(e.affilie.payables)],
                ["versees", sommes(e.affilie.versees)],
              ] as const
            ).map(([k, v]) => (
              <div className="row" key={k}>
                <span>{t(k)}</span>
                <b>{v}</b>
              </div>
            ))}
          </section>
          <section>
            <h3>{t("versements")}</h3>
            {e.affilie.versements.map((v) => (
              <p key={`${v.mois}-${v.devise}`}>{t("versementLigne", { mois: v.mois, montant: formatMoney({ amount: v.montant, currency: v.devise }, locale), paye: v.paye ? "oui" : "non" })}</p>
            ))}
            <form className="form" method="get" action="/affiliation/releve">
              <label>
                {t("mois")}
                <input type="month" name="mois" defaultValue={moisCourant} required />
              </label>
              <button className="alt wide" type="submit">
                {t("releve")}
              </button>
            </form>
          </section>
        </>
      ) : null}
    </div>
  );
}
