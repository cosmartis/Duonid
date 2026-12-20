"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { poserQuestionAction } from "@/server/actions/assistant";

type Tour = { role: "user" | "assistant"; contenu: string };
const SUGGESTIONS = ["solde", "relais", "refuser", "activites"] as const;

/** Conversation privée avec l'assistant. Rien n'est envoyé sans un appui sur Envoyer. */
export function Assistant({ groupId, initiaux, max }: { groupId: string; initiaux: Tour[]; max: number }) {
  const t = useTranslations("assistant");
  const tr = useTranslations();
  const [tours, setTours] = useState<Tour[]>(initiaux);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);

  const envoyer = async (question: string) => {
    const q = question.trim();
    if (!q || occupe) return;
    setErreur(null);
    setOccupe(true);
    setTours((x) => [...x, { role: "user", contenu: q }]);
    if (champ.current) champ.current.value = "";
    const r = await poserQuestionAction(groupId, q);
    setOccupe(false);
    if (r?.ok && r.data?.texte) setTours((x) => [...x, { role: "assistant", contenu: r.data!.texte }]);
    else {
      setTours((x) => x.slice(0, -1));
      if (champ.current) champ.current.value = q;
      setErreur(r?.data?.refus ? "assistant.refus" : (r?.error ?? "erreurs.inconnue"));
    }
  };

  return (
    <>
      <div className="chat" aria-live="polite">
        {tours.map((m, i) => (
          <div key={i} className={m.role === "user" ? "cm u" : "cm"}>
            {m.contenu}
          </div>
        ))}
        {occupe ? <div className="cm">{t("jeCherche")}</div> : null}
      </div>
      {tours.length === 0 ? (
        <div className="qk">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="alt" onClick={() => void envoyer(t(`suggestions.${s}`))}>
              {t(`suggestions.${s}`)}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="say"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer(champ.current?.value ?? "");
        }}
      >
        <input ref={champ} name="question" maxLength={max} autoComplete="off" aria-label={t("taQuestion")} placeholder={t("poseTaQuestion")} />
        <button className="go" type="submit" disabled={occupe}>
          {t("envoyer")}
        </button>
      </form>
      {erreur ? (
        <p className="err" role="alert">
          {tr(erreur as never)}
        </p>
      ) : null}
    </>
  );
}
