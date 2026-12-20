"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { EditSheet } from "@/app/(app)/famille/EditSheet";
import { ajouterActiviteAction, ajouterDevoirAction, envoyerCarnetAction, infosEnfantAction } from "@/server/actions/enfants";

type Enfant = { id: string; nom: string };

export function FormActivite({ groupId, enfants, autreNom, aujourdhui }: { groupId: string; enfants: Enfant[]; autreNom: string; aujourdhui: string }) {
  const t = useTranslations("enfants");
  const [hebdo, setHebdo] = useState("0");
  return (
    <EditSheet summary={t("ajouterActivite")} action={ajouterActiviteAction} submit={t("enregistrerActivite", { nom: autreNom })} variant="go">
      <input type="hidden" name="groupId" value={groupId} />
      <div className="two">
        <label>
          {t("type")}
          <select name="hebdo" value={hebdo} onChange={(e) => setHebdo(e.target.value)}>
            <option value="0">{t("uneFois")}</option>
            <option value="1">{t("chaqueSemaine")}</option>
          </select>
        </label>
        <label>
          {t("pour")}
          <select name="childId" defaultValue="">
            <option value="">{t("tous")}</option>
            {enfants.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nom}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("quoi")}
        <input name="titre" maxLength={40} autoComplete="off" required />
      </label>
      <label>
        {hebdo === "1" ? t("aPartirDu") : t("date")}
        <input name="date" type="date" min={aujourdhui} defaultValue={aujourdhui} required />
      </label>
      <div className="two">
        <label>
          {t("heure")}
          <input name="heure" type="time" />
        </label>
        <label>
          {t("lieu")}
          <input name="lieu" maxLength={40} autoComplete="off" />
        </label>
      </div>
      <label>
        {t("affaires")}
        <input name="affaires" maxLength={50} autoComplete="off" />
      </label>
    </EditSheet>
  );
}

export function FormDevoir({ groupId, enfants, autreNom, aujourdhui }: { groupId: string; enfants: Enfant[]; autreNom: string; aujourdhui: string }) {
  const t = useTranslations("enfants");
  return (
    <EditSheet summary={t("ajouterDevoir")} action={ajouterDevoirAction} submit={t("noterDevoir", { nom: autreNom })} variant="alt">
      <input type="hidden" name="groupId" value={groupId} />
      <label>
        {t("enfant")}
        <select name="childId">
          {enfants.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nom}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("quoi")}
        <input name="texte" maxLength={80} autoComplete="off" required />
      </label>
      <label>
        {t("pourQuand")}
        <input name="pourLe" type="date" min={aujourdhui} defaultValue={aujourdhui} required />
      </label>
    </EditSheet>
  );
}

export function FormInfos({ childId, nom, cles, valeurs }: { childId: string; nom: string; cles: readonly string[]; valeurs: Record<string, string> }) {
  const t = useTranslations("enfants");
  const tr = useTranslations("reglages");
  return (
    <ActionForm action={infosEnfantAction} successKey="reglages.enregistre">
      <h4>{t("infosDe", { nom })}</h4>
      <input type="hidden" name="childId" value={childId} />
      {cles.map((c) => (
        <label key={c}>
          {t(`cles.${c}` as never)}
          <input name={c} defaultValue={valeurs[c] ?? ""} maxLength={120} autoComplete="off" />
        </label>
      ))}
      <Submit variant="alt">{tr("enregistrer")}</Submit>
    </ActionForm>
  );
}

export function FormCarnet({ groupId, autreNom, sac, devoirs }: { groupId: string; autreNom: string; sac: string[]; devoirs: string[] }) {
  const t = useTranslations("enfants");
  return (
    <ActionForm action={envoyerCarnetAction} successKey="enfants.envoye" resetOnSuccess>
      <input type="hidden" name="groupId" value={groupId} />
      <p className="soft">{t("carnetAide")}</p>
      {devoirs.length ? (
        <ul className="liste">
          {devoirs.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      ) : null}
      <label>
        {t("sacPreparer")}
        <textarea name="sac" rows={3} defaultValue={sac.join("\n")} maxLength={1200} />
      </label>
      <label>
        {t("nouvelles")}
        <textarea name="nouvelles" rows={2} maxLength={500} />
      </label>
      <Submit wide>{t("envoyerCarnet", { nom: autreNom })}</Submit>
    </ActionForm>
  );
}
