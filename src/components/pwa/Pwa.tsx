"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { abonnerPushAction, desabonnerPushAction } from "@/server/actions/installation";

/* ------------------------------------------------------------------ */
/* Service worker et bandeau hors connexion                            */
/* ------------------------------------------------------------------ */

function abonnerEnLigne(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/**
 * Enregistre le service worker et signale la lecture hors connexion.
 * Le bandeau est toujours dans la page, visible seulement si <html data-hors-ligne> :
 * posé par le service worker sur une page enregistrée, ou ici quand le réseau tombe.
 */
export function ServiceWorker() {
  const t = useTranslations("installation");
  const enLigne = useSyncExternalStore(abonnerEnLigne, () => navigator.onLine, () => true);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-hors-ligne", !enLigne);
  }, [enLigne]);
  return (
    <p className="horsligne" role="status">
      {t("horsLigne")}
    </p>
  );
}

/** À la page de connexion : efface les pages enregistrées et coupe les notifications de la session précédente. */
export function ViderPagesEnregistrees() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.controller?.postMessage({ type: "vider" });
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager?.getSubscription())
      .then((s) => s?.unsubscribe())
      .catch(() => undefined);
  }, []);
  return null;
}

export function Reessayer({ label }: { label: string }) {
  return (
    <button className="go wide" type="button" onClick={() => location.reload()}>
      {label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Installation et notifications (Réglages)                            */
/* ------------------------------------------------------------------ */

type InvitationInstallation = Event & { prompt: () => Promise<void> };
const rien = () => () => undefined;

function estInstallee() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function estAppareilApple() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function pushPossible() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function cleEnOctets(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function Installation({ clePush, appName, appareils }: { clePush: string | null; appName: string; appareils: number }) {
  const t = useTranslations("installation");
  const installee = useSyncExternalStore(rien, estInstallee, () => false);
  const apple = useSyncExternalStore(rien, estAppareilApple, () => false);
  const possible = useSyncExternalStore(rien, pushPossible, () => false);
  const [invitation, setInvitation] = useState<InvitationInstallation | null>(null);
  const [etat, setEtat] = useState<"inconnu" | "actif" | "inactif" | "refuse">("inconnu");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    const garder = (e: Event) => {
      e.preventDefault();
      setInvitation(e as InvitationInstallation);
    };
    window.addEventListener("beforeinstallprompt", garder);
    return () => window.removeEventListener("beforeinstallprompt", garder);
  }, []);

  useEffect(() => {
    if (!pushPossible()) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((s) => setEtat(Notification.permission === "denied" ? "refuse" : s ? "actif" : "inactif"))
      .catch(() => setEtat("inactif"));
  }, []);

  const activer = async () => {
    if (!clePush || occupe) return;
    setOccupe(true);
    setErreur(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setEtat(permission === "denied" ? "refuse" : "inactif");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const s =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleEnOctets(clePush) }));
      const j = s.toJSON();
      const r = await abonnerPushAction(s.endpoint, j.keys?.p256dh ?? "", j.keys?.auth ?? "");
      if (r?.ok) setEtat("actif");
      else setErreur(true);
    } catch {
      setErreur(true);
    } finally {
      setOccupe(false);
    }
  };

  const desactiver = async () => {
    if (occupe) return;
    setOccupe(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.getSubscription();
      if (s) {
        await desabonnerPushAction(s.endpoint);
        await s.unsubscribe();
      }
      setEtat("inactif");
    } catch {
      setErreur(true);
    } finally {
      setOccupe(false);
    }
  };

  return (
    <>
      <h3>{t("titre")}</h3>
      {installee ? (
        <p className="soft">{t("installee")}</p>
      ) : apple ? (
        <div className="stack">
          <b>{t("iphoneTitre")}</b>
          <p className="soft">{t("iphonePourquoi")}</p>
          <ol className="etapes">
            <li>{t("iphone.c1")}</li>
            <li>{t("iphone.c2")}</li>
            <li>{t("iphone.c3", { app: appName })}</li>
          </ol>
        </div>
      ) : (
        <>
          <p className="soft">{t("installerInfo")}</p>
          {invitation ? (
            <button
              className="alt wide"
              type="button"
              onClick={async () => {
                await invitation.prompt();
                setInvitation(null);
              }}
            >
              {t("installer")}
            </button>
          ) : null}
        </>
      )}

      <h3>{t("notifsTitre")}</h3>
      <p className="soft">{t("notifsInfo")}</p>
      {!possible || !clePush ? (
        <p className="soft">{t("indisponibles")}</p>
      ) : etat === "refuse" ? (
        <p className="soft">{t("refusees")}</p>
      ) : etat === "actif" ? (
        <>
          <p>{t("actives")}</p>
          <button className="alt wide" type="button" disabled={occupe} onClick={desactiver}>
            {t("desactiver")}
          </button>
        </>
      ) : etat === "inactif" ? (
        <button className="go wide" type="button" disabled={occupe} onClick={activer}>
          {t("activer")}
        </button>
      ) : null}
      <p className="soft">{t("autresAppareils", { n: appareils })}</p>
      {erreur ? (
        <p className="err" role="alert">
          {t("erreur")}
        </p>
      ) : null}
    </>
  );
}
