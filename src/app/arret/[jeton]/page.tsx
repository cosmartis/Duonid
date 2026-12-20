import { getTranslations } from "next-intl/server";
import { jetonArretValide } from "@/server/liens";
import { env } from "@/server/env";
import { Logo } from "@/components/Brand";
import { ArretForm } from "./ArretForm";

/** Arrêt des e-mails : la page ne change rien à l'affichage, l'arrêt demande un appui (POST). */
export default async function ArretPage({ params }: PageProps<"/arret/[jeton]">) {
  const { jeton } = await params;
  const t = await getTranslations("arret");
  return (
    <main className="center lien">
      <Logo />
      <h1>{t("titre")}</h1>
      {jetonArretValide(jeton) ? (
        <>
          <p>{t("texte", { app: env.appName })}</p>
          <ArretForm jeton={jeton} />
        </>
      ) : (
        <p>{t("invalide")}</p>
      )}
    </main>
  );
}
