"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { createFamilyAction, waitlistAction } from "@/server/actions/famille";

type Country = { code: string; name: string; zones: string[] };
type Loc = { code: string; name: string; review: boolean };

export function OnboardingForm(props: {
  countries: Country[];
  locales: Loc[];
  defaultCountry: string | null;
  defaultName: string;
  defaultLocale: string;
}) {
  const t = useTranslations("bienvenue");
  const [country, setCountry] = useState(
    props.countries.some((c) => c.code === props.defaultCountry) ? props.defaultCountry! : "",
  );
  const [children, setChildren] = useState([""]);
  const [closed, setClosed] = useState<string | null>(null);
  const zones = props.countries.find((c) => c.code === country)?.zones ?? [];

  // Fuseau proposé d'après le navigateur, s'il appartient au pays choisi.
  const browserZone = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "",
  );
  const zone = zones.includes(browserZone) ? browserZone : (zones[0] ?? "");

  if (closed) {
    return (
      <section className="pad" aria-live="polite">
        <h2>{t("paysFerme")}</h2>
        <p>{t("paysFermeAide")}</p>
        <ActionForm action={waitlistAction}>
          {(s) =>
            s?.data?.waitlist ? (
              <p role="status" className="ok">
                {t("listeAttenteMerci")}
              </p>
            ) : (
              <>
                <input type="hidden" name="country" value={closed} />
                <Submit wide>{t("listeAttente")}</Submit>
              </>
            )
          }
        </ActionForm>
      </section>
    );
  }

  return (
    <ActionForm action={createFamilyAction} onState={(s) => s?.error === "pays_ferme" && setClosed(country)}>
      <fieldset>
        <legend>{t("toi")}</legend>
        <label>
          {t("monPrenom")}
          <input name="myName" maxLength={20} defaultValue={props.defaultName} autoComplete="given-name" required />
          <span className="soft">{t("monPrenomAide")}</span>
        </label>
        <label>
          {t("pays")}
          <select name="country" value={country} onChange={(e) => setCountry(e.target.value)} required>
            <option value="" disabled />
            {props.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {zones.length > 1 ? (
          <label>
            {t("fuseau")}
            <select name="timeZone" defaultValue={zone} key={`${country}-${zone}`}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="timeZone" value={zone} />
        )}
      </fieldset>

      <fieldset>
        <legend>{t("enfants")}</legend>
        <p className="soft">{t("enfantsAide")}</p>
        {children.map((value, i) => (
          <div className="inline" key={i}>
            <label>
              {t("prenomEnfant", { n: i + 1 })}
              <input
                name="child"
                maxLength={20}
                value={value}
                onChange={(e) => setChildren(children.map((c, j) => (j === i ? e.target.value : c)))}
              />
            </label>
            {children.length > 1 ? (
              <button type="button" className="lk" onClick={() => setChildren(children.filter((_, j) => j !== i))}>
                {t("retirerEnfant")}
              </button>
            ) : null}
          </div>
        ))}
        <button type="button" className="alt" onClick={() => setChildren([...children, ""])}>
          {t("ajouterEnfant")}
        </button>
      </fieldset>

      <fieldset>
        <legend>{t("autreParent")}</legend>
        <p className="soft">{t("autreParentAide")}</p>
        <label>
          {t("prenomAutre")}
          <input name="otherName" maxLength={20} required />
        </label>
        <label>
          {t("emailAutre")}
          <input name="otherEmail" type="email" inputMode="email" autoComplete="off" />
        </label>
        <label>
          {t("telAutre")}
          <input name="otherPhone" type="tel" inputMode="tel" autoComplete="off" />
        </label>
        <label>
          {t("langueAutre")}
          <select name="otherLocale" defaultValue={props.defaultLocale}>
            {props.locales.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <Submit wide>{t("creer")}</Submit>
    </ActionForm>
  );
}
