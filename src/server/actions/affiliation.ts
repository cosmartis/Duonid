"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as affiliation from "../affiliation";
import { runAction, str, type ActionState } from "./result";

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null;
}

export async function candidaterAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await affiliation.candidater(
      await getCurrentUser(),
      {
        nomPublic: str(form, "nomPublic"),
        statutEntreprise: str(form, "statutEntreprise"),
        numeroEntreprise: str(form, "numeroEntreprise") || null,
        site: str(form, "site"),
        titulaire: str(form, "titulaire"),
        iban: str(form, "iban"),
        pasAvocatNiMediateur: str(form, "pasAvocat") === "1",
        conditions: str(form, "conditions") === "1",
      },
      await ip(),
    );
    revalidatePath("/affiliation");
  });
}

export async function deciderAffilieAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await affiliation.deciderAffilie(await getCurrentUser(), str(form, "affilieId"), str(form, "decision") as "VALIDE", str(form, "raison"));
    revalidatePath("/admin/affiliation");
  });
}

export async function deciderRattachementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await affiliation.deciderRattachement(await getCurrentUser(), str(form, "id"), str(form, "garder") === "1");
    revalidatePath("/admin/affiliation");
  });
}

export async function preparerVersementsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await affiliation.preparerVersementsAdmin(await getCurrentUser(), str(form, "mois"));
    revalidatePath("/admin/affiliation");
  });
}

export async function marquerVersementPayeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await affiliation.marquerVersementPayeAdmin(await getCurrentUser(), str(form, "id"), str(form, "reference"));
    revalidatePath("/admin/affiliation");
  });
}
