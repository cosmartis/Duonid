"use client";

import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { arretAction } from "@/server/actions/liens";

export function ArretForm({ jeton }: { jeton: string }) {
  const t = useTranslations("arret");
  return (
    <ActionForm action={arretAction} successKey="arret.fait">
      {(state) =>
        state?.ok ? null : (
          <>
            <input type="hidden" name="jeton" value={jeton} />
            <Submit wide>{t("bouton")}</Submit>
          </>
        )
      }
    </ActionForm>
  );
}
