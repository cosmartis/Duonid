"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { EditSheet } from "@/app/(app)/famille/EditSheet";
import {
  ajouterDocumentAction,
  demanderCodeDocumentsAction,
  demanderDocumentAction,
  modifierDocumentAction,
  partagerHorsFamilleAction,
  verifierCodeDocumentsAction,
} from "@/server/actions/documents";

const TYPES = ["livret_famille", "cni", "passeport", "mutuelle", "autre"] as const;
type Enfant = { id: string; nom: string };

function ChampsFiche({ enfants, valeurs }: { enfants: Enfant[]; valeurs?: { type: string; childId: string | null; titre: string; expireLe: string | null } }) {
  const t = useTranslations("documents");
  return (
    <>
      <label>
        {t("quelDocument")}
        <select name="type" defaultValue={valeurs?.type ?? "cni"}>
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`types.${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("pour")}
        <select name="childId" defaultValue={valeurs?.childId ?? ""}>
          {enfants.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
          <option value="">{t("touteLaFamille")}</option>
        </select>
      </label>
      <label>
        {t("titreDoc")}
        <input name="titre" maxLength={60} autoComplete="off" required defaultValue={valeurs?.titre} />
      </label>
      <label>
        {t("expiration")}
        <input name="expireLe" type="date" defaultValue={valeurs?.expireLe ?? ""} />
      </label>
    </>
  );
}

export function Verification() {
  const t = useTranslations("documents");
  return (
    <div className="stack">
      <h3>{t("verifierTitre")}</h3>
      <p>{t("verifierIntro")}</p>
      <ActionForm action={demanderCodeDocumentsAction} successKey="documents.codeEnvoye">
        <Submit variant="alt" wide>
          {t("recevoirCode")}
        </Submit>
      </ActionForm>
      <ActionForm action={verifierCodeDocumentsAction}>
        <label>
          {t("code")}
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
        </label>
        <Submit wide>{t("valider")}</Submit>
      </ActionForm>
    </div>
  );
}

export function FormAjout({ groupId, enfants }: { groupId: string; enfants: Enfant[] }) {
  const t = useTranslations("documents");
  return (
    <EditSheet summary={t("ajouter")} action={ajouterDocumentAction} submit={t("ajouterBouton")} variant="go">
      <input type="hidden" name="groupId" value={groupId} />
      <label>
        {t("fichiers")}
        <input name="fichiers" type="file" multiple required accept="image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf" />
        <span className="soft">{t("fichiersAide")}</span>
      </label>
      <label>
        {t("redresser")}
        <select name="rotation" defaultValue="0">
          {(["0", "90", "180", "270"] as const).map((r) => (
            <option key={r} value={r}>
              {t(`rotation.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <ChampsFiche enfants={enfants} />
      <label>
        {t("quiVoit")}
        <select name="visibilite" defaultValue="PARTAGE">
          <option value="PARTAGE">{t("lesDeux")}</option>
          <option value="PRIVE">{t("moiSeul")}</option>
        </select>
      </label>
    </EditSheet>
  );
}

export function FormModifier({ documentId, enfants, valeurs }: { documentId: string; enfants: Enfant[]; valeurs: { type: string; childId: string | null; titre: string; expireLe: string | null } }) {
  const t = useTranslations("documents");
  return (
    <EditSheet summary={t("modifier")} action={modifierDocumentAction} submit={t("enregistrer")}>
      <input type="hidden" name="documentId" value={documentId} />
      <ChampsFiche enfants={enfants} valeurs={valeurs} />
    </EditSheet>
  );
}

export function FormDemande({ groupId, enfants, autre }: { groupId: string; enfants: Enfant[]; autre: string }) {
  const t = useTranslations("documents");
  return (
    <EditSheet summary={t("demander", { autre })} action={demanderDocumentAction} submit={t("envoyerDemande")} variant="alt">
      <input type="hidden" name="groupId" value={groupId} />
      <label>
        {t("quelDocument")}
        <select name="type" defaultValue="cni">
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`types.${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("pour")}
        <select name="childId">
          {enfants.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
          <option value="">{t("touteLaFamille")}</option>
        </select>
      </label>
      <p className="soft">{t("demanderAide", { autre })}</p>
    </EditSheet>
  );
}

/** Lien hors famille : le lien et le code ne sont montrés qu'une fois, juste après la création. */
export function FormExterieur({ documentId }: { documentId: string }) {
  const t = useTranslations("documents");
  const [copie, setCopie] = useState(false);
  return (
    <details>
      <summary className="alt wide">{t("exterieur")}</summary>
      <ActionForm action={partagerHorsFamilleAction} className="form sheet">
        {(s) =>
          s?.ok && s.data?.url ? (
            <div className="stack" role="status">
              <h3>{t("lienPret")}</h3>
              <p className="lnk">
                <b>{s.data.url}</b>
              </p>
              <p>{t("lienCode", { code: s.data.code })}</p>
              <p className="soft">{t("lienPretAide")}</p>
              <button
                type="button"
                className="go wide"
                onClick={() => {
                  void navigator.clipboard?.writeText(s.data!.url).then(() => setCopie(true));
                }}
              >
                {copie ? t("copie") : t("copier")}
              </button>
            </div>
          ) : (
            <>
              <input type="hidden" name="documentId" value={documentId} />
              <label>
                {t("aQui")}
                <input name="destinataire" maxLength={60} autoComplete="off" placeholder={t("aQuiExemple")} required />
              </label>
              <label>
                {t("pourQuoi")}
                <input name="but" maxLength={80} autoComplete="off" placeholder={t("pourQuoiExemple")} required />
              </label>
              <div className="two">
                <label>
                  {t("valable")}
                  <select name="jours" defaultValue="7">
                    {[1, 3, 7].map((n) => (
                      <option key={n} value={n}>
                        {t("jours", { n })}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("ouverturesMax")}
                  <select name="ouvertures" defaultValue="3">
                    {[1, 3, 5, 10].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Submit wide>{t("creerLien")}</Submit>
            </>
          )
        }
      </ActionForm>
    </details>
  );
}
