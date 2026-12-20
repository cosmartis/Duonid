"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../session";
import * as abonnement from "../abonnement";
import { runAction, str, type ActionState } from "./result";
import type { FormuleAbonnement } from "@/generated/prisma/client";

function done(): ActionState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function souscrireAction(_: ActionState, form: FormData): Promise<ActionState> {
  let url = "";
  const r = await runAction(async () => {
    url = await abonnement.souscrire(await getCurrentUser(), str(form, "groupId"), str(form, "formule") as FormuleAbonnement);
  });
  if (url) redirect(url);
  return r;
}

export async function payerFacticeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await runAction(async () => {
    await abonnement.payerFactice(await getCurrentUser(), str(form, "abonnementId"));
  });
  if (r?.ok) {
    revalidatePath("/", "layout");
    redirect(`/argent?${new URLSearchParams({ g: str(form, "groupId"), abonnement: "ok" })}`);
  }
  return r;
}

export async function proposerPartageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await abonnement.proposerPartage(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

export async function passerAnnuelAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await abonnement.passerAnnuel(await getCurrentUser(), str(form, "groupId"), Number(str(form, "montant")));
    return done();
  });
}

export async function reprendreFamilleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await abonnement.reprendreFamille(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

export async function arreterAbonnementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await abonnement.arreterAbonnement(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

export async function reprendreAbonnementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await abonnement.reprendreAbonnement(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

export async function portailAction(_: ActionState, form: FormData): Promise<ActionState> {
  let url: string | null = null;
  const r = await runAction(async () => {
    url = await abonnement.portailClient(await getCurrentUser(), str(form, "groupId"));
  });
  if (url) redirect(url);
  return r;
}
