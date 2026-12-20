"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { setLocaleAction, setResidenceAction } from "@/server/actions/famille";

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
