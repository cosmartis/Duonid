import { getTranslations } from "next-intl/server";
import { etatLienExterne } from "@/server/documents";
import { env } from "@/server/env";
import { Logo } from "@/components/Brand";

/** Lien d'un document envoyé hors de la famille. Afficher la page ne consomme rien : il faut le code et un bouton. */
export default async function LienDocumentPage({ params, searchParams }: PageProps<"/d/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const t = await getTranslations("documents.externe");
  const { valide } = await etatLienExterne(token);
  return (
    <main className="center lien">
      <Logo />
      <h1>{t("titre")}</h1>
      {!valide ? (
        <p>{t("invalide")}</p>
      ) : (
        <>
          <p>{t("intro", { app: env.appName })}</p>
          <form className="form" method="post" action={`/d/${encodeURIComponent(token)}/fichier`}>
            <label>
              {t("code")}
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
            </label>
            {sp.erreur === "code" ? (
              <p className="err" role="alert">
                {t("erreurCode")}
              </p>
            ) : null}
            <button className="go wide" type="submit">
              {t("ouvrir")}
            </button>
          </form>
        </>
      )}
    </main>
  );
}
