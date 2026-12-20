import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { estAdmin, listeAffiliesAdmin } from "@/server/affiliation";
import { deciderAffilieAction, deciderRattachementAction, marquerVersementPayeAction, preparerVersementsAction } from "@/server/actions/affiliation";
import { formatMoney } from "@/lib/money";
import { ActionForm, Submit } from "@/components/ActionForm";
import { OneClick } from "../../famille/EditSheet";

/** Administration du programme d'affiliation (ADMIN_EMAILS seulement). */
export default async function AdminAffiliationPage() {
  const user = await requireUser();
  if (!estAdmin(user)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("admin");
  const ta = await getTranslations("affiliation");
  const l = await listeAffiliesAdmin(user);
  const moisPrecedent = (() => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
  })();

  return (
    <div className="pad fam">
      <h2>{t("titre")}</h2>
      <section>
        <h3>{t("candidats")}</h3>
        {l.affilies.length === 0 ? <p className="soft">{t("aucun")}</p> : null}
        {l.affilies.map((a) => (
          <div className="stack" key={a.id}>
            <p>
              <b>{t("ligneAffilie", { nom: a.nomPublic, code: a.code, statut: a.statut, site: a.site })}</b>
            </p>
            <p className="soft">
              {ta(`statuts.${a.statutEntreprise as "societe"}`)}
              {a.numeroEntreprise ? ` · ${a.numeroEntreprise}` : ""}
              {a.raison ? ` · ${a.raison}` : ""}
            </p>
            {(["VALIDE", "REFUSE", "SUSPENDU"] as const)
              .filter((d) => d !== a.statut)
              .map((d) => (
                <ActionForm key={d} action={deciderAffilieAction}>
                  <input type="hidden" name="affilieId" value={a.id} />
                  <input type="hidden" name="decision" value={d} />
                  {d !== "VALIDE" ? (
                    <label>
                      {t("raison")}
                      <input name="raison" maxLength={300} required />
                    </label>
                  ) : null}
                  <Submit variant="alt" wide>
                    {t(d === "VALIDE" ? "valider" : d === "REFUSE" ? "refuser" : "suspendre")}
                  </Submit>
                </ActionForm>
              ))}
          </div>
        ))}
      </section>
      <section>
        <h3>{t("bloques")}</h3>
        {l.bloques.length === 0 ? <p className="soft">{t("aucun")}</p> : null}
        {l.bloques.map((b) => (
          <div className="row" key={b.id}>
            <span>{`${b.affilie} · ${b.raison ?? ""}`}</span>
            <OneClick action={deciderRattachementAction} fields={{ id: b.id, garder: "1" }} label={t("garder")} />
            <OneClick action={deciderRattachementAction} fields={{ id: b.id, garder: "0" }} label={t("rejeter")} />
          </div>
        ))}
      </section>
      <section>
        <h3>{t("versements")}</h3>
        <ActionForm action={preparerVersementsAction}>
          <label>
            {t("mois")}
            <input name="mois" defaultValue={moisPrecedent} pattern="\d{4}-\d{2}" required />
          </label>
          <Submit variant="alt" wide>
            {t("preparer")}
          </Submit>
        </ActionForm>
        {l.versements.map((v) => (
          <ActionForm key={v.id} action={marquerVersementPayeAction}>
            <p>{t("ligneVersement", { nom: v.affilie, mois: v.mois, montant: formatMoney({ amount: v.montant, currency: v.devise }, locale) })}</p>
            <input type="hidden" name="id" value={v.id} />
            <label>
              {t("reference")}
              <input name="reference" maxLength={80} required />
            </label>
            <Submit variant="alt" wide>
              {t("marquerPaye")}
            </Submit>
          </ActionForm>
        ))}
        {l.versements.length ? (
          <a className="go wide" href="/admin/affiliation/export">
            {t("exporter")}
          </a>
        ) : null}
      </section>
    </div>
  );
}
