"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { arreterPositionAction, partagerPositionAction } from "@/server/actions/position";

const INTERVALLE_MS = 30_000;

/** Partage de sa position : 1 heure au plus, tant que cette page est ouverte, arrêt immédiat. */
export function PartagePosition({ groupId, autreNom, finInitiale }: { groupId: string; autreNom: string; finInitiale: string | null }) {
  const t = useTranslations("position");
  const locale = useLocale();
  const [fin, setFin] = useState<string | null>(finInitiale);
  const [debut, setDebut] = useState<Date | null>(finInitiale ? new Date(new Date(finInitiale).getTime() - 3600_000) : null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actif, setActif] = useState(false);
  const watch = useRef<number | null>(null);
  const dernier = useRef(0);

  const arreter = async () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setActif(false);
    setFin(null);
    await arreterPositionAction(groupId);
  };

  const demarrer = () => {
    setErreur(null);
    if (!("geolocation" in navigator)) return setErreur("indisponible");
    dernier.current = 0;
    setActif(true);
    watch.current = navigator.geolocation.watchPosition(
      async (p) => {
        const now = Date.now();
        if (now - dernier.current < INTERVALLE_MS) return;
        dernier.current = now;
        const r = await partagerPositionAction(groupId, p.coords.latitude, p.coords.longitude, p.coords.accuracy);
        if (r?.ok && r.data?.finLe) {
          setFin(r.data.finLe);
          setDebut((d) => d ?? new Date());
          if (new Date(r.data.finLe).getTime() <= Date.now()) void arreter();
        } else setErreur("envoi");
      },
      () => {
        setErreur("refuse");
        setActif(false);
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
  };

  // Fin automatique au bout d'une heure, et arrêt quand la page se ferme.
  useEffect(() => {
    if (!fin) return;
    const reste = new Date(fin).getTime() - Date.now();
    const timer = setTimeout(() => void arreter(), Math.max(0, reste));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fin]);
  useEffect(
    () => () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    },
    [],
  );

  const heure = (d: Date) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(d);
  if (actif && fin && debut) {
    return (
      <div className="stack" role="status">
        <b>{t("tuPartages")}</b>
        <p className="soft">{t("depuis", { heure: heure(debut) })}</p>
        <button className="alt wide" type="button" onClick={() => void arreter()}>
          {t("arreter")}
        </button>
      </div>
    );
  }
  return (
    <div className="stack">
      <button className="alt wide" type="button" onClick={demarrer}>
        {t("partager")}
      </button>
      <p className="soft">{t("aide", { nom: autreNom })}</p>
      {erreur ? (
        <p className="err" role="alert">
          {t(`erreur.${erreur as "refuse" | "indisponible" | "envoi"}`)}
        </p>
      ) : null}
    </div>
  );
}
