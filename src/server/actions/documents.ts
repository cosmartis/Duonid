"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../session";
import * as documents from "../documents";
import { runAction, str, type ActionState } from "./result";

const PAGE = "/enfants/papiers";
function done(): ActionState {
  revalidatePath(PAGE, "layout");
  return { ok: true };
}

/* eslint-disable @typescript-eslint/no-unused-vars */
export async function demanderCodeDocumentsAction(_: ActionState, __: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.demanderCodeDocuments(await getCurrentUser());
    return { ok: true, data: { envoye: "1" } };
  });
}
/* eslint-enable @typescript-eslint/no-unused-vars */

export async function verifierCodeDocumentsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.verifierCodeDocuments(await getCurrentUser(), str(form, "code"));
    return done();
  });
}

function fiche(form: FormData) {
  return {
    type: str(form, "type"),
    childId: str(form, "childId") || null,
    titre: str(form, "titre"),
    expireLe: str(form, "expireLe") || null,
    visibilite: str(form, "visibilite"),
  };
}

export async function ajouterDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const fichiers = form.getAll("fichiers").filter((f): f is File => f instanceof File && f.size > 0);
    const pages = await Promise.all(fichiers.map(async (f) => Buffer.from(await f.arrayBuffer())));
    const rot = Number(str(form, "rotation")) || 0;
    await documents.ajouterDocument(await getCurrentUser(), str(form, "groupId"), fiche(form), pages, pages.map(() => rot));
    return done();
  });
}

export async function modifierDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.modifierDocument(await getCurrentUser(), str(form, "documentId"), fiche(form));
    return done();
  });
}

export async function changerVisibiliteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.changerVisibilite(await getCurrentUser(), str(form, "documentId"), str(form, "visibilite") as "PRIVE" | "PARTAGE");
    return done();
  });
}

export async function supprimerDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await runAction(async () => {
    await documents.supprimerDocument(await getCurrentUser(), str(form, "documentId"));
    return done();
  });
  if (r?.ok) redirect(`${PAGE}?${new URLSearchParams({ g: str(form, "groupId") }).toString()}`);
  return r;
}

export async function restaurerDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.restaurerDocument(await getCurrentUser(), str(form, "documentId"));
    return done();
  });
}

export async function demanderDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.demanderDocument(await getCurrentUser(), str(form, "groupId"), { type: str(form, "type"), childId: str(form, "childId") || null });
    return done();
  });
}

export async function partagerHorsFamilleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const r = await documents.partagerHorsFamille(await getCurrentUser(), str(form, "documentId"), {
      destinataire: str(form, "destinataire"),
      but: str(form, "but"),
      jours: str(form, "jours"),
      ouvertures: str(form, "ouvertures"),
    });
    revalidatePath(PAGE, "layout");
    return { ok: true, data: { url: r.url, code: r.code } };
  });
}

export async function annulerLienDocumentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await documents.annulerLienDocument(await getCurrentUser(), str(form, "lienId"));
    return done();
  });
}
