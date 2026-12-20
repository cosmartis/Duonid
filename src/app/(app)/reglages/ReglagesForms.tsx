"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { setLocaleAction, setResidenceAction } from "@/server/actions/famille";
import { setCouleursAction } from "@/server/actions/planning";
import { PALETTE } from "@/lib/planning/couleurs";

type Country = { code: string; name: string; zones: string[] };
type Loc = { code: string; name: string; review: boolean };

export function LocaleForm({ locales, current }: { locales: Loc[]; current: string }) {
  const t = useTranslations("reglages");
  return (
    <ActionForm action={setLocaleAction} successKey="reglages.enregistre">
      <label>
        {t("langue")}
        <select name="locale" defaultValue={current}>
          {locales.map((l) => (
            <option key={l.code} value={l.code}>
              {l.review ? t("langueARelire", { langue: l.name }) : l.name}
            </option>
          ))}
        </select>
      </label>
      <Submit variant="alt">{t("enregistrer")}</Submit>
    </ActionForm>
  );
}

export function ResidenceForm({ countries, country, zone }: { countries: Country[]; country: string | null; zone: string | null }) {
  const t = useTranslations("reglages");
  const [c, setC] = useState(country ?? "");
  const zones = countries.find((x) => x.code === c)?.zones ?? [];
  return (
    <ActionForm action={setResidenceAction} successKey="reglages.enregistre">
      <label>
        {t("residence")}
        <select name="country" value={c} onChange={(e) => setC(e.target.value)}>
          <option value="" disabled>
            {t("aucun")}
          </option>
          {countries.map((x) => (
            <option key={x.code} value={x.code}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      {zones.length > 1 ? (
        <label>
          {t("fuseau")}
          <select name="timeZone" defaultValue={zone ?? zones[0]} key={c}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="timeZone" value={zones[0] ?? ""} />
      )}
      <Submit variant="alt">{t("enregistrer")}</Submit>
    </ActionForm>
  );
}

/** Couleurs du planning : deux couleurs différentes, pour mon affichage seulement. */
export function CouleursForm({ moi, autre }: { moi: number; autre: number }) {
  const t = useTranslations("couleurs");
  const tr = useTranslations("reglages");
  const te = useTranslations("erreurs");
  const [m, setM] = useState(moi);
  const [a, setA] = useState(autre);
  const choix = (name: string, value: number, set: (n: number) => void, label: string) => (
    <fieldset className="palette">
      <legend>{label}</legend>
      {PALETTE.map((c, i) => (
        <label key={c.cle} className="pastille" style={{ ["--c" as string]: `light-dark(${c.clair}, ${c.sombre})` }}>
          <input type="radio" name={name} value={i} checked={value === i} onChange={() => set(i)} />
          <span>{t(`noms.${c.cle}`)}</span>
        </label>
      ))}
    </fieldset>
  );
  return (
    <ActionForm action={setCouleursAction} successKey="reglages.enregistre">
      <h3>{t("titre")}</h3>
      <p className="soft">{t("info")}</p>
      {choix("moi", m, setM, t("moi"))}
      {choix("autre", a, setA, t("autre"))}
      {m === a ? (
        <p className="err" role="alert">
          {te("couleursIdentiques")}
        </p>
      ) : null}
      <Submit variant="alt">{tr("enregistrer")}</Submit>
    </ActionForm>
  );
}
