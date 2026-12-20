import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { documentsVerifies, getDocument, lienDocument } from "@/server/documents";
import { annulerLienDocumentAction, changerVisibiliteAction, supprimerDocumentAction } from "@/server/actions/documents";
import { AppError } from "@/server/errors";
import { env } from "@/server/env";
import { formatCivil } from "@/lib/dates";
import { OneClick } from "../../../famille/EditSheet";
import { FormExterieur, FormModifier, Verification } from "@/components/documents/DocumentsForms";

export default async function DocumentPage({ params }: PageProps<"/enfants/papiers/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("documents");
  if (!(await documentsVerifies(user))) {
    return (
      <div className="pad fam">
        <h2>{t("titre")}</h2>
        <Verification />
      </div>
    );
  }
  let d;
  try {
    d = await getDocument(user, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const view = await getFamilyView(user);
  const groupe = view.groups.find((x) => x.id === d.groupId);
  const autre = groupe?.otherParent?.displayName ?? "";
  const enfants = (groupe?.children ?? []).map((c) => ({ id: c.id, nom: c.displayName }));
  const quand = (x: Date) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: user.timeZone ?? undefined }).format(x);
  const type = t(`types.${d.type as "autre"}`);

  return (
    <div className="pad fam">
      <div className="top flush">
        <h2>{d.titre}</h2>
        <Link className="lk" href={`/enfants/papiers?${new URLSearchParams({ g: d.groupId }).toString()}`}>
          {t("retour")}
        </Link>
      </div>
      <p className="soft">
        {d.enfant ? t("pourEnfant", { type, enfant: d.enfant }) : type}
        {d.expireLe ? ` · ${t("expire", { date: formatCivil(d.expireLe, locale, { day: "numeric", month: "long", year: "numeric" }) })}` : ""}
      </p>
      <div className="stack">
        <a className="go wide" href={lienDocument(d.id, user.sessionId, "voir")} target="_blank" rel="noopener">
          {t("ouvrir")}
        </a>
        <a className="alt wide" href={lienDocument(d.id, user.sessionId, "telecharger")}>
          {t("telecharger")}
        </a>
        {!d.aMoi ? <p className="soft">{t("copieFiligrane", { app: env.appName })}</p> : null}
      </div>

      {d.aMoi ? (
        <section>
          <h3>{t("visibilite")}</h3>
          <p className="soft">{d.visibilite === "PARTAGE" ? t("ajouteParMoiPartage", { autre }) : t("ajouteParMoiPrive")}</p>
          {d.visibilite === "PARTAGE" ? (
            <>
              <OneClick action={changerVisibiliteAction} fields={{ documentId: d.id, visibilite: "PRIVE" }} label={t("retirerA", { autre })} variant="alt" />
              <p className="soft">{t("retraitAide")}</p>
            </>
          ) : autre ? (
            <OneClick action={changerVisibiliteAction} fields={{ documentId: d.id, visibilite: "PARTAGE" }} label={t("partagerAvec", { autre })} variant="alt" />
          ) : null}
          <FormModifier documentId={d.id} enfants={enfants} valeurs={{ type: d.type, childId: d.childId, titre: d.titre, expireLe: d.expireLe }} />
        </section>
      ) : null}

      <section>
        <FormExterieur documentId={d.id} />
        {d.liens.length ? (
          <>
            <h3>{t("liensActifs")}</h3>
            {d.liens.map((l) => (
              <div className="row" key={l.id}>
                <div className="it">
                  <span>{t("lienLigne", { destinataire: l.destinataire, but: l.but, date: quand(l.expireLe), n: l.restantes })}</span>
                </div>
                {l.deMoi || d.aMoi ? <OneClick action={annulerLienDocumentAction} fields={{ lienId: l.id }} label={t("annuler")} /> : null}
              </div>
            ))}
          </>
        ) : null}
      </section>

      <section>
        <h3>{t("journal")}</h3>
        {d.journal.map((e, i) => (
          <p className="soft" key={i}>
            {t("journalLigne", { action: e.action, par: e.par ?? "vide", le: quand(e.le) })}
          </p>
        ))}
      </section>

      {d.aMoi ? <OneClick action={supprimerDocumentAction} fields={{ documentId: d.id, groupId: d.groupId }} label={t("supprimer")} /> : null}
    </div>
  );
}
