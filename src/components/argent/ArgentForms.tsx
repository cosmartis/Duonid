"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { EditSheet } from "@/app/(app)/famille/EditSheet";
import { ajouterDepenseAction, noterRemboursementAction } from "@/server/actions/argent";

const PARTS = [5000, 4000, 6000, 3000, 7000];

export function FormDepense({ groupId, devise, devises, autreNom, aujourdhui }: { groupId: string; devise: string; devises: string[]; autreNom: string; aujourdhui: string }) {
  const t = useTranslations("argent");
  const [choix, setChoix] = useState(devise);
  return (
    <EditSheet summary={t("ajouter")} action={ajouterDepenseAction} submit={t("envoyerA", { nom: autreNom })} variant="go">
      <input type="hidden" name="groupId" value={groupId} />
      <label>
        {t("quoi")}
        <input name="libelle" maxLength={40} autoComplete="off" placeholder={t("quoiExemple")} required />
      </label>
      <div className="two">
        <label>
          {t("combien")}
          <input name="montant" inputMode="decimal" autoComplete="off" required />
        </label>
        <label>
          {t("devise")}
          <select name="devise" value={choix} onChange={(e) => setChoix(e.target.value)}>
            {devises.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>
      {choix !== devise ? (
        <label>
          {t("taux", { de: choix, vers: devise })}
          <input name="taux" inputMode="decimal" autoComplete="off" required />
          <span className="soft">{t("tauxAide", { nom: autreNom })}</span>
        </label>
      ) : null}
      <label>
        {t("ticket")}
        <input name="ticket" type="file" accept="image/jpeg,image/png,image/heic,image/heif,image/webp" />
        <span className="soft">{t("ticketAide")}</span>
      </label>
      <div className="two">
        <label>
          {t("revient")}
          <select name="mensuelle" defaultValue="0">
            <option value="0">{t("uneFois")}</option>
            <option value="1">{t("chaqueMois")}</option>
          </select>
        </label>
        <label>
          {t("payeLe")}
          <input name="date" type="date" max={aujourdhui} defaultValue={aujourdhui} required />
        </label>
      </div>
      <label>
        {t("partDe", { nom: autreNom })}
        <select name="part" defaultValue="5000">
          {PARTS.map((p) => (
            <option key={p} value={p}>
              {t("pourcent", { p: p / 100 })}
            </option>
          ))}
        </select>
      </label>
    </EditSheet>
  );
}

export function FormRemboursement({ groupId, autreNom, aujourdhui }: { groupId: string; autreNom: string; aujourdhui: string }) {
  const t = useTranslations("argent");
  return (
    <EditSheet summary={t("rembourser")} action={noterRemboursementAction} submit={t("noter", { nom: autreNom })} variant="alt">
      <input type="hidden" name="groupId" value={groupId} />
      <p className="soft">{t("rembourserAide", { nom: autreNom })}</p>
      <div className="two">
        <label>
          {t("montant")}
          <input name="montant" inputMode="decimal" autoComplete="off" required />
        </label>
        <label>
          {t("date")}
          <input name="date" type="date" max={aujourdhui} defaultValue={aujourdhui} required />
        </label>
      </div>
    </EditSheet>
  );
}
