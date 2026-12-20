import { getLocale, getTranslations } from "next-intl/server";
import type { SessionUser } from "@/server/auth";
import { apercuAnnuel, getAbonnement } from "@/server/abonnement";
import { formatMoney } from "@/lib/money";
import { OneClick, EditSheet } from "@/app/(app)/famille/EditSheet";
import {
  arreterAbonnementAction,
  passerAnnuelAction,
  portailAction,
  proposerPartageAction,
  reprendreAbonnementAction,
  reprendreFamilleAction,
  souscrireAction,
} from "@/server/actions/abonnement";

/** Bloc « Abonnement » de l'onglet Argent (maquette : même texte, même ordre). */
export async function SectionAbonnement({ user, groupId, autreNom, merci }: { user: SessionUser; groupId: string; autreNom: string; merci: boolean }) {
  const t = await getTranslations("abonnement");
  const locale = await getLocale();
  const a = await getAbonnement(user, groupId);
  const m = (n: number, devise: string) => formatMoney({ amount: n, currency: devise }, locale);
  const jour = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(locale, { timeZone: user.timeZone ?? undefined, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : "";
  const p = a.prix;
  const g = { groupId };
  const intervalle = (f: string) => (f === "FAMILLE_ANNUEL" ? "year" : "month");
  const annuel = a.mien?.formule === "FAMILLE_MENSUEL" && !a.mien.arret ? await apercuAnnuel(user, groupId).catch(() => null) : null;

  return (
    <section className="sub" aria-labelledby="titre-abonnement">
      <h3 id="titre-abonnement">{t("titre")}</h3>
      {merci ? (
        <p role="status" className="ok">
          {t("merci")}
        </p>
      ) : null}
      {a.etat === "essai" && !a.mien ? <p>{t("essai", { date: jour(a.essaiFin) })}</p> : null}
      {a.etat === "lecture" ? <p className="warn">{t("lecture")}</p> : null}

      {a.mien ? (
        <>
          <div className="big">{a.mien.formule === "PARENT_MENSUEL" ? t("chacun", { montant: m(a.mien.montant, a.mien.devise) }) : m(a.mien.montant, a.mien.devise)}</div>
          <p>
            {a.mien.formule === "PARENT_MENSUEL"
              ? t("partageTexte", { total: m(a.mien.montant * 2, a.mien.devise) })
              : a.mien.formule === "FAMILLE_ANNUEL"
                ? t("parAn", { nom: autreNom })
                : t("parMois", { nom: autreNom })}
          </p>
          {a.monProgramme ? (
            <p className="soft">{t("programme", { date: jour(a.monProgramme.debutPrevu), montant: m(a.monProgramme.montant, a.monProgramme.devise), intervalle: intervalle(a.monProgramme.formule) })}</p>
          ) : null}
          {a.mien.arret && !a.monProgramme ? (
            <>
              <p className="soft">{t("arretPrevu", { date: jour(a.mien.finPeriode) })}</p>
              {a.mien.formule !== "PARENT_MENSUEL" ? <OneClick action={reprendreAbonnementAction} fields={g} label={t("reprendre")} variant="go" /> : null}
            </>
          ) : null}

          {a.mien.formule === "FAMILLE_MENSUEL" && !a.mien.arret && p ? (
            <>
              {annuel ? (
                <EditSheet summary={t("passerAnnuel", { annuel: m(p.comparaison.annuel, p.devise), douzeMois: m(p.comparaison.douzeMois, p.devise) })} action={passerAnnuelAction} submit={t("confirmerAnnuel")} variant="go">
                  <input type="hidden" name="groupId" value={groupId} />
                  <input type="hidden" name="montant" value={annuel.montant} />
                  <p>{t("passerAnnuelDetail", { montant: m(annuel.montant, annuel.devise), date: jour(annuel.le.toISOString()) })}</p>
                </EditSheet>
              ) : null}
              {a.mien.partagePropose ? (
                <button className="alt wide" type="button" disabled>
                  {t("propositionEnvoyee")}
                </button>
              ) : (
                <OneClick action={proposerPartageAction} fields={g} label={t("proposerPartage", { montant: m(p.mensuelParent, p.devise) })} variant="alt" />
              )}
              {!a.autreAUnCompte ? <p className="soft">{t("autreSansCompte", { nom: autreNom })}</p> : null}
            </>
          ) : null}

          {a.mien.formule === "PARENT_MENSUEL" ? (
            <>
              {(!a.sien || a.sien.arret) && !a.monProgramme && p ? (
                <>
                  <p>{t("partageArrete", { nom: autreNom })}</p>
                  <OneClick action={reprendreFamilleAction} fields={g} label={t("continuerSeul", { montant: m(p.mensuelFamille, p.devise) })} variant="go" />
                </>
              ) : null}
              {!a.mien.arret ? <OneClick action={arreterAbonnementAction} fields={g} label={t("arreterPartage")} variant="alt" /> : null}
              <p className="soft">{t("annuelApresPartage")}</p>
            </>
          ) : null}

          {a.mien.formule !== "PARENT_MENSUEL" && (!a.mien.arret || a.monProgramme) ? (
            <EditSheet summary={t("arreter")} action={arreterAbonnementAction} submit={t("confirmerArret")} variant="lk">
              <input type="hidden" name="groupId" value={groupId} />
              <p>{t("arreterDetail", { date: jour(a.mien.finPeriode) })}</p>
            </EditSheet>
          ) : null}
          {a.fournisseur === "stripe" ? <OneClick action={portailAction} fields={g} label={t("portail")} variant="lk" /> : null}
        </>
      ) : a.sien ? (
        <>
          <p>
            {a.sien.formule === "PARENT_MENSUEL"
              ? t("autrePaieMoitie", { nom: autreNom, montant: m(a.sien.montant, a.sien.devise) })
              : a.sien.partagePropose && !a.sien.arret && p
                ? t("partagePropose", { nom: autreNom, montant: m(p.mensuelParent, p.devise) })
                : t("autrePaie", { nom: autreNom, montant: m(a.sien.montant, a.sien.devise), intervalle: intervalle(a.sien.formule) })}
          </p>
          {p && !a.sien.arret && (a.sien.formule === "PARENT_MENSUEL" || a.sien.partagePropose) ? (
            <OneClick action={souscrireAction} fields={{ ...g, formule: "PARENT_MENSUEL" }} label={t("payerMoitie", { montant: m(p.mensuelParent, p.devise) })} variant="go" />
          ) : null}
        </>
      ) : p ? (
        <>
          <div className="big">{m(p.mensuelFamille, p.devise)}</div>
          <p>{t("parMois", { nom: autreNom })}</p>
          <OneClick
            action={souscrireAction}
            fields={{ ...g, formule: "FAMILLE_ANNUEL" }}
            label={t("sabonnerAnnuel", { annuel: m(p.comparaison.annuel, p.devise), douzeMois: m(p.comparaison.douzeMois, p.devise) })}
            variant="go"
          />
          <p className="soft">{t("annuelAide")}</p>
          <OneClick action={souscrireAction} fields={{ ...g, formule: "FAMILLE_MENSUEL" }} label={t("sabonnerMensuel", { montant: m(p.mensuelFamille, p.devise) })} variant="alt" />
        </>
      ) : null}
    </section>
  );
}
