"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as planning from "../planning";
import { runAction, str, type ActionState } from "./result";

function done(): ActionState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function proposerRythmeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const type = str(form, "type");
    // Rythme personnalisé : les nuits cochées sont chez moi (côté A), les autres chez l'autre parent.
    const perso = type === "personnalise";
    const parentAId = perso ? str(form, "monId") : str(form, "parentAId");
    const coches = new Set(form.getAll("perso").map(String));
    const jours = Array.from({ length: 14 }, (_, i) => (coches.has(String(i)) ? "A" : "B")) as ("A" | "B")[];
    await planning.proposerRythme(await getCurrentUser(), str(form, "groupId"), {
      type: type as never,
      debut: str(form, "debut"),
      parentAId,
      impairesPourA: str(form, "impairesPourA") !== "non",
      jours: perso ? jours : undefined,
      relaisHeure: str(form, "relaisHeure") || null,
      relaisLieu: str(form, "relaisLieu") || null,
    });
    return done();
  });
}

export async function proposerEchangeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.proposerEchange(await getCurrentUser(), str(form, "groupId"), str(form, "nuit"));
    return done();
  });
}

export async function proposerPeriodeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const mode = str(form, "mode") === "moitie" ? "moitie" : "entiere";
    await planning.proposerPeriode(await getCurrentUser(), str(form, "groupId"), {
      premiereNuit: str(form, "premiereNuit"),
      derniereNuit: str(form, "derniereNuit"),
      mode,
      parentId: str(form, "parentId"),
      relais: mode === "moitie" ? str(form, "relais") || null : null,
      libelle: str(form, "libelle") || null,
    });
    return done();
  });
}

export async function repondreAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.repondreDemande(await getCurrentUser(), str(form, "demandeId"), str(form, "reponse") === "oui");
    return done();
  });
}

export async function annulerAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.annulerDemande(await getCurrentUser(), str(form, "demandeId"));
    return done();
  });
}

export async function relancerAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.relancerDemande(await getCurrentUser(), str(form, "demandeId"));
    return done();
  });
}

export async function setCouleursAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.setMesCouleurs(await getCurrentUser(), Number(str(form, "moi")), Number(str(form, "autre")));
    return done();
  });
}

export async function setRegionAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.setRegionScolaire(await getCurrentUser(), str(form, "groupId"), str(form, "region") || null);
    return done();
  });
}

export async function ajouterVacancesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await planning.ajouterVacances(await getCurrentUser(), str(form, "groupId"), {
      libelle: str(form, "libelle"),
      premiereNuit: str(form, "premiereNuit"),
      derniereNuit: str(form, "derniereNuit"),
    });
    return done();
  });
}

export async function importerIcalAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const f = form.get("fichier");
    const texte = f instanceof File && f.size <= 500_000 ? await f.text() : "";
    await planning.importerVacancesIcal(await getCurrentUser(), str(form, "groupId"), texte);
    return done();
  });
}
