"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { marquerPartageAction } from "@/server/actions/liens";

/**
 * Partage du lien depuis le téléphone du parent (SMS, WhatsApp…), avec un message déjà écrit
 * dans la langue de l'autre parent. Sans partage natif, le message est copié.
 */
export function PartageLien({ demandeId, message }: { demandeId: string; message: string }) {
  const t = useTranslations("planning.demandes");
  const [copie, setCopie] = useState(false);
  async function partager() {
    try {
      if (navigator.share) {
        await navigator.share({ text: message });
      } else {
        await navigator.clipboard.writeText(message);
        setCopie(true);
      }
      void marquerPartageAction(demandeId);
    } catch {
      /* partage fermé sans envoi : rien n'est noté */
    }
  }
  return (
    <>
      <button type="button" className="alt" onClick={partager}>
        {t("partagerLien")}
      </button>
      {copie ? (
        <span className="ok" role="status">
          {t("lienCopie")}
        </span>
      ) : null}
    </>
  );
}
