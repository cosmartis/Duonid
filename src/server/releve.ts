import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { db } from "./db";
import { requireMember } from "./access";
import { ValidationError } from "./errors";
import type { SessionUser } from "./auth";
import { computeBalance, formatMoney, splitShare } from "@/lib/money";
import { formatCivil, parseCivil, toEpochDay } from "@/lib/dates";
import { decrireDemande, texteMessage, traducteur } from "@/lib/email/modeles";

/**
 * Relevés PDF par période (section 6, Argent) : dépenses et paiements, ou tous les échanges
 * avec heures d'envoi, de lecture et de réponse. Dans la langue de celui qui le demande,
 * limités au groupe. Le relevé n'est pas certifié et le dit.
 */

const POLICES = path.join(process.cwd(), "assets", "pdf");
const TEXTE = path.join(POLICES, "instrument-sans-latin-400-normal.woff");
const GRAS = path.join(POLICES, "instrument-sans-latin-600-normal.woff");
const TITRE = path.join(POLICES, "newsreader-latin-500-normal.woff");
const MAX_JOURS = 3 * 366;

export type TypeReleve = "depenses" | "echanges";

export async function creerReleve(actor: SessionUser | null, groupId: string, type: TypeReleve, du: string, au: string): Promise<{ pdf: Buffer; nom: string }> {
  const me = await requireMember(actor, groupId, "famille.gerer");
  try {
    parseCivil(du);
    parseCivil(au);
  } catch {
    throw new ValidationError("erreurs.periodeInvalide");
  }
  if (toEpochDay(du) > toEpochDay(au) || toEpochDay(au) - toEpochDay(du) > MAX_JOURS) throw new ValidationError("erreurs.periodeInvalide");
  if (type !== "depenses" && type !== "echanges") throw new ValidationError();

  const locale = actor!.locale;
  const t = traducteur(locale, "releve");
  const g = await db.coparentGroup.findUniqueOrThrow({ where: { id: groupId } });
  const zone = actor!.timeZone ?? g.timeZone;
  const parents = await db.groupMember.findMany({
    where: { groupId, role: "PARENT" },
    include: { user: { select: { displayName: true } } },
  });
  const nom = (id: string | null) => {
    const p = parents.find((x) => x.id === id);
    return p ? (p.user?.displayName ?? p.invitedName ?? "") : "";
  };
  const autre = parents.find((p) => p.id !== me.id && !p.removedAt);
  const jour = (d: string) => formatCivil(d, locale, { day: "numeric", month: "short", year: "numeric" });
  const instant = (d: Date | null | undefined) =>
    d ? new Intl.DateTimeFormat(locale, { timeZone: zone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d) : "—";
  const argent = (n: number, devise = g.currency) => formatMoney({ amount: n, currency: devise }, locale);

  const doc = new PDFDocument({ size: "A4", margin: 48, font: TEXTE, info: { Title: t(type === "depenses" ? "titreDepenses" : "titreEchanges") } });
  doc.registerFont("texte", TEXTE);
  doc.registerFont("gras", GRAS);
  doc.registerFont("titre", TITRE);
  const morceaux: Buffer[] = [];
  doc.on("data", (c: Buffer) => morceaux.push(c));
  const fini = new Promise<void>((ok) => doc.on("end", () => ok()));

  doc.rect(0, 0, doc.page.width, 110).fill("#b7cec0");
  doc.fillColor("#1b181c").font("titre").fontSize(24).text(t(type === "depenses" ? "titreDepenses" : "titreEchanges"), 48, 40);
  doc.font("texte").fontSize(12).text(t("periode", { du: jour(du), au: jour(au) }), 48, 74);
  doc.moveDown(3);
  doc.x = 48;
  doc.y = 140;
  const ligne = (gauche: string, droite = "", gras = false) => {
    const y = doc.y;
    doc.font(gras ? "gras" : "texte").fontSize(10).fillColor("#1b181c");
    doc.text(gauche, 48, y, { width: 360 });
    const h = doc.y;
    if (droite) doc.text(droite, 410, y, { width: 137, align: "right" });
    doc.y = Math.max(h, doc.y) + 4;
  };
  const section = (s: string) => {
    doc.moveDown(0.6);
    doc.font("titre").fontSize(15).fillColor("#1b181c").text(s, 48);
    doc.moveDown(0.3);
  };

  if (type === "depenses") {
    const dep = (await db.depense.findMany({ where: { groupId, statut: { not: "ANNULEE" } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] })).filter(
      (d) => d.date >= du && d.date <= au,
    );
    const remb = (await db.remboursement.findMany({ where: { groupId }, orderBy: [{ date: "asc" }] })).filter((r) => r.date >= du && r.date <= au);
    section(t("depenses"));
    if (!dep.length) ligne(t("aucune"));
    for (const d of dep) {
      const base = d.montantGroupe ?? d.montant;
      const devise = d.montantGroupe !== null ? d.deviseGroupe : d.devise;
      ligne(
        t("ligneDepense", {
          date: jour(d.date),
          libelle: d.libelle,
          payePar: nom(d.payeParId),
          part: argent(splitShare(base, d.partAutreBp).other, devise),
          statut: d.statut,
        }),
        argent(d.montant, d.devise),
      );
      if (d.devise !== d.deviseGroupe && d.taux) ligne(t("taux", { taux: d.taux, date: d.tauxDate ? jour(d.tauxDate) : "" }));
    }
    section(t("paiements"));
    if (!remb.length) ligne(t("aucun"));
    for (const r of remb) ligne(t("ligneRemboursement", { date: jour(r.date), de: nom(r.deId), a: nom(r.aId), statut: r.statut }), argent(r.montant, r.devise));

    // Solde à ce jour, recalculé depuis toutes les lignes acceptées (pas seulement la période).
    if (autre) {
      const toutes = await db.depense.findMany({ where: { groupId, statut: "ACCEPTEE", deviseGroupe: g.currency, montantGroupe: { not: null } } });
      const rembOk = await db.remboursement.findMany({ where: { groupId, statut: "ACCEPTEE", devise: g.currency } });
      const s = computeBalance(
        [me.id, autre.id],
        toutes.map((d) => ({ paidBy: d.payeParId, amount: d.montantGroupe!, otherShareBp: d.partAutreBp })),
        rembOk.map((r) => ({ paidBy: r.deId, amount: r.montant })),
      );
      section(t("solde"));
      ligne(
        t("soldeLigne", { cas: s.amount === 0 ? "quittes" : "dette", debiteur: nom(s.debtor), crediteur: nom(s.creditor), montant: argent(s.amount) }),
        "",
        true,
      );
    }
  } else {
    const debut = new Date(`${du}T00:00:00Z`);
    const fin = new Date(new Date(`${au}T00:00:00Z`).getTime() + 2 * 86400000);
    const [demandes, messages] = await Promise.all([
      db.planningDemande.findMany({ where: { groupId, createdAt: { gte: debut, lt: fin } }, include: { liens: { select: { vuLe: true } } }, orderBy: { createdAt: "asc" } }),
      db.message.findMany({ where: { groupId, createdAt: { gte: debut, lt: fin } }, orderBy: { createdAt: "asc" } }),
    ]);
    const dansPeriode = (d: Date) => {
      const c = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
      return c >= du && c <= au;
    };
    const lignes = [
      ...demandes
        .filter((d) => dansPeriode(d.createdAt))
        .map((d) => {
          const vus = d.liens.map((l) => l.vuLe).filter((x): x is Date => Boolean(x));
          const vu = vus.length ? new Date(Math.min(...vus.map((x) => x.getTime()))) : null;
          return {
            le: d.createdAt,
            texte: decrireDemande(locale, d, me.id, nom(d.proposeeParId)),
            de: nom(d.proposeeParId),
            vu,
            repondu: d.reponduLe ?? d.annuleeLe,
            statut: d.statut,
          };
        }),
      ...messages
        .filter((m) => dansPeriode(m.createdAt))
        .map((m) => ({
          le: m.createdAt,
          texte: texteMessage(locale, m.type, m.payload as Record<string, unknown>, nom(m.auteurId)),
          de: nom(m.auteurId),
          vu: m.luLe,
          repondu: m.reponduLe,
          statut: "",
        })),
    ].sort((a, b) => a.le.getTime() - b.le.getTime());
    section(t("echanges", { n: lignes.length }));
    if (!lignes.length) ligne(t("aucun"));
    for (const l of lignes) {
      ligne(l.texte, "", true);
      ligne(t("heures", { de: l.de, envoye: instant(l.le), vu: instant(l.vu), repondu: instant(l.repondu), statut: l.statut || "INFO" }));
    }
  }

  doc.moveDown(1.5);
  doc
    .font("texte")
    .fontSize(9)
    .fillColor("#68616a")
    .text(t("pied", { app: process.env.APP_NAME ?? "", le: instant(new Date()), zone }), 48);
  doc.end();
  await fini;
  return { pdf: Buffer.concat(morceaux), nom: `${t(type === "depenses" ? "fichierDepenses" : "fichierEchanges")}-${du}-${au}.pdf` };
}
