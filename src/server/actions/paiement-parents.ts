"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as pp from "../paiement-parents";
import { runAction, str, type ActionState } from "./result";

export async function ouvrirCompteReceptionAction(_: ActionState, form: FormData): Promise<ActionState> {
  let url = "";
  const r = await runAction(async () => {
    url = await pp.ouvrirCompteReception(await getCurrentUser(), str(form, "groupId"));
  });
  if (r?.ok && url) redirect(url);
  return r;
}

export async function payerSoldeAction(_: ActionState, form: FormData): Promise<ActionState> {
  let url = "";
  const r = await runAction(async () => {
    url = await pp.payerSolde(await getCurrentUser(), str(form, "groupId"), Number(str(form, "montant")));
  });
  if (r?.ok && url) redirect(url);
  return r;
}

export async function confirmerPaiementFacticeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await runAction(async () => {
    await pp.confirmerPaiementFactice(await getCurrentUser(), str(form, "id"));
    revalidatePath("/argent");
  });
  if (r?.ok) redirect(`/argent?${new URLSearchParams({ g: str(form, "groupId") }).toString()}`);
  return r;
}
