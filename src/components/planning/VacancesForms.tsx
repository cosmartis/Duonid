"use client";

import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { EditSheet } from "@/app/(app)/famille/EditSheet";
import { ajouterVacancesAction, importerIcalAction, setRegionAction } from "@/server/actions/planning";

/** Zone scolaire du groupe (si le pays en a), saisie à la main et import iCal. */
export function VacancesForms({ groupId, regions, region }: { groupId: string; regions: string[]; region: string | null }) {
  const t = useTranslations("planning.vacances");
  const tr = useTranslations("reglages");
  return (
    <>
      {regions.length ? (
        <ActionForm action={setRegionAction} className="form inline">
          <input type="hidden" name="groupId" value={groupId} />
          <label>
            {t("zone")}
            <select name="region" defaultValue={region ?? ""}>
              <option value="">{t("aucuneZone")}</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <Submit variant="alt">{tr("enregistrer")}</Submit>
        </ActionForm>
      ) : null}
      <EditSheet summary={t("ajouter")} action={ajouterVacancesAction} submit={tr("enregistrer")}>
        <input type="hidden" name="groupId" value={groupId} />
        <label>
          {t("nom")}
          <input name="libelle" maxLength={80} autoComplete="off" required />
        </label>
        <div className="two">
          <label>
            {t("debut")}
            <input name="premiereNuit" type="date" required />
          </label>
          <label>
            {t("fin")}
            <input name="derniereNuit" type="date" required />
          </label>
        </div>
      </EditSheet>
      <EditSheet summary={t("importer")} action={importerIcalAction} submit={tr("enregistrer")}>
        <input type="hidden" name="groupId" value={groupId} />
        <label>
          {t("fichier")}
          <input name="fichier" type="file" accept=".ics,text/calendar" required />
        </label>
      </EditSheet>
    </>
  );
}
