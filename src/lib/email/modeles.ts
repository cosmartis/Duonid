/**
 * Textes envoyés à l'autre parent (e-mails, message à partager, page du lien),
 * toujours dans la langue du destinataire. Utilisable par le serveur web et le worker.
 */
import { createTranslator } from "next-intl";
import { getMessages } from "../../i18n/messages";
import { formatCivil } from "../dates";
import { formatMoney } from "../money";
import { escapeHtml, type EmailMessage } from "./index";
import type frMessages from "../../../messages/fr.json";

type Msgs = typeof frMessages;

export function traducteur<N extends "lien" | "email" | "partage" | "arret" | "planning" | "infos" | "releve" | "documents" | "affiliation" | "agenda">(locale: string, namespace: N) {
  return createTranslator({ locale, messages: getMessages(locale) as Msgs, namespace });
}

export interface DemandeDecrite {
  type: "RYTHME" | "ECHANGE" | "PERIODE";
  rythmeType: string | null;
  debut: string | null;
  parentAId: string | null;
  nuit: string | null;
  parentId: string | null;
  premiereNuit: string | null;
  derniereNuit: string | null;
  mode: string | null;
  relais: string | null;
  libelle: string | null;
}

/** Une phrase qui décrit la demande, du point de vue du destinataire. */
export function decrireDemande(locale: string, d: DemandeDecrite, destinataireId: string, auteur: string): string {
  const t = traducteur(locale, "lien");
  const tp = traducteur(locale, "planning");
  const date = (x: string | null) => (x ? formatCivil(x, locale, { weekday: "long", day: "numeric", month: "long" }) : "");
  const moi = (d.parentId ?? d.parentAId) === destinataireId ? "oui" : "non";
  if (d.type === "ECHANGE") return t("echange", { moi, auteur, date: date(d.nuit) });
  if (d.type === "RYTHME") {
    return t("rythme", { moi, auteur, date: date(d.debut), rythme: tp(`rythmes.${d.rythmeType}` as never) });
  }
  const valeurs = { moi, auteur, libelle: d.libelle ?? "vide", de: date(d.premiereNuit), a: date(d.derniereNuit) };
  return d.mode === "moitie" ? t("periodeMoitie", { ...valeurs, relais: date(d.relais) }) : t("periodeEntiere", valeurs);
}

/** Message prêt à partager depuis le téléphone du parent (SMS, WhatsApp…). */
export function messagePartage(locale: string, v: { auteur: string; quoi: string; url: string; app: string }): string {
  return traducteur(locale, "partage")("message", v);
}

function html(texte: string, url: string, libelleBouton: string): string {
  const corps = escapeHtml(texte)
    .split("\n\n")
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const bouton = `<p style="margin:18px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#1b181c;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(libelleBouton)}</a></p>`;
  return `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1b181c;max-width:560px">${bouton}${corps}</div>`;
}

/** E-mail de demande ou de rappel, avec le lien de réponse et le lien d'arrêt. */
export function emailDemande(v: {
  locale: string;
  to: string;
  type: "demande" | "rappel" | "relance";
  auteur: string;
  quoi: string;
  url: string;
  stop: string;
  app: string;
  idempotencyKey: string;
}): EmailMessage {
  const t = traducteur(v.locale, "email");
  const tl = traducteur(v.locale, "lien");
  const valeurs = { auteur: v.auteur, quoi: v.quoi, url: v.url, stop: v.stop, app: v.app };
  const premier = v.type === "demande";
  const text = premier ? t("demandeCorps", valeurs) : t("rappelCorps", valeurs);
  return {
    to: v.to,
    kind: `planning_${v.type}`,
    subject: premier ? t("demandeSujet", valeurs) : t("rappelSujet", valeurs),
    text,
    html: html(text, v.url, tl("titre", { auteur: v.auteur })),
    idempotencyKey: v.idempotencyKey,
  };
}

export function emailCodeLien(v: { locale: string; to: string; code: string; app: string }): EmailMessage {
  const t = traducteur(v.locale, "email");
  return {
    to: v.to,
    kind: "code_lien",
    subject: t("codeLienSujet", { code: v.code, app: v.app }),
    text: t("codeLienCorps", { code: v.code, app: v.app }),
  };
}

/** Texte d'un message d'information, dans la langue du lecteur. Les textes libres restent tels qu'écrits. */
export function texteMessage(locale: string, type: string, p: Record<string, unknown>, auteur: string): string {
  const t = traducteur(locale, "infos");
  const liste = (x: unknown) => new Intl.ListFormat(locale, { type: "conjunction" }).format((x as string[]) ?? []);
  const date = (x: unknown) => (typeof x === "string" ? formatCivil(x, locale, { weekday: "long", day: "numeric", month: "long" }) : "");
  const jour = (x: unknown) => (typeof x === "string" ? formatCivil(x, locale, { weekday: "long" }) : "");
  switch (type) {
    case "activite":
      return t("activite", {
        auteur,
        titre: String(p.titre ?? ""),
        enfants: (p.enfant as string | null) ?? t("tous"),
        hebdo: p.hebdo ? "oui" : "non",
        jour: jour(p.date),
        date: date(p.date),
        heure: (p.heure as string | null) ?? "vide",
        lieu: (p.lieu as string | null) ?? "vide",
      });
    case "devoir":
      return t("devoir", { auteur, enfant: String(p.enfant ?? ""), date: date(p.pourLe), texte: String(p.texte ?? "") });
    case "carnet": {
      const parts = [t("carnet", { auteur })];
      const devoirs = (p.devoirs as string[]) ?? [];
      const sac = (p.sac as string[]) ?? [];
      if (devoirs.length) parts.push(t("carnetDevoirs", { liste: devoirs.join(" ; ") }));
      if (sac.length) parts.push(t("carnetSac", { liste: liste(sac) }));
      if (p.nouvelles) parts.push(t("carnetNouvelles", { texte: String(p.nouvelles) }));
      return parts.join(" ");
    }
    case "arrives":
      return t("arrives", { auteur, enfants: liste(p.enfants) });
    case "nouvelles":
      return t("nouvelles", { auteur, enfants: liste(p.enfants) });
    case "depense": {
      const m = (n: unknown) => formatMoney({ amount: Number(n), currency: String(p.devise) }, locale);
      return t("depense", { auteur, libelle: String(p.libelle ?? ""), montant: m(p.montant), part: m(p.part) });
    }
    case "paiementRecu":
      return t("paiementRecu", { auteur, montant: formatMoney({ amount: Number(p.montant), currency: String(p.devise) }, locale) });
    case "remboursement":
      return t("remboursement", { auteur, montant: formatMoney({ amount: Number(p.montant), currency: String(p.devise) }, locale) });
    case "documentDemande":
    case "documentExpire": {
      const msg = type;
      const td = traducteur(locale, "documents");
      const nom = td(`types.${String(p.type) as "autre"}`);
      const quoi = p.enfant ? td("pourEnfant", { type: nom, enfant: String(p.enfant) }) : nom;
      return msg === "documentDemande" ? t("documentDemande", { auteur, quoi }) : t("documentExpire", { quoi, date: date(p.le) });
    }
    case "abonnement": {
      const m = p.montant !== undefined ? formatMoney({ amount: Number(p.montant), currency: String(p.devise) }, locale) : "";
      return t("abonnement", { auteur, cas: String(p.cas ?? ""), montant: m, date: date(typeof p.le === "string" ? p.le.slice(0, 10) : null) });
    }
    default:
      return "";
  }
}

export function emailPreavis(v: { locale: string; to: string; montant: number; devise: string; le: Date; timeZone: string; url: string; app: string; idempotencyKey: string }): EmailMessage {
  const t = traducteur(v.locale, "email");
  const valeurs = {
    app: v.app,
    url: v.url,
    montant: formatMoney({ amount: v.montant, currency: v.devise }, v.locale),
    date: new Intl.DateTimeFormat(v.locale, { timeZone: v.timeZone, day: "numeric", month: "long", year: "numeric" }).format(v.le),
  };
  const text = t("preavisCorps", valeurs);
  return { to: v.to, kind: "preavis", subject: t("preavisSujet", valeurs), text, html: html(text, v.url, t("preavisBouton", valeurs)), idempotencyKey: v.idempotencyKey };
}

export function emailMessage(v: {
  locale: string;
  to: string;
  auteur: string;
  texte: string;
  url: string;
  stop: string;
  app: string;
  idempotencyKey: string;
}): EmailMessage {
  const t = traducteur(v.locale, "email");
  const valeurs = { auteur: v.auteur, texte: v.texte, url: v.url, stop: v.stop, app: v.app };
  const text = t("infoCorps", valeurs);
  return {
    to: v.to,
    kind: "message_info",
    subject: t("infoSujet", valeurs),
    text,
    html: html(text, v.url, t("infoBouton", valeurs)),
    idempotencyKey: v.idempotencyKey,
  };
}
