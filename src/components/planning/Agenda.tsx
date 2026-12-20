"use client";

import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { creerLienAgendaAction, revoquerLienAgendaAction } from "@/server/actions/installation";

/** Lien privé d'abonnement d'agenda : montré une seule fois, révocable à tout moment. */
export function Agenda({ groupId, actif, etat }: { groupId: string; actif: boolean; etat: string | null }) {
  const t = useTranslations("agenda");
  return (
    <section>
      <h3>{t("titre")}</h3>
      <p className="soft">{t("info")}</p>
      {etat ? <p className="soft">{etat}</p> : null}
      <ActionForm action={creerLienAgendaAction} className="stack">
        {(s) =>
          s?.ok && s.data?.https ? (
            <div className="stack">
              <a className="go wide" href={s.data.google} target="_blank" rel="noopener noreferrer">
                {t("google")}
              </a>
              <a className="alt wide" href={s.data.webcal}>
                {t("apple")}
              </a>
              <label>
                {t("copier")}
                <input readOnly value={s.data.https} onFocus={(e) => e.currentTarget.select()} />
              </label>
              <p className="soft">{t("unique")}</p>
            </div>
          ) : (
            <>
              <input type="hidden" name="groupId" value={groupId} />
              <Submit variant={actif ? "alt" : "go"} wide>
                {actif ? t("nouveau") : t("creer")}
              </Submit>
            </>
          )
        }
      </ActionForm>
      {/* Toujours monté : le message de confirmation reste visible une fois le lien coupé. */}
      <ActionForm action={revoquerLienAgendaAction} successKey="agenda.coupe">
        {actif ? (
          <>
            <input type="hidden" name="groupId" value={groupId} />
            <Submit variant="lk">{t("couper")}</Submit>
          </>
        ) : null}
      </ActionForm>
    </section>
  );
}
