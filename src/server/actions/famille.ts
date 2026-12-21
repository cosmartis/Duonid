"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "../session";
import * as famille from "../famille";
import { setMaNewsletter } from "../newsletter";
import { LOCALE_COOKIE } from "@/i18n/locales";
import { runAction, str, type ActionState } from "./result";

function done(): ActionState {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createFamilyAction(_: ActionState, form: FormData): Promise<ActionState> {
  let created = false;
  const state = await runAction(async () => {
    const r = await famille.createFamily(await getCurrentUser(), {
      myName: str(form, "myName"),
      countryCode: str(form, "country"),
      timeZone: str(form, "timeZone"),
      children: form.getAll("child").map(String),
      otherParent: {
        name: str(form, "otherName"),
        email: str(form, "otherEmail"),
        phone: str(form, "otherPhone"),
        locale: str(form, "otherLocale"),
      },
    });
    if (r.status === "pays_ferme") return { error: "pays_ferme", data: { country: str(form, "country") } };
    created = true;
  });
  if (created) redirect("/");
  return state;
}

export async function waitlistAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getCurrentUser();
    await famille.joinWaitlist({
      email: user?.email ?? str(form, "email"),
      countryCode: str(form, "country"),
      locale: await getLocale(),
    });
    return { ok: true, data: { waitlist: "1" } };
  });
}

export async function setMyNameAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.setMyName(await getCurrentUser(), str(form, "name"));
    return done();
  });
}

export async function addChildAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.addChild(await getCurrentUser(), str(form, "groupId"), str(form, "name"));
    return done();
  });
}

export async function renameChildAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.renameChild(await getCurrentUser(), str(form, "childId"), str(form, "name"));
    return done();
  });
}

export async function archiveChildAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.archiveChild(await getCurrentUser(), str(form, "childId"));
    return done();
  });
}

export async function renameOtherParentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.renameOtherParent(await getCurrentUser(), str(form, "memberId"), str(form, "name"));
    return done();
  });
}

export async function inviteProcheAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.inviteProche(await getCurrentUser(), str(form, "groupId"), {
      name: str(form, "name"),
      relation: str(form, "relation"),
      email: str(form, "email"),
    });
    return done();
  });
}

export async function removeProcheAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.removeProche(await getCurrentUser(), str(form, "memberId"));
    return done();
  });
}

export async function setLocaleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const locale = str(form, "locale");
    const user = await getCurrentUser();
    if (user) await famille.setMyLocale(user, locale);
    (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", sameSite: "lax", maxAge: 365 * 24 * 3600 });
    return done();
  });
}

export async function setResidenceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await famille.setMyResidence(await getCurrentUser(), str(form, "country"), str(form, "timeZone"));
    return done();
  });
}

export async function setNewsletterAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await setMaNewsletter(await getCurrentUser(), str(form, "newsletter") === "oui");
    return done();
  });
}
