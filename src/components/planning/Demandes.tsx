import { getLocale, getTranslations } from "next-intl/server";
import { formatCivil } from "@/lib/dates";
import type { listDemandes } from "@/server/planning";
import type { SuiviDemande } from "@/server/liens";
import { PartageLien } from "./PartageLien";
import { annulerAction, relancerAction, repondreAction } from "@/server/actions/planning";
import { OneClick } from "@/app/(app)/famille/EditSheet";

type Vue = Awaited<ReturnType<typeof listDemandes>>["enAttente"][number];

/** Titre et détail d'une demande, du point de vue de la personne qui lit. */
async function Resume({ d }: { d: Vue }) {
  const locale = await getLocale();
  const t = await getTranslations("planning");
  const date = (x: string | null) => (x ? formatCivil(x, locale, { weekday: "long", day: "numeric", month: "long" }) : "");
  const moi = d.parentEstMoi ? "oui" : "non";
  let titre = "";
  let detail = "";
  if (d.type === "ECHANGE") titre = t("demandes.echange", { date: date(d.nuit), moi, nom: d.parentNom });
  if (d.type === "RYTHME") {
    titre = t("demandes.rythme", { rythme: t(`rythmes.${d.rythmeType}` as never), date: date(d.debut) });
    detail = t("demandes.rythmeDetail", { moi, nom: d.parentNom });
  }
  if (d.type === "PERIODE") {
    titre = t("demandes.periode", { libelle: d.libelle ?? "vide", de: date(d.premiereNuit), a: date(d.derniereNuit) });
    detail =
      d.mode === "moitie"
        ? t("demandes.periodeMoitie", { moi, nom: d.parentNom, relais: date(d.relais) })
        : t("demandes.periodeEntiere", { moi, nom: d.parentNom });
  }
  return (
    <div className="it">
      <b>{titre}</b>
      <span className="soft">
        {detail ? `${detail} ` : null}
        {t("demandes.par", { moi: d.deMoi ? "oui" : "non", nom: d.proposeePar })}
      </span>
      {d.chevauchements > 0 && d.statut === "PROPOSEE" ? <span className="err">{t("demandes.chevauche")}</span> : null}
    </div>
  );
}

/** Demandes à traiter (Oui / Non), mes demandes (Relancer / Annuler) et l'historique récent. */
export async function Demandes({
  data,
  suivi = {},
  autreNom,
  historique = true,
}: {
  data: Awaited<ReturnType<typeof listDemandes>>;
  suivi?: Record<string, SuiviDemande>;
  autreNom: string;
  historique?: boolean;
}) {
  const t = await getTranslations("planning.demandes");
  const pourMoi = data.enAttente.filter((d) => !d.deMoi);
  const deMoi = data.enAttente.filter((d) => d.deMoi);
  return (
    <>
      {pourMoi.length ? (
        <section className="inb" aria-labelledby="attente-titre">
          <h3 id="attente-titre">{t("attendTaReponse", { nom: autreNom })}</h3>
          {pourMoi.map((d) => (
            <div className="ask" key={d.id}>
              <Resume d={d} />
              <div className="yn">
                <OneClick action={repondreAction} fields={{ demandeId: d.id, reponse: "oui" }} label={t("oui")} variant="go" />
                <OneClick action={repondreAction} fields={{ demandeId: d.id, reponse: "non" }} label={t("non")} variant="alt" />
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {deMoi.length ? (
        <section>
          <h3>{t("tesDemandes")}</h3>
          {deMoi.map((d) => {
            const sv = suivi[d.id];
            const etat = sv?.vu ? t("vu") : sv?.emailEnvoye ? t("emailEnvoye") : sv?.partage ? t("lienPartage") : t("statut.PROPOSEE");
            return (
              <div className="row suivi" key={d.id}>
                <Resume d={d} />
                <span className="st">
                  <b>{etat}</b>
                  {d.relances > 0 ? (
                    <span className="soft">{t("rappelEnvoye")}</span>
                  ) : (
                    <OneClick action={relancerAction} fields={{ demandeId: d.id }} label={t("relancer")} />
                  )}
                  <OneClick action={annulerAction} fields={{ demandeId: d.id }} label={t("annuler")} />
                </span>
                {sv ? (
                  <div className="partage">
                    {sv.echec ? <p className="err">{t("echecEnvoi")}</p> : null}
                    {sv.rappelPrevu ? <p className="soft">{t("rappelAuto")}</p> : null}
                    {!sv.emailConnu ? <p className="soft">{t("sansEmail", { nom: autreNom })}</p> : null}
                    <PartageLien demandeId={d.id} message={sv.message} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}
      {historique ? (
        <section>
          <h3>{t("historique")}</h3>
          {data.recentes.length === 0 ? <p className="soft">{t("aucune")}</p> : null}
          {data.recentes.map((d) => (
            <div className="row" key={d.id}>
              <Resume d={d} />
              <span className="st">{t(`statut.${d.statut}` as never)}</span>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}
