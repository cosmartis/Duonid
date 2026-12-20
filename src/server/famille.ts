import "server-only";
import { annulerLiensDuMembre } from "./demandes-interne";
import { z } from "zod";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { db } from "./db";
import { exigerEcriture } from "./ecriture";
import { requireMember } from "./access";
import { appendJournal } from "./journal";
import { normalizeEmail, type SessionUser } from "./auth";
import { NotFoundError, UnauthenticatedError, ValidationError } from "./errors";
import { fuseauxDuPays, getPays, paysAccepteFamilles } from "@/lib/pays";
import { isValidTimeZone } from "@/lib/dates";
import { findLocale } from "@/i18n/locales";

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const NAME_MAX = 20;

function cleanName(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!s) throw new ValidationError("erreurs.prenomRequis");
  if ([...s].length > NAME_MAX) throw new ValidationError("erreurs.prenomTropLong");
  return s;
}

/**
 * Téléphone enregistré au format E.164. Un numéro saisi sans indicatif
 * est lu avec le pays du groupe (06… en France → +336…).
 */
function cleanPhone(raw: string | null | undefined, defaultCountry?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const parsed = parsePhoneNumberFromString(raw, defaultCountry as CountryCode | undefined);
  if (!parsed || !parsed.isValid()) throw new ValidationError("erreurs.telInvalide");
  return parsed.number;
}

function cleanOptionalEmail(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  return normalizeEmail(raw);
}

function requireActor(actor: SessionUser | null): SessionUser {
  if (!actor) throw new UnauthenticatedError();
  return actor;
}

/* ------------------------------------------------------------------ */
/* Création d'une famille                                              */
/* ------------------------------------------------------------------ */

export const createFamilySchema = z.object({
  myName: z.string(),
  countryCode: z.string().length(2),
  timeZone: z.string(),
  children: z.array(z.string()).max(12),
  otherParent: z.object({
    name: z.string(),
    email: z.string().nullish(),
    phone: z.string().nullish(),
    locale: z.string(),
  }),
});

export type CreateFamilyInput = z.infer<typeof createFamilySchema>;

export type CreateFamilyResult = { status: "cree"; groupId: string } | { status: "pays_ferme" };

/**
 * Crée un groupe de coparents. Si le pays n'est pas ouvert, rien n'est créé
 * et rien n'est envoyé à l'autre parent.
 */
export async function createFamily(actorIn: SessionUser | null, raw: CreateFamilyInput): Promise<CreateFamilyResult> {
  const actor = requireActor(actorIn);
  const input = createFamilySchema.parse(raw);
  const country = input.countryCode.toUpperCase();
  if (!getPays(country)) throw new ValidationError("erreurs.paysRequis");
  if (!paysAccepteFamilles(country)) return { status: "pays_ferme" };

  const myName = cleanName(input.myName);
  const children = input.children.map((c) => c.trim()).filter(Boolean).map(cleanName);
  if (children.length === 0) throw new ValidationError("erreurs.enfantRequis");
  const otherName = cleanName(input.otherParent.name);
  const otherEmail = cleanOptionalEmail(input.otherParent.email);
  const otherPhone = cleanPhone(input.otherParent.phone, country);
  if (otherEmail && otherEmail === actor.email) throw new ValidationError("erreurs.contactPropre");
  const otherLocale = findLocale(input.otherParent.locale)?.code ?? actor.locale;

  const zones = fuseauxDuPays(country);
  const timeZone = zones.includes(input.timeZone) && isValidTimeZone(input.timeZone) ? input.timeZone : zones[0];
  const pays = getPays(country)!;
  if (!pays.devise) throw new ValidationError("erreurs.paysRequis");

  const groupId = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: {
        displayName: myName,
        countryCode: actor.countryCode ?? country,
        timeZone: actor.timeZone ?? timeZone,
      },
    });
    const group = await tx.coparentGroup.create({
      data: {
        countryCode: country,
        timeZone,
        currency: pays.devise!,
        storageRegion: "eu",
        essaiFin: new Date(Date.now() + (pays.prix?.essaiJours ?? 0) * 86_400_000),
      },
    });
    const me = await tx.groupMember.create({
      data: { groupId: group.id, role: "PARENT", userId: actor.id, joinedAt: new Date() },
    });
    await tx.groupMember.create({
      data: {
        groupId: group.id,
        role: "PARENT",
        invitedById: actor.id,
        invitedName: otherName,
        contactEmail: otherEmail,
        contactPhone: otherPhone,
        inviteLocale: otherLocale,
      },
    });
    await appendJournal(tx, group.id, me.id, "groupe.cree", { pays: country, fuseau: timeZone, devise: pays.devise });
    await appendJournal(tx, group.id, me.id, "parent.invite", { prenom: otherName });
    for (const name of children) {
      const child = await tx.child.create({ data: { groupId: group.id, displayName: name } });
      await appendJournal(tx, group.id, me.id, "enfant.ajoute", { enfant: child.id, prenom: name });
    }
    return group.id;
  });
  return { status: "cree", groupId };
}

export async function joinWaitlist(input: { email: string; countryCode: string; locale: string }): Promise<void> {
  const email = normalizeEmail(input.email);
  const country = input.countryCode.toUpperCase();
  if (!getPays(country)) throw new ValidationError("erreurs.paysRequis");
  const locale = findLocale(input.locale)?.code ?? "en";
  await db.waitlist.upsert({
    where: { email_countryCode: { email, countryCode: country } },
    update: {},
    create: { email, countryCode: country, locale },
  });
}

/* ------------------------------------------------------------------ */
/* Lecture : « Ma famille »                                            */
/* ------------------------------------------------------------------ */

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}••••${phone.slice(-2)}`;
}

export interface FamilyView {
  me: { displayName: string | null };
  groups: Array<{
    id: string;
    myRole: "PARENT" | "PROCHE";
    countryCode: string;
    timeZone: string;
    currency: string;
    children: Array<{ id: string; displayName: string }>;
    archivedCount: number;
    otherParent: {
      memberId: string;
      displayName: string;
      confirmed: boolean;
      emailMasked: string | null;
      phoneMasked: string | null;
    } | null;
    parents: string[];
    proches: Array<{ memberId: string; displayName: string; relation: string; invitedByMe: boolean; inviterName: string; pending: boolean }>;
  }>;
}

function memberName(m: { invitedName: string | null; user: { displayName: string | null } | null }): string {
  return m.user?.displayName ?? m.invitedName ?? "";
}

/**
 * Vue « Ma famille » : seulement les groupes dont la personne est membre.
 * Chaque groupe est construit séparément : aucune donnée d'un groupe ne fuit vers un autre.
 */
export async function getFamilyView(actorIn: SessionUser | null): Promise<FamilyView> {
  const actor = requireActor(actorIn);
  const mine = await db.groupMember.findMany({
    where: { userId: actor.id, removedAt: null },
    orderBy: { createdAt: "asc" },
  });
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { displayName: true } });
  const groups: FamilyView["groups"] = [];
  for (const m of mine) {
    const g = await db.coparentGroup.findUniqueOrThrow({
      where: { id: m.groupId },
      include: {
        children: { orderBy: { createdAt: "asc" } },
        members: { where: { removedAt: null }, include: { user: { select: { displayName: true } } } },
      },
    });
    const isParent = m.role === "PARENT";
    const parents = g.members.filter((x) => x.role === "PARENT");
    const other = parents.find((x) => x.id !== m.id) ?? null;
    groups.push({
      id: g.id,
      myRole: m.role,
      countryCode: g.countryCode,
      timeZone: g.timeZone,
      currency: g.currency,
      children: g.children.filter((c) => !c.archivedAt).map((c) => ({ id: c.id, displayName: c.displayName })),
      archivedCount: isParent ? g.children.filter((c) => c.archivedAt).length : 0,
      parents: parents.map(memberName),
      otherParent:
        isParent && other
          ? {
              memberId: other.id,
              displayName: memberName(other),
              confirmed: Boolean(other.userId),
              // Un parent avec compte gère seul ses coordonnées : elles ne sont pas montrées à l'autre.
              emailMasked: !other.userId && other.contactEmail ? maskEmail(other.contactEmail) : null,
              phoneMasked: !other.userId && other.contactPhone ? maskPhone(other.contactPhone) : null,
            }
          : null,
      proches: isParent
        ? g.members
            .filter((x) => x.role === "PROCHE")
            .map((x) => ({
              memberId: x.id,
              displayName: memberName(x),
              relation: x.relation ?? "",
              invitedByMe: x.invitedById === actor.id,
              inviterName: memberName(parents.find((p) => p.userId === x.invitedById) ?? { invitedName: null, user: null }),
              pending: !x.userId,
            }))
        : [],
    });
  }
  return { me: { displayName: user.displayName }, groups };
}

/* ------------------------------------------------------------------ */
/* Modifications                                                       */
/* ------------------------------------------------------------------ */

/** Mon prénom : il change partout, pour tous les groupes. */
export async function setMyName(actorIn: SessionUser | null, name: string): Promise<void> {
  const actor = requireActor(actorIn);
  await db.user.update({ where: { id: actor.id }, data: { displayName: cleanName(name) } });
}

export async function addChild(actor: SessionUser | null, groupId: string, name: string): Promise<string> {
  const me = await requireMember(actor, groupId, "famille.gerer");
  await exigerEcriture(groupId);
  const displayName = cleanName(name);
  return db.$transaction(async (tx) => {
    const c = await tx.child.create({ data: { groupId, displayName } });
    await appendJournal(tx, groupId, me.id, "enfant.ajoute", { enfant: c.id, prenom: displayName });
    return c.id;
  });
}

async function childForActor(actor: SessionUser | null, childId: string) {
  if (!actor) throw new UnauthenticatedError();
  const child = await db.child.findUnique({ where: { id: childId } });
  if (!child) throw new NotFoundError();
  const me = await requireMember(actor, child.groupId, "famille.gerer");
  return { child, me };
}

export async function renameChild(actor: SessionUser | null, childId: string, name: string): Promise<void> {
  const { child, me } = await childForActor(actor, childId);
  const displayName = cleanName(name);
  await db.$transaction(async (tx) => {
    await tx.child.update({ where: { id: child.id }, data: { displayName } });
    await appendJournal(tx, child.groupId, me.id, "enfant.renomme", {
      enfant: child.id,
      avant: child.displayName,
      apres: displayName,
    });
  });
}

/** Archive un enfant : il quitte les écrans courants, l'historique reste. */
export async function archiveChild(actor: SessionUser | null, childId: string): Promise<void> {
  const { child, me } = await childForActor(actor, childId);
  if (child.archivedAt) return;
  const active = await db.child.count({ where: { groupId: child.groupId, archivedAt: null } });
  if (active <= 1) throw new ValidationError("erreurs.dernierEnfant");
  await db.$transaction(async (tx) => {
    await tx.child.update({ where: { id: child.id }, data: { archivedAt: new Date() } });
    await appendJournal(tx, child.groupId, me.id, "enfant.archive", { enfant: child.id });
  });
}

async function otherParentForActor(actor: SessionUser | null, memberId: string) {
  if (!actor) throw new UnauthenticatedError();
  const target = await db.groupMember.findUnique({ where: { id: memberId } });
  if (!target || target.removedAt) throw new NotFoundError();
  const me = await requireMember(actor, target.groupId, "famille.gerer");
  if (target.role !== "PARENT" || target.id === me.id) throw new NotFoundError();
  return { target, me };
}

/** Prénom de l'autre parent : modifiable par celui qui invite tant que l'autre n'a pas confirmé son e-mail. */
export async function renameOtherParent(actor: SessionUser | null, memberId: string, name: string): Promise<void> {
  const { target, me } = await otherParentForActor(actor, memberId);
  if (target.userId) throw new ValidationError("erreurs.prenomVerrouille");
  const invitedName = cleanName(name);
  await db.$transaction(async (tx) => {
    await tx.groupMember.update({ where: { id: target.id }, data: { invitedName } });
    await appendJournal(tx, target.groupId, me.id, "parent.prenom_saisi", { avant: target.invitedName, apres: invitedName });
  });
}

/**
 * Coordonnées de l'autre parent, tant qu'il n'a pas de compte.
 * Une adresse confirmée par l'autre parent ne peut plus être changée par le demandeur.
 * Tout changement d'adresse annule les anciens liens et les envois prévus.
 */
export async function updateOtherParentContact(
  actor: SessionUser | null,
  memberId: string,
  input: { email?: string | null; phone?: string | null },
): Promise<void> {
  const { target, me } = await otherParentForActor(actor, memberId);
  if (target.userId) throw new ValidationError("erreurs.prenomVerrouille");
  const email = cleanOptionalEmail(input.email);
  const group = await db.coparentGroup.findUniqueOrThrow({ where: { id: target.groupId } });
  const phone = cleanPhone(input.phone, group.countryCode);
  if (email && email === actor!.email) throw new ValidationError("erreurs.contactPropre");
  if (target.emailVerifie && email !== target.emailVerifie) throw new ValidationError("erreurs.emailVerrouille");
  if (email !== target.contactEmail) await annulerLiensDuMembre(target.id);
  await db.$transaction(async (tx) => {
    await tx.groupMember.update({ where: { id: target.id }, data: { contactEmail: email, contactPhone: phone } });
    await appendJournal(tx, target.groupId, me.id, "parent.contact_modifie", { email: Boolean(email), telephone: Boolean(phone) });
  });
}

/** Crée un nouveau duo de parents pour un enfant avec un autre parent. */
export async function createAnotherGroup(actor: SessionUser | null, raw: CreateFamilyInput): Promise<CreateFamilyResult> {
  const a = requireActor(actor);
  const user = await db.user.findUniqueOrThrow({ where: { id: a.id } });
  return createFamily(a, { ...raw, myName: raw.myName || user.displayName || "" });
}

export async function inviteProche(
  actor: SessionUser | null,
  groupId: string,
  input: { name: string; relation: string; email: string },
): Promise<string> {
  const me = await requireMember(actor, groupId, "proches.gerer");
  await exigerEcriture(groupId);
  const name = cleanName(input.name);
  const relation = input.relation.trim().slice(0, 40);
  const email = normalizeEmail(input.email);
  if (email === actor!.email) throw new ValidationError("erreurs.contactPropre");
  return db.$transaction(async (tx) => {
    const m = await tx.groupMember.create({
      data: { groupId, role: "PROCHE", invitedById: actor!.id, invitedName: name, relation, contactEmail: email },
    });
    await appendJournal(tx, groupId, me.id, "proche.invite", { proche: m.id, prenom: name, lien: relation });
    return m.id;
  });
}

/** Retire un proche. Seul celui qui l'a invité peut le faire. Effet immédiat : chaque requête relit les droits. */
export async function removeProche(actor: SessionUser | null, memberId: string): Promise<void> {
  if (!actor) throw new UnauthenticatedError();
  const target = await db.groupMember.findUnique({ where: { id: memberId } });
  if (!target || target.removedAt || target.role !== "PROCHE") throw new NotFoundError();
  const me = await requireMember(actor, target.groupId, "proches.gerer");
  if (target.invitedById !== actor.id) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    await tx.groupMember.update({ where: { id: target.id }, data: { removedAt: new Date() } });
    await appendJournal(tx, target.groupId, me.id, "proche.retire", { proche: target.id });
  });
}

/** Planning d'un groupe — étape 1 : seulement les enfants et les parents, pour vérifier l'accès des proches. */
export async function getGroupPlanningHeader(actor: SessionUser | null, groupId: string) {
  await requireMember(actor, groupId, "planning.voir");
  const g = await db.coparentGroup.findUniqueOrThrow({
    where: { id: groupId },
    include: { children: { where: { archivedAt: null } } },
  });
  return { timeZone: g.timeZone, children: g.children.map((c) => c.displayName) };
}

/* ------------------------------------------------------------------ */
/* Réglages personnels                                                 */
/* ------------------------------------------------------------------ */

export async function setMyLocale(actorIn: SessionUser | null, locale: string): Promise<void> {
  const actor = requireActor(actorIn);
  const def = findLocale(locale);
  if (!def) throw new ValidationError();
  await db.user.update({ where: { id: actor.id }, data: { locale: def.code } });
}

export async function setMyResidence(actorIn: SessionUser | null, countryCode: string, timeZone: string): Promise<void> {
  const actor = requireActor(actorIn);
  const country = countryCode.toUpperCase();
  if (!getPays(country)) throw new ValidationError("erreurs.paysRequis");
  const zones = fuseauxDuPays(country);
  const tz = zones.includes(timeZone) ? timeZone : zones[0];
  await db.user.update({ where: { id: actor.id }, data: { countryCode: country, timeZone: tz } });
}
