"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as assistant from "../assistant";
import { runAction, str, type ActionState } from "./result";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function consentirIAAction(_: ActionState, __: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assistant.consentirIA(await getCurrentUser());
    revalidatePath("/aide");
  });
}

export async function poserQuestionAction(groupId: string, question: string): Promise<ActionState> {
  return runAction(async () => {
    const r = await assistant.poserQuestion(await getCurrentUser(), groupId, question);
    const data: Record<string, string> = r.refus ? { refus: "1" } : { texte: r.texte };
    return { ok: true, data };
  });
}

export async function effacerConversationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assistant.effacerConversation(await getCurrentUser(), str(form, "groupId"));
    revalidatePath("/aide");
  });
}

export async function envoyerTicketAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await assistant.envoyerTicket(await getCurrentUser(), str(form, "message"));
    return { ok: true, data: { envoye: "1" } };
  });
}
