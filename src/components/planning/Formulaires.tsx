"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { addDays, countNights, formatCivil, toEpochDay, type CivilDate } from "@/lib/dates";
import { TYPES_RYTHME } from "@/lib/planning/rythmes";
import { relaisMilieu } from "@/lib/planning/resolution";
import { EditSheet } from "@/app/(app)/famille/EditSheet";
import { proposerEchangeAction, proposerPeriodeAction, proposerRythmeAction } from "@/server/actions/planning";

export interface ContexteFormulaires {
  groupId: string;
  monId: string;
  autreId: string;
  autreNom: string;
  demain: CivilDate;
  /** Nuits à venir : vrai = chez moi, faux = chez l'autre parent, null = pas de rythme. */
  avenir: Record<CivilDate, boolean | null>;
  vacances: Array<{ id: string; libelle: string; premiereNuit: CivilDate; derniereNuit: CivilDate; relaisPropose: CivilDate }>;
}

const longue = { weekday: "long", day: "numeric", month: "long" } as const;

function valide(d: string): d is CivilDate {
  return /^\d{4}-\d{2}-\d{2}$/.test(d);
}

/** Régler les dates de garde : un rythme proposé à l'autre parent. */
export function FormRythme({ c }: { c: ContexteFormulaires }) {
  const t = useTranslations("planning");
  const locale = useLocale();
  const [type, setType] = useState<string>("semaine");
  const [debut, setDebut] = useState<string>(c.demain);
  return (
    <EditSheet summary={t("regler")} action={proposerRythmeAction} submit={t("proposerA", { nom: c.autreNom })} variant="alt">
      <input type="hidden" name="groupId" value={c.groupId} />
      <input type="hidden" name="monId" value={c.monId} />
      <label>
        {t("rythme")}
        <select name="type" value={type} onChange={(e) => setType(e.target.value)}>
          {TYPES_RYTHME.map((r) => (
            <option key={r} value={r}>
              {t(`rythmes.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="two">
        <label>
          {t("aPartirDu")}
          <input name="debut" type="date" min={c.demain} value={debut} onChange={(e) => setDebut(e.target.value)} required />
        </label>
        {type === "personnalise" ? null : (
          <label>
            {type === "semaine_parite" ? t("impaires") : t("commence")}
            <select name="parentAId" defaultValue={c.monId}>
              <option value={c.monId}>{t("chezToi")}</option>
              <option value={c.autreId}>{t("chezNom", { nom: c.autreNom })}</option>
            </select>
          </label>
        )}
      </div>
      {type === "personnalise" ? (
        <fieldset className="perso">
          <legend>{t("perso")}</legend>
          {Array.from({ length: 14 }, (_, i) => {
            const d = valide(debut) ? addDays(debut, i) : null;
            return (
              <label key={i} className="chip">
                <input type="checkbox" name="perso" value={i} defaultChecked={i < 7} />
                {d ? formatCivil(d, locale, { weekday: "short", day: "numeric" }) : t("persoJour", { n: i + 1 })}
              </label>
            );
          })}
        </fieldset>
      ) : null}
      <div className="two">
        <label>
          {t("heure")}
          <input name="relaisHeure" type="time" />
        </label>
        <label>
          {t("lieu")}
          <input name="relaisLieu" maxLength={80} autoComplete="off" />
        </label>
      </div>
      <p className="soft">{t("intact")}</p>
    </EditSheet>
  );
}

/** Échanger un jour : la date exacte et le nouveau parent sont affichés avant l'envoi. */
export function FormEchange({ c, open = false }: { c: ContexteFormulaires; open?: boolean }) {
  const t = useTranslations("planning");
  const locale = useLocale();
  const [nuit, setNuit] = useState<string>("");
  const actuel = valide(nuit) ? c.avenir[nuit] : undefined;
  const moi = actuel === false ? "oui" : actuel === true ? "non" : "aucun";
  return (
    <EditSheet summary={t("echanger")} action={proposerEchangeAction} submit={t("envoyerA", { nom: c.autreNom })} variant="go" open={open}>
      <input type="hidden" name="groupId" value={c.groupId} />
      <label>
        {t("quelJour")}
        <input name="nuit" type="date" min={c.demain} value={nuit} onChange={(e) => setNuit(e.target.value)} required />
      </label>
      {valide(nuit) ? (
        <p className="sms" aria-live="polite">
          {t("apercuEchange", { date: formatCivil(nuit, locale, longue), moi, nom: c.autreNom })}
        </p>
      ) : null}
    </EditSheet>
  );
}

/** Partager des vacances ou une période : moitié-moitié ou entière, relais modifiable, dates exactes avant l'envoi. */
export function FormPeriode({ c }: { c: ContexteFormulaires }) {
  const t = useTranslations("planning");
  const locale = useLocale();
  const premiere = c.vacances[0];
  const [choix, setChoix] = useState<string>(premiere?.id ?? "autre");
  const [de, setDe] = useState<string>(premiere?.premiereNuit ?? "");
  const [a, setA] = useState<string>(premiere?.derniereNuit ?? "");
  const [mode, setMode] = useState<string>("moitie");
  const [relais, setRelais] = useState<string>(premiere?.relaisPropose ?? "");
  const [parent, setParent] = useState<string>(c.monId);
  const libelle = c.vacances.find((v) => v.id === choix)?.libelle ?? "";

  function choisir(id: string) {
    setChoix(id);
    const v = c.vacances.find((x) => x.id === id);
    if (v) {
      setDe(v.premiereNuit);
      setA(v.derniereNuit);
      setRelais(v.relaisPropose);
    }
  }
  const ok = valide(de) && valide(a) && toEpochDay(a) >= toEpochDay(de);
  const r = ok && valide(relais) ? relais : ok ? relaisMilieu(de, a) : "";
  const f = (d: string) => (valide(d) ? formatCivil(d, locale, longue) : "");
  const moi = parent === c.monId ? "oui" : "non";
  const apercu = !ok
    ? t("apercuInvalide")
    : mode === "entiere"
      ? t("apercuEntiere", { moi, nom: c.autreNom, de: f(de), a: f(a), nuits: countNights(de, a) })
      : t("apercuMoitie", { moi, nom: c.autreNom, autre: c.autreNom, de: f(de), m: f(addDays(r, -1)), r: f(r), a: f(a) });

  return (
    <EditSheet summary={t("partager")} action={proposerPeriodeAction} submit={t("proposerA", { nom: c.autreNom })} variant="alt">
      <input type="hidden" name="groupId" value={c.groupId} />
      <input type="hidden" name="libelle" value={libelle} />
      <label>
        {t("quellePeriode")}
        <select value={choix} onChange={(e) => choisir(e.target.value)}>
          {c.vacances.map((v) => (
            <option key={v.id} value={v.id}>
              {t("vacances.option", { libelle: v.libelle })}
            </option>
          ))}
          <option value="autre">{t("autresDates")}</option>
        </select>
      </label>
      <div className="two">
        <label>
          {t("premierSoir")}
          <input name="premiereNuit" type="date" min={c.demain} value={de} onChange={(e) => setDe(e.target.value)} required />
        </label>
        <label>
          {t("dernierSoir")}
          <input name="derniereNuit" type="date" min={de || c.demain} value={a} onChange={(e) => setA(e.target.value)} required />
        </label>
      </div>
      <label>
        {t("comment")}
        <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="moitie">{t("enDeux")}</option>
          <option value="entiere">{t("entiere")}</option>
        </select>
      </label>
      {mode === "moitie" ? (
        <label>
          {t("jourRelais")}
          <input
            name="relais"
            type="date"
            min={valide(de) ? addDays(de, 1) : c.demain}
            max={a || undefined}
            value={r}
            onChange={(e) => setRelais(e.target.value)}
          />
        </label>
      ) : null}
      <label>
        {t("commenceChez")}
        <select name="parentId" value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value={c.monId}>{t("chezToi")}</option>
          <option value={c.autreId}>{t("chezNom", { nom: c.autreNom })}</option>
        </select>
      </label>
      <div className="sms" aria-live="polite">
        <p>
          <b>{t("datesExactes")}</b>
        </p>
        <p>{apercu}</p>
      </div>
      <p className="soft">{t("jugement")}</p>
    </EditSheet>
  );
}
