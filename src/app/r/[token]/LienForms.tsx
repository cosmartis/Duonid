"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { ActionForm, Submit } from "@/components/ActionForm";
import {
  changerLangueAction,
  demanderCodeLienAction,
  marquerVuAction,
  repondreLienAction,
  verifierCodeLienAction,
} from "@/server/actions/liens";

/** « Vu » : noté seulement quand la page s'affiche vraiment dans un navigateur. */
export function LienVu({ token }: { token: string }) {
  useEffect(() => {
    void marquerVuAction(token);
  }, [token]);
  return null;
}

export function ReponseLien({ token }: { token: string }) {
  const t = useTranslations("lien");
  // Après la réponse, la page se recharge et affiche ce qui a été répondu.
  return (
    <ActionForm action={repondreLienAction} className="form">
      {() => (
        <div className="yn">
          <input type="hidden" name="token" value={token} />
          <BoutonReponse valeur="oui" variant="go">
            {t("oui")}
          </BoutonReponse>
          <BoutonReponse valeur="non" variant="alt">
            {t("non")}
          </BoutonReponse>
        </div>
      )}
    </ActionForm>
  );
}

/** Bouton Oui ou Non : désactivé seulement pendant sa propre requête. */
function BoutonReponse({
  valeur,
  variant,
  children,
}: {
  valeur: string;
  variant: string;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="reponse"
      value={valeur}
      className={variant}
      disabled={pending}
      aria-busy={pending}
    >
      {children}
    </button>
  );
}

/** Première fois : l'autre parent confirme son e-mail par code. */
export function Verification({
  token,
  auteur,
}: {
  token: string;
  auteur: string;
}) {
  const t = useTranslations("lien");
  const [email, setEmail] = useState<string | null>(null);
  return (
    <section className="form">
      <h2>{t("verifierTitre")}</h2>
      <p className="soft">{t("verifierTexte", { auteur })}</p>
      {email === null ? (
        <ActionForm
          action={demanderCodeLienAction}
          onState={(s) => s?.ok && setEmail(s.data?.email ?? "")}
        >
          <input type="hidden" name="token" value={token} />
          <label>
            {t("email")}
            <input
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
            />
          </label>
          <Submit wide>{t("recevoirCode")}</Submit>
        </ActionForm>
      ) : (
        <ActionForm action={verifierCodeLienAction}>
          <p className="ok" role="status">
            {t("codeEnvoye")}
          </p>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="email" value={email} />
          <label>
            {t("code")}
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
            />
          </label>
          <Submit wide>{t("confirmer")}</Submit>
        </ActionForm>
      )}
    </section>
  );
}

export function ChoixLangue({
  locales,
  current,
}: {
  locales: { code: string; name: string }[];
  current: string;
}) {
  const t = useTranslations("lien");
  return (
    <ActionForm action={changerLangueAction} className="form inline">
      <label>
        {t("langue")}
        <select
          name="locale"
          defaultValue={current}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          {locales.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <Submit variant="alt">{t("changerLangue")}</Submit>
    </ActionForm>
  );
}
