"use client";

import { useRef, type ReactNode } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import type { ActionState } from "@/server/actions/result";

/** Petit panneau dépliable avec un formulaire ; se replie après un envoi réussi. */
export function EditSheet({
  summary,
  action,
  submit,
  children,
  variant = "lk",
  open = false,
}: {
  open?: boolean;
  summary: ReactNode;
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  submit: ReactNode;
  children: ReactNode;
  variant?: "lk" | "go" | "alt";
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={ref} open={open || undefined}>
      <summary className={variant === "lk" ? "lk" : `${variant} wide`}>{summary}</summary>
      <ActionForm
        action={action}
        className="form sheet"
        resetOnSuccess
        onState={(s) => {
          if (s?.ok && ref.current) ref.current.open = false;
        }}
      >
        {children}
        <Submit wide>{submit}</Submit>
      </ActionForm>
    </details>
  );
}

/** Bouton d'action unique (archiver, retirer) envoyé en POST. */
export function OneClick({
  action,
  fields,
  label,
  ariaLabel,
  variant = "lk",
  role,
  checked,
}: {
  role?: "checkbox";
  checked?: boolean;
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  label: ReactNode;
  ariaLabel?: string;
  variant?: "lk" | "go" | "alt";
}) {
  return (
    <ActionForm action={action} className="">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" className={variant} aria-label={ariaLabel} role={role} aria-checked={role ? Boolean(checked) : undefined}>
        {label}
      </button>
    </ActionForm>
  );
}
