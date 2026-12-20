import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import {
  addChild,
  archiveChild,
  createFamily,
  getFamilyView,
  inviteProche,
  joinWaitlist,
  removeProche,
  renameChild,
  renameOtherParent,
  setMyName,
  updateOtherParentContact,
} from "@/server/famille";
import { makeFamily, signIn, uniqueEmail } from "../support/helpers";

describe("création de la famille", () => {
  it("crée le groupe, les enfants, l'invitation et le journal", async () => {
    const { parent, groupId } = await makeFamily();
    const view = await getFamilyView(parent);
    expect(view.me.displayName).toBe("Ingrid");
    expect(view.groups).toHaveLength(1);
    const g = view.groups[0];
    expect(g.id).toBe(groupId);
    expect(g.currency).toBe("EUR");
    expect(g.timeZone).toBe("Europe/Paris");
    expect(g.children.map((c) => c.displayName)).toEqual(["Julian", "Thiago"]);
    expect(g.otherParent?.displayName).toBe("Jordan");
    expect(g.otherParent?.confirmed).toBe(false);
    const journal = await db.journalEntry.findMany({ where: { groupId } });
    expect(journal.map((j) => j.type)).toEqual(
      expect.arrayContaining(["groupe.cree", "parent.invite", "enfant.ajoute"]),
    );
  });

  it("pays non ouvert : rien n'est créé", async () => {
    const parent = await signIn(uniqueEmail("suede"));
    const r = await createFamily(parent, {
      myName: "Alva",
      countryCode: "SE",
      timeZone: "Europe/Stockholm",
      children: ["Elsa"],
      otherParent: { name: "Nils", email: uniqueEmail("nils"), phone: null, locale: "en" },
    });
    expect(r.status).toBe("pays_ferme");
    expect(await db.groupMember.count({ where: { userId: parent.id } })).toBe(0);
    await joinWaitlist({ email: parent.email, countryCode: "SE", locale: "en" });
    await joinWaitlist({ email: parent.email, countryCode: "SE", locale: "en" });
    expect(await db.waitlist.count({ where: { email: parent.email } })).toBe(1);
  });

  it("refuse son propre e-mail comme contact de l'autre parent", async () => {
    const parent = await signIn(uniqueEmail("soi"));
    await expect(
      createFamily(parent, {
        myName: "Sam",
        countryCode: "FR",
        timeZone: "Europe/Paris",
        children: ["Lou"],
        otherParent: { name: "Alex", email: parent.email, phone: null, locale: "fr" },
      }),
    ).rejects.toMatchObject({ key: "erreurs.contactPropre" });
  });

  it("enregistre le téléphone au format E.164, avec le pays du groupe par défaut", async () => {
    const { parent } = await makeFamily();
    const g = (await getFamilyView(parent)).groups[0];
    await expect(updateOtherParentContact(parent, g.otherParent!.memberId, { phone: "06 12" })).rejects.toMatchObject({
      key: "erreurs.telInvalide",
    });
    await updateOtherParentContact(parent, g.otherParent!.memberId, { phone: "06 12 34 56 78" });
    const after = (await getFamilyView(parent)).groups[0];
    expect(after.otherParent?.phoneMasked).toBe("+33••••78");
    const row = await db.groupMember.findUniqueOrThrow({ where: { id: g.otherParent!.memberId } });
    expect(row.contactPhone).toBe("+33612345678");
    await updateOtherParentContact(parent, g.otherParent!.memberId, { phone: "+1 514 555 0199" });
  });
});

describe("prénoms", () => {
  it("mon prénom change partout, chez les deux parents", async () => {
    const other = uniqueEmail("jordan");
    const { parent } = await makeFamily({ otherEmail: other });
    const jordan = await signIn(other);
    await setMyName(parent, "Ingrid B.");
    const seenByJordan = await getFamilyView(jordan);
    expect(seenByJordan.groups[0].otherParent?.displayName).toBe("Ingrid B.");
  });

  it("le prénom de l'autre parent : modifiable avant confirmation, verrouillé ensuite", async () => {
    const other = uniqueEmail("verrou");
    const { parent } = await makeFamily({ otherEmail: other });
    const memberId = (await getFamilyView(parent)).groups[0].otherParent!.memberId;
    await renameOtherParent(parent, memberId, "Jo");
    expect((await getFamilyView(parent)).groups[0].otherParent?.displayName).toBe("Jo");
    const jordan = await signIn(other);
    expect(jordan.displayName).toBe("Jo"); // il voit le prénom saisi et pourra le corriger
    await expect(renameOtherParent(parent, memberId, "Jordan")).rejects.toMatchObject({
      key: "erreurs.prenomVerrouille",
    });
    await setMyName(jordan, "Jordan");
    expect((await getFamilyView(parent)).groups[0].otherParent?.displayName).toBe("Jordan");
  });

  it("refuse un prénom vide ou trop long", async () => {
    const { parent } = await makeFamily();
    await expect(setMyName(parent, "   ")).rejects.toMatchObject({ key: "erreurs.prenomRequis" });
    await expect(setMyName(parent, "x".repeat(21))).rejects.toMatchObject({ key: "erreurs.prenomTropLong" });
  });
});

describe("enfants", () => {
  it("ajouter, renommer, archiver sans perdre l'historique", async () => {
    const { parent, groupId } = await makeFamily({ children: ["Julian"] });
    const id = await addChild(parent, groupId, "Thiago");
    await renameChild(parent, id, "Thiago R.");
    await archiveChild(parent, id);
    const g = (await getFamilyView(parent)).groups[0];
    expect(g.children.map((c) => c.displayName)).toEqual(["Julian"]);
    expect(g.archivedCount).toBe(1);
    expect(await db.child.findUnique({ where: { id } })).not.toBeNull();
    const types = (await db.journalEntry.findMany({ where: { groupId } })).map((j) => j.type);
    expect(types).toEqual(expect.arrayContaining(["enfant.renomme", "enfant.archive"]));
  });

  it("garde au moins un enfant actif", async () => {
    const { parent } = await makeFamily({ children: ["Seul"] });
    const g = (await getFamilyView(parent)).groups[0];
    await expect(archiveChild(parent, g.children[0].id)).rejects.toMatchObject({ key: "erreurs.dernierEnfant" });
  });
});

describe("journal non modifiable", () => {
  it("la base refuse toute modification ou suppression", async () => {
    const { groupId } = await makeFamily();
    const entry = await db.journalEntry.findFirstOrThrow({ where: { groupId } });
    await expect(db.journalEntry.update({ where: { id: entry.id }, data: { type: "x" } })).rejects.toThrow();
    await expect(db.journalEntry.delete({ where: { id: entry.id } })).rejects.toThrow();
  });
});

describe("plusieurs groupes", () => {
  it("le premier coparent ne trouve aucune trace du second groupe", async () => {
    const jordanEmail = uniqueEmail("jordan");
    const karimEmail = uniqueEmail("karim");
    const { parent: ingrid } = await makeFamily({ otherEmail: jordanEmail, children: ["Julian", "Thiago"] });
    const second = await createFamily(ingrid, {
      myName: "Ingrid",
      countryCode: "FR",
      timeZone: "Europe/Paris",
      children: ["Tom"],
      otherParent: { name: "Karim", email: karimEmail, phone: null, locale: "fr" },
    });
    expect(second.status).toBe("cree");

    const ingridView = await getFamilyView(ingrid);
    expect(ingridView.groups).toHaveLength(2);

    const jordan = await signIn(jordanEmail);
    const jordanView = await getFamilyView(jordan);
    const serialized = JSON.stringify(jordanView);
    expect(jordanView.groups).toHaveLength(1);
    expect(serialized).not.toContain("Tom");
    expect(serialized).not.toContain("Karim");
    expect(serialized).not.toContain(second.status === "cree" ? second.groupId : "");
  });
});

describe("proches", () => {
  it("un proche voit les enfants, pas l'argent ni les autres proches ; son retrait est immédiat", async () => {
    const { parent, groupId } = await makeFamily();
    const procheEmail = uniqueEmail("mamie");
    const memberId = await inviteProche(parent, groupId, { name: "Mamie", relation: "Grand-mère", email: procheEmail });
    const mamie = await signIn(procheEmail);
    const view = await getFamilyView(mamie);
    expect(view.groups[0].myRole).toBe("PROCHE");
    expect(view.groups[0].children.map((c) => c.displayName)).toEqual(["Julian", "Thiago"]);
    expect(view.groups[0].proches).toEqual([]);
    expect(view.groups[0].otherParent).toBeNull();

    await removeProche(parent, memberId);
    expect((await getFamilyView(mamie)).groups).toHaveLength(0);
  });

  it("seul celui qui a invité un proche peut le retirer", async () => {
    const other = uniqueEmail("jordan");
    const { parent, groupId } = await makeFamily({ otherEmail: other });
    const jordan = await signIn(other);
    const memberId = await inviteProche(parent, groupId, { name: "Nounou", relation: "Nounou", email: uniqueEmail("nounou") });
    await expect(removeProche(jordan, memberId)).rejects.toMatchObject({ status: 404 });
    const seen = (await getFamilyView(jordan)).groups[0].proches[0];
    expect(seen.invitedByMe).toBe(false);
    expect(seen.inviterName).toBe("Ingrid");
  });
});
