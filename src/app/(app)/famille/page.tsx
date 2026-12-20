import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import {
  addChildAction,
  archiveChildAction,
  inviteProcheAction,
  removeProcheAction,
  renameChildAction,
  renameOtherParentAction,
  setMyNameAction,
} from "@/server/actions/famille";
import { EditSheet, OneClick } from "./EditSheet";

export default async function FamillePage() {
  const user = await requireUser();
  const t = await getTranslations("famille");
  const view = await getFamilyView(user);
  return (
    <>
      <div className="top">
        <h2>{t("titre")}</h2>
        <Link className="lk" href="/">
          {(await getTranslations("nav"))("fermer")}
        </Link>
      </div>
      <div className="pad fam">
        <section>
          <h3>{t("moi")}</h3>
          <div className="row">
            <div className="it">
              <b data-testid="mon-prenom">{view.me.displayName}</b>
              <span className="soft">{t("monPrenomAide")}</span>
            </div>
          </div>
          <EditSheet summary={t("modifier")} action={setMyNameAction} submit={t("enregistrer")}>
            <label>
              {t("prenomOuSurnom")}
              <input name="name" maxLength={20} defaultValue={view.me.displayName ?? ""} required />
            </label>
            <p className="soft">{t("monPrenomInfo")}</p>
          </EditSheet>
        </section>

        {view.groups.map((g) =>
          g.myRole === "PROCHE" ? (
            <section key={g.id}>
              <h3>{t("lesEnfants")}</h3>
              <p className="soft">{t("vueProche")}</p>
              {g.children.map((c) => (
                <div className="row" key={c.id}>
                  <b>{c.displayName}</b>
                </div>
              ))}
            </section>
          ) : (
            <section key={g.id} className="pad" style={{ padding: 0 }} data-testid="groupe">
              <div>
                <h3>{t("lesEnfants")}</h3>
                {g.children.map((c) => (
                  <div className="row" key={c.id}>
                    <div className="it">
                      <b>{c.displayName}</b>
                      <span className="soft">{t("avec", { nom: g.otherParent?.displayName ?? "" })}</span>
                    </div>
                    <EditSheet summary={t("renommer")} action={renameChildAction} submit={t("enregistrer")}>
                      <input type="hidden" name="childId" value={c.id} />
                      <label>
                        {t("prenomOuSurnom")}
                        <input name="name" maxLength={20} defaultValue={c.displayName} required />
                      </label>
                    </EditSheet>
                    {g.children.length > 1 ? (
                      <OneClick action={archiveChildAction} fields={{ childId: c.id }} label={t("archiver")} />
                    ) : null}
                  </div>
                ))}
                {g.archivedCount > 0 ? <p className="soft">{t("archives", { count: g.archivedCount })}</p> : null}
                <EditSheet summary={t("ajouterEnfant")} action={addChildAction} submit={t("ajouterEnfant")} variant="go">
                  <input type="hidden" name="groupId" value={g.id} />
                  <label>
                    {t("prenomOuSurnom")}
                    <input name="name" maxLength={20} required />
                  </label>
                </EditSheet>
              </div>

              {g.otherParent ? (
                <div>
                  <h3>{t("autreParent")}</h3>
                  <div className="row">
                    <div className="it">
                      <b>{g.otherParent.displayName}</b>
                      <span className="soft">
                        {g.otherParent.confirmed ? t("autreParentConfirme") : t("autreParentEnAttente")}
                      </span>
                      {g.otherParent.emailMasked ? (
                        <span className="soft">{t("emailMasque", { email: g.otherParent.emailMasked })}</span>
                      ) : null}
                      {g.otherParent.phoneMasked ? (
                        <span className="soft">{t("telMasque", { tel: g.otherParent.phoneMasked })}</span>
                      ) : null}
                    </div>
                  </div>
                  {g.otherParent.confirmed ? (
                    <p className="soft">{t("seulLuiModifie")}</p>
                  ) : (
                    <EditSheet summary={t("modifier")} action={renameOtherParentAction} submit={t("enregistrer")}>
                      <input type="hidden" name="memberId" value={g.otherParent.memberId} />
                      <label>
                        {t("prenomAutre")}
                        <input name="name" maxLength={20} defaultValue={g.otherParent.displayName} required />
                      </label>
                    </EditSheet>
                  )}
                </div>
              ) : null}

              <div>
                <h3>{t("lesProches")}</h3>
                <p className="soft">{t("prochesInfo")}</p>
                {g.proches.length === 0 ? <p className="soft">{t("aucunProche")}</p> : null}
                {g.proches.map((p) => (
                  <div className="row" key={p.memberId}>
                    <div className="it">
                      <b>{p.displayName}</b>
                      <span className="soft">
                        {p.invitedByMe
                          ? t("inviteParToi", { relation: p.relation })
                          : t("inviteParAutre", { relation: p.relation, nom: p.inviterName })}
                        {p.pending ? ` · ${t("enAttente")}` : ""}
                      </span>
                    </div>
                    {p.invitedByMe ? (
                      <OneClick action={removeProcheAction} fields={{ memberId: p.memberId }} label={t("retirer")} />
                    ) : null}
                  </div>
                ))}
                <EditSheet summary={t("inviterProche")} action={inviteProcheAction} submit={t("inviter")} variant="alt">
                  <input type="hidden" name="groupId" value={g.id} />
                  <label>
                    {t("prenomProche")}
                    <input name="name" maxLength={20} required />
                  </label>
                  <label>
                    {t("relationProche")}
                    <input name="relation" maxLength={40} required />
                    <span className="soft">{t("relationExemple")}</span>
                  </label>
                  <label>
                    {t("emailProche")}
                    <input name="email" type="email" inputMode="email" required />
                    <span className="soft">{t("emailProcheAide")}</span>
                  </label>
                </EditSheet>
              </div>
            </section>
          ),
        )}

        <section>
          <Link className="alt wide" href="/bienvenue">
            {t("nouveauGroupe")}
          </Link>
          <p className="soft">{t("nouveauGroupeInfo")}</p>
        </section>
      </div>
    </>
  );
}
