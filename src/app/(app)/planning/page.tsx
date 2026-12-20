import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { getMesCouleurs, getPlanning, listDemandes, listVacances } from "@/server/planning";
import { db } from "@/server/db";
import { suiviDemandes } from "@/server/liens";
import { addDays, civilDateInZone, formatCivil, parseCivil, startOfWeek } from "@/lib/dates";
import { getPays, premierJour } from "@/lib/pays";
import { Calendrier } from "@/components/planning/Calendrier";
import { Demandes } from "@/components/planning/Demandes";
import { FormEchange, FormPeriode, FormRythme, type ContexteFormulaires } from "@/components/planning/Formulaires";
import { VacancesForms } from "@/components/planning/VacancesForms";
import { couleurCss } from "@/components/planning/couleur";
import { Agenda } from "@/components/planning/Agenda";
import { etatLienAgenda } from "@/server/agenda";

function moisValide(m: string | undefined): string | null {
  return m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? `${m}-01` : null;
}

function decalerMois(premier: string, n: number): string {
  const { y, m } = parseCivil(premier);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export default async function PlanningPage({ searchParams }: PageProps<"/planning">) {
  const sp = await searchParams;
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("planning");
  const view = await getFamilyView(user);
  const g = view.groups.find((x) => x.id === sp.g) ?? view.groups[0];
  const estParent = g.myRole === "PARENT";

  // Aujourd'hui dans le fuseau du groupe ; le mois affiché vient de l'adresse.
  const auj = civilDateInZone(new Date(), g.timeZone);
  const mois = moisValide(typeof sp.m === "string" ? sp.m : undefined) ?? `${auj.slice(0, 7)}-01`;
  const premier = premierJour(user.countryCode ?? g.countryCode);
  const debutGrille = startOfWeek(mois, premier);
  const plan = await getPlanning(user, g.id, debutGrille, addDays(debutGrille, 41));
  const couleurs = await getMesCouleurs(user);

  const autre = plan.parents.find((p) => p.id !== plan.monId);
  const autreNom = estParent ? (g.otherParent?.displayName ?? "") : "";
  const [demandes, suivi, vacances, avenir, rythme, agenda] = await Promise.all([
    estParent ? listDemandes(user, g.id) : null,
    estParent ? suiviDemandes(user, g.id) : {},
    listVacances(user, g.id),
    estParent ? getPlanning(user, g.id, addDays(auj, 1), addDays(auj, 120)) : null,
    db.planningDemande.findFirst({
      where: { groupId: g.id, type: "RYTHME", statut: "ACCEPTEE" },
      orderBy: { debut: "desc" },
      select: { rythmeType: true, relaisHeure: true, relaisLieu: true, debut: true },
    }),
    estParent ? etatLienAgenda(user, g.id) : null,
  ]);

  const ctx: ContexteFormulaires | null =
    estParent && autre && avenir
      ? {
          groupId: g.id,
          monId: plan.monId,
          autreId: autre.id,
          autreNom,
          demain: addDays(auj, 1),
          avenir: Object.fromEntries(avenir.jours.map((j) => [j.nuit, j.estMoi])),
          vacances: vacances.vacances.map((v) => ({
            id: v.id,
            libelle: v.libelle,
            premiereNuit: v.premiereNuit,
            derniereNuit: v.derniereNuit,
            relaisPropose: v.relaisPropose,
          })),
        }
      : null;
  const regions = getPays(g.countryCode)?.vacances?.regions ?? [];
  const ta = await getTranslations("agenda");
  const format = await getFormatter();
  const fmtInstant = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: user.timeZone ?? g.timeZone });
  const fmt = (d: string) => formatCivil(d, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const lien = (m: string) => `/planning?${new URLSearchParams({ g: g.id, m }).toString()}`;

  return (
    <div className="pad planning">
      <div className="top flush">
        <h2>{t("titre")}</h2>
        <div className="arr">
          <Link className="alt" href={lien(decalerMois(mois, -1))} aria-label={t("moisPrecedent")}>
            <span aria-hidden="true">{"‹"}</span>
          </Link>
          <Link className="alt" href={lien(decalerMois(mois, 1))} aria-label={t("moisSuivant")}>
            <span aria-hidden="true">{"›"}</span>
          </Link>
        </div>
      </div>

      {view.groups.length > 1 ? (
        <nav className="chips" aria-label={t("groupes")}>
          {view.groups.map((x) => (
            <Link
              key={x.id}
              className="chip"
              href={`/planning?${new URLSearchParams({ g: x.id }).toString()}`}
              aria-current={x.id === g.id ? "page" : undefined}
            >
              {x.children.map((c) => c.displayName).join(", ")}
            </Link>
          ))}
        </nav>
      ) : null}

      <p className="soft">{t("aide")}</p>
      <Calendrier mois={mois} jours={plan.jours} premierJour={premier} aujourdhui={plan.aujourdhui} couleurs={couleurs} />

      <div className="legende">
        <span style={{ ["--c" as string]: couleurCss(couleurs.moi) }}>{t("toi")}</span>
        {plan.parents
          .filter((p) => p.id !== plan.monId)
          .map((p) => (
            <span key={p.id} style={{ ["--c" as string]: couleurCss(couleurs.autre) }}>
              {p.nom}
            </span>
          ))}
        <span className="soft">{t("legendeAujourdhui")}</span>
        <span className="soft">{t("legendeAttente")}</span>
      </div>

      {plan.rupturesParite.map((d) => (
        <p className="alerte" role="note" key={d}>
          {t("parite", { annee: Number(d.slice(0, 4)), date: fmt(d) })}
        </p>
      ))}

      {rythme?.rythmeType ? (
        <p className="soft">
          {rythme.debut && rythme.debut > auj
            ? t("rythmeAVenir", { date: fmt(rythme.debut), rythme: t(`rythmes.${rythme.rythmeType}` as never) })
            : t("rythmeActuel", { rythme: t(`rythmes.${rythme.rythmeType}` as never) })}{" "}
          {rythme.relaisHeure
            ? rythme.relaisLieu
              ? t("relaisHeureLieu", { heure: rythme.relaisHeure, lieu: rythme.relaisLieu })
              : t("relaisHeure", { heure: rythme.relaisHeure })
            : null}
        </p>
      ) : estParent ? (
        <p className="soft">{t("sansRythme", { nom: autreNom })}</p>
      ) : null}

      {ctx ? (
        <div className="act">
          <FormEchange c={ctx} open={sp.echanger === "1"} />
          <FormPeriode c={ctx} />
          <FormRythme c={ctx} />
        </div>
      ) : null}

      {demandes ? <Demandes data={demandes} suivi={suivi} autreNom={autreNom} /> : null}

      <section>
        <h3>{t("vacances.titre")}</h3>
        {vacances.vacances.length === 0 ? <p className="soft">{t("vacances.aucune")}</p> : null}
        {vacances.vacances.map((v) => (
          <div className="row" key={v.id}>
            <div className="it">
              <b>{t("vacances.ligne", { libelle: v.libelle, de: fmt(v.premiereNuit), a: fmt(v.derniereNuit), nuits: v.nuits })}</b>
              <span className="soft">{t("vacances.relaisPropose", { date: fmt(v.relaisPropose) })}</span>
            </div>
          </div>
        ))}
        {estParent ? <VacancesForms groupId={g.id} regions={regions} region={vacances.region} /> : null}
      </section>

      {estParent ? (
        <Agenda
          groupId={g.id}
          actif={!!agenda}
          etat={
            agenda
              ? `${ta("actifDepuis", { date: fmtInstant(agenda.creeLe) })} ${agenda.dernierLe ? ta("luLe", { date: fmtInstant(agenda.dernierLe) }) : ta("jamaisLu")}`
              : null
          }
        />
      ) : null}
    </div>
  );
}
