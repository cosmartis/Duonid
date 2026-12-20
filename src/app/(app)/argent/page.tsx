import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { getArgent } from "@/server/argent";
import { getMesCouleurs } from "@/server/planning";
import { addDays, formatCivil } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { couleurCss } from "@/components/planning/couleur";
import { TEXTE_SUR_COULEUR } from "@/lib/planning/couleurs";
import { OneClick } from "../famille/EditSheet";
import { FormDepense, FormRemboursement } from "@/components/argent/ArgentForms";
import { SectionAbonnement } from "@/components/argent/Abonnement";
import { SectionPaiementParents } from "@/components/argent/PaiementParents";
import {
  annulerDepenseAction,
  arreterMensuelleAction,
  confirmerRemboursementAction,
  repondreDepenseAction,
} from "@/server/actions/argent";

export default async function ArgentPage({ searchParams }: PageProps<"/argent">) {
  const sp = await searchParams;
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("argent");
  const view = await getFamilyView(user);
  const g = view.groups.find((x) => x.id === sp.g) ?? view.groups[0];
  const a = await getArgent(user, g.id);
  const couleurs = await getMesCouleurs(user);
  const autreNom = a.autre?.nom ?? "";
  const m = (n: number, devise = a.devise) => formatMoney({ amount: n, currency: devise }, locale);
  const jour = (d: string) => formatCivil(d, locale, { day: "numeric", month: "short" });
  const aRepondre = a.depenses.filter((d) => d.statut === "PROPOSEE" && !d.deMoi);
  const rembAConfirmer = a.remboursements.filter((r) => r.statut === "PROPOSEE" && r.pourMoi);
  const enAttente = a.depenses.filter((d) => d.statut === "PROPOSEE").length;
  const devises = [...new Set([a.devise, ...Intl.supportedValuesOf("currency")])];
  const releveDu = addDays(a.aujourdhui, -90);

  return (
    <div className="pad fam">
      <h2>{t("titre")}</h2>

      {view.groups.length > 1 ? (
        <nav className="chips" aria-label={t("titre")}>
          {view.groups.map((x) => (
            <Link key={x.id} className="chip" href={`/argent?${new URLSearchParams({ g: x.id }).toString()}`} aria-current={x.id === g.id ? "page" : undefined}>
              {x.children.map((c) => c.displayName).join(", ")}
            </Link>
          ))}
        </nav>
      ) : null}

      <section className="bal" style={{ background: couleurCss(couleurs.moi), color: TEXTE_SUR_COULEUR }} aria-live="polite">
        {a.autre ? (
          <>
            <p>{a.solde.onMeDoit ? t("teDoit", { nom: autreNom }) : a.solde.jeDois ? t("tuDois", { nom: autreNom }) : t("quittes")}</p>
            <div className="big">{m(a.solde.montant)}</div>
            <p>{t("enAttente", { n: enAttente })}</p>
          </>
        ) : (
          <p>{t("seul")}</p>
        )}
      </section>

      <details>
        <summary className="lk">{t("detail")}</summary>
        <div className="sheet">
          {a.detail.length === 0 ? <p className="soft">{t("detailVide")}</p> : null}
          <ul className="calc">
            {a.detail.map((d, i) => (
              <li key={i}>
                <span>{[d.type === "depense" ? t("detailDepense", { libelle: d.libelle }) : t("detailRemboursement"), jour(d.date)].join(", ")}</span>
                <b>{(d.effet < 0 ? "− " : "+ ") + m(Math.abs(d.effet))}</b>
              </li>
            ))}
          </ul>
          <p className="soft">{t("autreDevise")}</p>
        </div>
      </details>

      {aRepondre.length || rembAConfirmer.length ? (
        <section>
          <h3>{t("aRepondre")}</h3>
          {aRepondre.map((d) => (
            <div className="row suivi" key={d.id}>
              <div className="it">
                <b>{t("depenseDe", { nom: d.payePar, montant: m(d.montant, d.devise), libelle: d.libelle, part: m(d.partAutre, d.devise) })}</b>
                {d.taux ? <span className="soft">{t("taux2", { montant: m(d.montant, d.devise), taux: d.taux })}</span> : null}
                {d.ticket ? (
                  <a href={d.ticket} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="tk" src={d.ticket} alt={t("voirTicket", { libelle: d.libelle })} />
                  </a>
                ) : null}
              </div>
              <div className="two">
                <OneClick action={repondreDepenseAction} fields={{ depenseId: d.id, accepte: "1" }} label={t("oui")} variant="go" />
                <OneClick action={repondreDepenseAction} fields={{ depenseId: d.id, accepte: "0" }} label={t("non")} variant="alt" />
              </div>
            </div>
          ))}
          {rembAConfirmer.map((r) => (
            <div className="row suivi" key={r.id}>
              <div className="it">
                <b>{t("remboursementDe", { nom: autreNom, montant: m(r.montant, r.devise) })}</b>
              </div>
              <div className="two">
                <OneClick action={confirmerRemboursementAction} fields={{ remboursementId: r.id, recu: "1" }} label={t("recu")} variant="go" />
                <OneClick action={confirmerRemboursementAction} fields={{ remboursementId: r.id, recu: "0" }} label={t("pasRecu")} variant="alt" />
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {a.autre ? (
        <div className="stack">
          <FormDepense groupId={g.id} devise={a.devise} devises={devises} autreNom={autreNom} aujourdhui={a.aujourdhui} />
          {a.solde.jeDois ? <FormRemboursement groupId={g.id} autreNom={autreNom} aujourdhui={a.aujourdhui} /> : null}
          <details>
            <summary className="alt wide">{t("releve")}</summary>
            <form className="form sheet" method="get" action="/releve">
              <input type="hidden" name="g" value={g.id} />
              <label>
                {t("contenu")}
                <select name="type" defaultValue="depenses">
                  <option value="depenses">{t("contenuDepenses")}</option>
                  <option value="echanges">{t("contenuEchanges")}</option>
                </select>
              </label>
              <div className="two">
                <label>
                  {t("du")}
                  <input name="du" type="date" max={a.aujourdhui} defaultValue={releveDu} required />
                </label>
                <label>
                  {t("au")}
                  <input name="au" type="date" max={a.aujourdhui} defaultValue={a.aujourdhui} required />
                </label>
              </div>
              <p className="soft">{t("releveAide")}</p>
              <button className="go wide" type="submit">
                {t("telecharger")}
              </button>
            </form>
          </details>
        </div>
      ) : null}

      <section>
        <h3>{t("depenses")}</h3>
        {a.depenses.length === 0 ? <p className="soft">{t("aucuneDepense")}</p> : null}
        {a.depenses.map((d) => (
          <div className="row" key={d.id}>
            {d.ticket ? (
              <a href={d.ticket} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="tk" src={d.ticket} alt={t("voirTicket", { libelle: d.libelle })} />
              </a>
            ) : null}
            <div className="it">
              <b>{d.libelle}</b>
              <span className="soft">
                {t("ligne", {
                  mensuelle: d.mensuelle ? "oui" : "non",
                  date: jour(d.date),
                  moi: d.deMoi ? "oui" : "non",
                  nom: d.deMoi ? autreNom : d.payePar,
                  part: m(d.partAutre, d.montantGroupe !== null ? a.devise : d.devise),
                })}
              </span>
              {d.taux ? <span className="soft">{t("taux2", { montant: m(d.montant, d.devise), taux: d.taux })}</span> : null}
            </div>
            <div className="st">
              <span className="amt">{m(d.montantGroupe ?? d.montant, d.montantGroupe !== null ? a.devise : d.devise)}</span>
              <span>{d.arretee ? t("arretee") : t("statut", { s: d.statut })}</span>
              {d.deMoi && d.statut === "PROPOSEE" ? <OneClick action={annulerDepenseAction} fields={{ depenseId: d.id }} label={t("annuler")} /> : null}
              {d.origine && d.statut === "ACCEPTEE" && !d.arretee ? <OneClick action={arreterMensuelleAction} fields={{ depenseId: d.id }} label={t("arreter")} /> : null}
            </div>
          </div>
        ))}
      </section>

      {a.remboursements.length ? (
        <section>
          <h3>{t("remboursements")}</h3>
          {a.remboursements.map((r) => (
            <div className="row" key={r.id}>
              <div className="it">
                <span className="soft">{t("rembLigne", { date: jour(r.date), moi: r.deMoi ? "oui" : "non", nom: autreNom })}</span>
              </div>
              <div className="st">
                <span className="amt">{m(r.montant, r.devise)}</span>
                <span>{t("rembStatut", { s: r.statut })}</span>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <SectionPaiementParents user={user} groupId={g.id} autreNom={autreNom || (g.otherParent?.displayName ?? "")} retour={sp.compte === "retour"} />
      <SectionAbonnement user={user} groupId={g.id} autreNom={autreNom || (g.otherParent?.displayName ?? "")} merci={sp.abonnement === "ok"} />
    </div>
  );
}
