import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { CLES_INFOS, getEnfants } from "@/server/enfants";
import { addDays, formatCivil, toEpochDay } from "@/lib/dates";
import { texteMessage } from "@/lib/email/modeles";
import { bienArrivesAction, cocherDevoirAction, demanderNouvellesAction, retirerActiviteAction } from "@/server/actions/enfants";
import { OneClick } from "../famille/EditSheet";
import { FormActivite, FormCarnet, FormDevoir, FormInfos } from "@/components/enfants/EnfantsForms";
import { MarquerLu } from "@/components/enfants/Lu";
import { PartagePosition } from "@/components/enfants/Position";
import { getPositions } from "@/server/position";
import { fonctionActive } from "@/lib/pays";

export default async function EnfantsPage({ searchParams }: PageProps<"/enfants">) {
  const sp = await searchParams;
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("enfants");
  const view = await getFamilyView(user);
  const g = view.groups.find((x) => x.id === sp.g) ?? view.groups[0];
  const e = await getEnfants(user, g.id);
  const estParent = e.role === "PARENT";
  const pos = estParent ? await getPositions(user, g.id) : null;
  const tp = await getTranslations("position");
  const heure = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: user.timeZone ?? undefined, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const autreNom = g.otherParent?.displayName ?? "";
  const date = (d: string) => formatCivil(d, locale, { weekday: "long", day: "numeric", month: "long" });
  const sac = [...new Set(e.activites.filter((a) => a.affaires && toEpochDay(a.date) <= toEpochDay(addDays(e.aujourdhui, 7))).map((a) => a.affaires!))];
  const devoirsRestants = e.devoirs.filter((d) => !d.fait).map((d) => `${d.enfant} : ${d.texte}`);
  const nouvellesRecues = e.messages.filter((m) => m.type === "nouvelles" && !m.deMoi && !m.repondu);
  const nonLus = e.messages.filter((m) => !m.deMoi && !m.lu).map((m) => m.id);

  return (
    <div className="pad fam">
      <div className="top flush">
        <h2>{t("titre")}</h2>
        {estParent ? (
          <Link className="lk" href="/famille">
            {t("gererFamille")}
          </Link>
        ) : null}
        {estParent && fonctionActive("DOCUMENTS", g.countryCode) ? (
          <Link className="lk" href={`/enfants/papiers?${new URLSearchParams({ g: g.id }).toString()}`}>
            {t("papiers")}
          </Link>
        ) : null}
      </div>

      {view.groups.length > 1 ? (
        <nav className="chips" aria-label={t("titre")}>
          {view.groups.map((x) => (
            <Link key={x.id} className="chip" href={`/enfants?${new URLSearchParams({ g: x.id }).toString()}`} aria-current={x.id === g.id ? "page" : undefined}>
              {x.children.map((c) => c.displayName).join(", ")}
            </Link>
          ))}
        </nav>
      ) : null}

      {estParent ? (
        <section className="sms">
          <h3>{e.ceSoirParent === null ? t("sansRythme") : e.ceSoirChezMoi ? t("avecToi") : t("chezAutre", { nom: autreNom })}</h3>
          {nouvellesRecues.length ? (
            <>
              <p>{texteMessage(locale, "nouvelles", nouvellesRecues[0].payload, nouvellesRecues[0].auteur)}</p>
              <OneClick action={bienArrivesAction} fields={{ groupId: g.id }} label={t("repondreArrives")} variant="go" />
            </>
          ) : e.ceSoirChezMoi ? (
            <>
              <p className="soft">{t("rassure", { nom: autreNom })}</p>
              <OneClick action={bienArrivesAction} fields={{ groupId: g.id }} label={t("bienArrives")} variant="go" />
            </>
          ) : e.ceSoirParent ? (
            <OneClick action={demanderNouvellesAction} fields={{ groupId: g.id }} label={t("demanderNouvelles")} variant="alt" />
          ) : null}
          {pos?.active ? (
            <>
              {pos.autre ? (
                <div className="stack" role="status">
                  <b>{tp("autre", { nom: autreNom })}</b>
                  <p className="soft">{tp("autreMaj", { heure: heure(pos.autre.majLe), fin: heure(pos.autre.finLe) })}</p>
                  <a
                    className="lk"
                    href={`https://www.openstreetmap.org/?${new URLSearchParams({ mlat: String(pos.autre.lat), mlon: String(pos.autre.lng) })}#map=16/${pos.autre.lat}/${pos.autre.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tp("voirCarte")}
                  </a>
                </div>
              ) : null}
              <PartagePosition groupId={g.id} autreNom={autreNom} finInitiale={pos.mienne?.finLe ?? null} />
            </>
          ) : null}
        </section>
      ) : null}

      <section>
        <h3>{t("programme")}</h3>
        {e.activites.length === 0 ? <p className="soft">{t("aucuneActivite")}</p> : null}
        {e.activites.map((a) => (
          <div className="row" key={`${a.id}-${a.date}`}>
            <div className="it">
              <b>{[a.titre, a.enfant ?? t("tous")].join(", ")}</b>
              <span className="soft">{[date(a.date), a.heure, a.lieu].filter(Boolean).join(", ")}</span>
              <span className="soft">
                {t("accompagne", { moi: a.accompagnateur.estMoi === true ? "oui" : a.accompagnateur.nom ? "non" : "aucun", nom: a.accompagnateur.nom ?? "" })}
                {a.hebdo ? `, ${t("chaqueSemaineLigne").toLowerCase()}` : ""}
              </span>
              {a.affaires ? <span className="soft">{t("sac", { affaires: a.affaires })}</span> : null}
            </div>
            {estParent ? <OneClick action={retirerActiviteAction} fields={{ activiteId: a.id }} label={t("retirer")} ariaLabel={t("retirerAria", { titre: a.titre })} /> : null}
          </div>
        ))}
        {estParent ? <FormActivite groupId={g.id} enfants={e.enfants} autreNom={autreNom} aujourdhui={e.aujourdhui} /> : null}
      </section>

      {estParent ? (
        <>
          <section>
            <h3>{t("devoirs")}</h3>
            {e.devoirs.length === 0 ? <p className="soft">{t("aucunDevoir")}</p> : null}
            {e.devoirs.map((d) => (
              <div className={`row${d.fait ? " fait" : ""}`} key={d.id}>
                <div className="it">
                  <b>{d.texte}</b>
                  <span className="soft">{t("pourLe", { enfant: d.enfant, date: date(d.pourLe) })}</span>
                </div>
                <OneClick
                  action={cocherDevoirAction}
                  fields={{ devoirId: d.id, fait: d.fait ? "0" : "1" }}
                  label={<span aria-hidden="true" className={`case${d.fait ? " cochee" : ""}`} />}
                  ariaLabel={d.texte}
                  role="checkbox"
                  checked={d.fait}
                />
              </div>
            ))}
            <FormDevoir groupId={g.id} enfants={e.enfants} autreNom={autreNom} aujourdhui={e.aujourdhui} />
          </section>

          <section>
            <h3>{t("carnet")}</h3>
            <FormCarnet groupId={g.id} autreNom={autreNom} sac={sac} devoirs={devoirsRestants} />
          </section>

          <section>
            <h3>{t("infos")}</h3>
            <p className="soft">{t("infosAide")}</p>
            {e.enfants.map((c) => (
              <FormInfos key={c.id} childId={c.id} nom={c.nom} cles={CLES_INFOS} valeurs={e.infos[c.id] ?? {}} />
            ))}
          </section>

          <section>
            <h3>{t("messages")}</h3>
            <MarquerLu ids={nonLus} />
            {e.messages.length === 0 ? <p className="soft">{t("aucunMessage")}</p> : null}
            {e.messages.map((m) => (
              <div className="row" key={m.id}>
                <div className="it">
                  <span>{texteMessage(locale, m.type, m.payload, m.auteur)}</span>
                  <span className="soft">{m.deMoi ? t("parMoi") : t("par", { nom: m.auteur })}</span>
                </div>
                {m.deMoi && m.lu ? <span className="st">{t("lu")}</span> : null}
              </div>
            ))}
          </section>
        </>
      ) : null}
    </div>
  );
}
