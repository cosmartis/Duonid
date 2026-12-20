"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as argent from "../argent";
import { runAction, str, type ActionState } from "./result";

function done(): ActionState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function ajouterDepenseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const f = form.get("ticket");
    const ticket = f instanceof File && f.size > 0 ? { data: Buffer.from(await f.arrayBuffer()) } : null;
    await argent.ajouterDepense(await getCurrentUser(), str(form, "groupId"), {
      libelle: str(form, "libelle"),
      montant: str(form, "montant"),
      devise: str(form, "devise"),
      taux: str(form, "taux") || null,
      partAutreBp: Number(str(form, "part")),
      date: str(form, "date"),
      mensuelle: str(form, "mensuelle") === "1",
      ticket,
    });
    return done();
  });
}

export async function repondreDepenseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await argent.repondreDepense(await getCurrentUser(), str(form, "depenseId"), str(form, "accepte") === "1");
    return done();
  });
}

export async function annulerDepenseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await argent.annulerDepense(await getCurrentUser(), str(form, "depenseId"));
    return done();
  });
}

export async function arreterMensuelleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await argent.arreterMensuelle(await getCurrentUser(), str(form, "depenseId"));
    return done();
  });
}

export async function noterRemboursementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await argent.noterRemboursement(await getCurrentUser(), str(form, "groupId"), { montant: str(form, "montant"), date: str(form, "date") });
    return done();
  });
}

export async function confirmerRemboursementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await argent.confirmerRemboursement(await getCurrentUser(), str(form, "remboursementId"), str(form, "recu") === "1");
    return done();
  });
}
