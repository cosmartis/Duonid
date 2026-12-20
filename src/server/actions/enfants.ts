"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as enfants from "../enfants";
import { runAction, str, type ActionState } from "./result";

function done(): ActionState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function ajouterActiviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.ajouterActivite(await getCurrentUser(), str(form, "groupId"), {
      childId: str(form, "childId") || null,
      titre: str(form, "titre"),
      date: str(form, "date"),
      hebdo: str(form, "hebdo") === "1",
      heure: str(form, "heure") || null,
      lieu: str(form, "lieu"),
      affaires: str(form, "affaires"),
    });
    return done();
  });
}

export async function retirerActiviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.retirerActivite(await getCurrentUser(), str(form, "activiteId"));
    return done();
  });
}

export async function ajouterDevoirAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.ajouterDevoir(await getCurrentUser(), str(form, "groupId"), {
      childId: str(form, "childId"),
      texte: str(form, "texte"),
      pourLe: str(form, "pourLe"),
    });
    return done();
  });
}

export async function cocherDevoirAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.cocherDevoir(await getCurrentUser(), str(form, "devoirId"), str(form, "fait") === "1");
    return done();
  });
}

export async function infosEnfantAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    for (const cle of enfants.CLES_INFOS) {
      if (form.has(cle)) await enfants.setInfoEnfant(user, str(form, "childId"), cle, str(form, cle));
    }
    return done();
  });
}

export async function envoyerCarnetAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.envoyerCarnet(await getCurrentUser(), str(form, "groupId"), {
      sac: str(form, "sac").split("\n"),
      nouvelles: str(form, "nouvelles"),
    });
    return done();
  });
}

export async function bienArrivesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.bienArrives(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

export async function demanderNouvellesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await enfants.demanderNouvelles(await getCurrentUser(), str(form, "groupId"));
    return done();
  });
}

/** Appelé par le script de la page quand un message reçu s'affiche. */
export async function marquerLuAction(messageId: string): Promise<void> {
  try {
    await enfants.marquerMessageLu(await getCurrentUser(), messageId);
  } catch {
    /* rien à signaler à l'écran */
  }
}
