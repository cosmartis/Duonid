"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as push from "../push";
import * as agenda from "../agenda";
import { runAction, str, type ActionState } from "./result";

export async function abonnerPushAction(endpoint: string, p256dh: string, auth: string): Promise<ActionState> {
  return runAction(async () => {
    await push.abonnerPush(await getCurrentUser(), { endpoint, p256dh, auth });
  });
}

export async function desabonnerPushAction(endpoint: string): Promise<ActionState> {
  return runAction(async () => {
    await push.desabonnerPush(await getCurrentUser(), endpoint);
  });
}

export async function creerLienAgendaAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const u = await agenda.creerLienAgenda(await getCurrentUser(), str(form, "groupId"));
    revalidatePath("/planning");
    return { ok: true, data: { https: u.https, webcal: u.webcal, google: u.google } };
  });
}

export async function revoquerLienAgendaAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await agenda.revoquerLienAgenda(await getCurrentUser(), str(form, "groupId"));
    revalidatePath("/planning");
  });
}
