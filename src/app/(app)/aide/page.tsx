import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { fonctionActive, getPays } from "@/lib/pays";
import { getFamilyView } from "@/server/famille";
import { getAssistant, plafondMensuel, QUESTION_MAX } from "@/server/assistant";
import { consentirIAAction, effacerConversationAction, envoyerTicketAction } from "@/server/actions/assistant";
import { Assistant } from "@/components/aide/Assistant";
import { EditSheet, OneClick } from "../famille/EditSheet";

/**
 * Numéros d'urgence du pays où vit le parent.
 * Pays non renseigné : on le demande, on n'affiche jamais les numéros français par défaut.
 */
export default async function AidePage({ searchParams }: PageProps<"/aide">) {
  const sp = await searchParams;
  const user = await requireUser();
  const ta = await getTranslations("assistant");
  const view = await getFamilyView(user);
  // Assistant : groupes où la personne est parent et où la fonction est ouverte. Une conversation par groupe.
  const groupesIA = plafondMensuel() === null ? [] : view.groups.filter((x) => x.myRole === "PARENT" && fonctionActive("ASSISTANT_IA", x.countryCode));
  const gIA = groupesIA.find((x) => x.id === sp.g) ?? groupesIA[0] ?? null;
  const etat = gIA ? await getAssistant(user, gIA.id) : null;
  const locale = await getLocale();
  const t = await getTranslations("aide");
  const pays = getPays(user.countryCode);
  const countryName = user.countryCode
    ? new Intl.DisplayNames([locale, "en"], { type: "region" }).of(user.countryCode)
    : null;
  return (
    <div className="pad">
      <h2>{t("titre")}</h2>
      {gIA && etat ? (
        <section aria-label={ta("titre")}>
          {groupesIA.length > 1 ? (
            <nav className="chips" aria-label={ta("titre")}>
              {groupesIA.map((x) => (
                <Link key={x.id} className="chip" href={`/aide?${new URLSearchParams({ g: x.id }).toString()}`} aria-current={x.id === gIA.id ? "page" : undefined}>
                  {x.children.map((c) => c.displayName).join(", ")}
                </Link>
              ))}
            </nav>
          ) : null}
          <p className="soft">{ta("intro", { autre: gIA.otherParent?.displayName ?? "" })}</p>
          {!etat.consentement ? (
            <div className="stack">
              <p>{ta("consentement")}</p>
              <OneClick action={consentirIAAction} fields={{}} label={ta("accepter")} variant="go" />
            </div>
          ) : etat.plafondAtteint ? (
            <p>{ta("plafond")}</p>
          ) : (
            <Assistant key={gIA.id} groupId={gIA.id} initiaux={etat.messages} max={QUESTION_MAX} />
          )}
          <p className="soft">{ta("avertissement")}</p>
          {etat.messages.length ? (
            <OneClick action={effacerConversationAction} fields={{ groupId: gIA.id }} label={ta("effacer")} />
          ) : null}
        </section>
      ) : null}
      <EditSheet summary={ta("ecrireEquipe")} action={envoyerTicketAction} submit={ta("envoyerTicket")} variant="alt">
        <p>{ta("ticketIntro")}</p>
        <label>
          {ta("tonMessage")}
          <textarea name="message" maxLength={2000} minLength={3} required rows={4} />
        </label>
        <p className="soft">{ta("ticketReponse")}</p>
      </EditSheet>
      <section aria-labelledby="urgences">
        <h3 id="urgences">{t("urgencesTitre")}</h3>
        {!pays ? (
          <>
            <p>{t("urgencesAucunPays")}</p>
            <Link className="go wide" href="/reglages">
              {t("choisirPays")}
            </Link>
          </>
        ) : pays.urgences.length === 0 ? (
          <p>{t("urgencesNonVerifies")}</p>
        ) : (
          <>
            <p className="soft">{t("urgencesPays", { pays: countryName ?? pays.code })}</p>
            {pays.urgences.map((u) => (
              <div className="row" key={u.numero}>
                <div className="it">
                  <b>{t(`urgences.${u.usage}`)}</b>
                  {!u.urgence ? <span className="soft">{t("pasUrgence")}</span> : null}
                </div>
                <a className="go" href={`tel:${u.numero}`} aria-label={t("appeler", { numero: u.numero })}>
                  <span className="num">{u.numero}</span>
                </a>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
