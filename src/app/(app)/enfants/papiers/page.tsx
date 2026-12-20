import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { CORBEILLE_JOURS, documentsVerifies, lienDocument, lienDossier, listDocuments } from "@/server/documents";
import { restaurerDocumentAction } from "@/server/actions/documents";
import { fonctionActive } from "@/lib/pays";
import { civilDateInZone, diffDays, formatCivil } from "@/lib/dates";
import { OneClick } from "../../famille/EditSheet";
import { FormAjout, FormDemande, Verification } from "@/components/documents/DocumentsForms";

/** Papiers de la famille. Les proches n'y ont jamais accès. */
export default async function PapiersPage({ searchParams }: PageProps<"/enfants/papiers">) {
  const sp = await searchParams;
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("documents");
  const view = await getFamilyView(user);
  const groupes = view.groups.filter((x) => x.myRole === "PARENT" && fonctionActive("DOCUMENTS", x.countryCode));
  const g = groupes.find((x) => x.id === sp.g) ?? groupes[0];
  if (!g) notFound();
  const autre = g.otherParent?.displayName ?? "";
  const enfants = g.children.map((c) => ({ id: c.id, nom: c.displayName }));
  const q = (x: Record<string, string>) => new URLSearchParams(x).toString();

  if (!(await documentsVerifies(user))) {
    return (
      <div className="pad fam">
        <h2>{t("titre")}</h2>
        <Verification />
      </div>
    );
  }
  const l = await listDocuments(user, g.id);
  const aujourdhui = civilDateInZone(new Date(), g.timeZone);
  const date = (d: string) => formatCivil(d, locale, { day: "numeric", month: "long", year: "numeric" });
  const octets = (n: number) => new Intl.NumberFormat(locale, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 }).format(n / 1024 / 1024);
  const nomDoc = (d: { type: string; enfant: string | null }) => {
    const type = t(`types.${d.type as "autre"}`);
    return d.enfant ? t("pourEnfant", { type, enfant: d.enfant }) : type;
  };

  return (
    <div className="pad fam">
      <div className="top flush">
        <h2>{t("titre")}</h2>
        <Link className="lk" href={`/enfants?${q({ g: g.id })}`}>
          {t("retour")}
        </Link>
      </div>
      {groupes.length > 1 ? (
        <nav className="chips" aria-label={t("titre")}>
          {groupes.map((x) => (
            <Link key={x.id} className="chip" href={`/enfants/papiers?${q({ g: x.id })}`} aria-current={x.id === g.id ? "page" : undefined}>
              {x.children.map((c) => c.displayName).join(", ")}
            </Link>
          ))}
        </nav>
      ) : null}
      <p className="soft">{t("intro")}</p>

      <section>
        {l.documents.length === 0 ? <p className="soft">{t("aucun")}</p> : null}
        {l.documents.map((d) => {
          const bientot = d.expireLe ? diffDays(aujourdhui, d.expireLe) < 92 : false;
          return (
            <div className="row" key={d.id}>
              <div className="it">
                <b>{d.titre}</b>
                <span className="soft">
                  {nomDoc(d)}
                  {" · "}
                  {d.aMoi ? (d.visibilite === "PARTAGE" ? t("ajouteParMoiPartage", { autre }) : t("ajouteParMoiPrive")) : t("ajouteParAutre", { nom: d.ajoutePar })}
                </span>
                {d.expireLe ? <span className="soft">{bientot ? <b>{t("expireBientot", { date: date(d.expireLe) })}</b> : t("expire", { date: date(d.expireLe) })}</span> : null}
              </div>
              <a className="lk" href={lienDocument(d.id, user.sessionId, "voir")} target="_blank" rel="noopener">
                {t("ouvrir")}
              </a>
              <Link className="lk" href={`/enfants/papiers/${d.id}`} aria-label={`${t("details")} : ${d.titre}`}>
                {t("details")}
              </Link>
            </div>
          );
        })}
        {l.documents.length > 1 ? (
          <a className="alt wide" href={lienDossier(g.id, user.sessionId)}>
            {t("toutTelecharger")}
          </a>
        ) : null}
        <p className="soft">{t("espace", { utilise: octets(l.utilise), quota: octets(l.quota) })}</p>
      </section>

      <FormAjout groupId={g.id} enfants={enfants} />
      {g.otherParent ? <FormDemande groupId={g.id} enfants={enfants} autre={autre} /> : null}

      {l.corbeille.length ? (
        <section>
          <h3>{t("corbeille")}</h3>
          <p className="soft">{t("corbeilleAide", { jours: CORBEILLE_JOURS })}</p>
          {l.corbeille.map((d) => (
            <div className="row" key={d.id}>
              <div className="it">
                <b>{d.titre}</b>
                <span className="soft">{nomDoc(d)}</span>
              </div>
              <OneClick action={restaurerDocumentAction} fields={{ documentId: d.id }} label={t("restaurer")} />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
