"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import { askCodeAction, verifyCodeAction } from "@/server/actions/auth";

export function LoginForm({ aff = null }: { aff?: string | null }) {
  const t = useTranslations("connexion");
  const [email, setEmail] = useState<string | null>(null);

  if (!email) {
    return (
      <>
        <h1>{t("titre")}</h1>
        <p>{t("intro")}</p>
        <ActionForm action={askCodeAction} onState={(s) => s?.ok && s.data?.email && setEmail(s.data.email)}>
          <label>
            {t("email")}
            <input name="email" type="email" autoComplete="email" inputMode="email" required />
          </label>
          <Submit wide>{t("envoyer")}</Submit>
        </ActionForm>
      </>
    );
  }

  return (
    <>
      <h1>{t("titre")}</h1>
      <p role="status">{t("codeEnvoye", { email })}</p>
      <ActionForm action={verifyCodeAction}>
        <input type="hidden" name="email" value={email} />
        {aff ? <input type="hidden" name="aff" value={aff} /> : null}
        <label>
          {t("code")}
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
          />
        </label>
        <Submit wide>{t("valider")}</Submit>
      </ActionForm>
      <button type="button" className="lk" onClick={() => setEmail(null)}>
        {t("autreAdresse")}
      </button>
    </>
  );
}
