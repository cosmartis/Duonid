"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import type { ActionState } from "@/server/actions/result";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

/** Bouton d'envoi : désactivé seulement pendant sa propre requête. */
export function Submit({ children, variant = "go", wide = false }: { children: ReactNode; variant?: "go" | "alt" | "lk"; wide?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={`${variant}${wide ? " wide" : ""}`} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

/** Formulaire relié à une action serveur (requête POST), avec l'erreur traduite sous le formulaire. */
export function ActionForm({
  action,
  children,
  className = "form",
  successKey,
  resetOnSuccess = false,
  onState,
}: {
  action: Action;
  children: ReactNode | ((state: ActionState) => ReactNode);
  className?: string;
  successKey?: string;
  resetOnSuccess?: boolean;
  onState?: (s: ActionState) => void;
}) {
  const t = useTranslations();
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
    onState?.(state);
  }, [state, resetOnSuccess, onState]);
  const error = state?.error && state.error.startsWith("erreurs.") ? state.error : null;
  return (
    <form ref={ref} action={formAction} className={className} noValidate>
      {typeof children === "function" ? children(state) : children}
      {error ? (
        <p className="err" role="alert">
          {t(error as never)}
        </p>
      ) : null}
      {state?.ok && successKey ? (
        <p className="ok" role="status">
          {t(successKey as never)}
        </p>
      ) : null}
    </form>
  );
}
