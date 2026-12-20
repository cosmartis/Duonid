import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/Brand";
import { Reessayer } from "@/components/pwa/Pwa";

/** Page affichée hors connexion quand la page demandée n'est pas enregistrée sur l'appareil. */
export default async function HorsLignePage() {
  const t = await getTranslations("installation");
  return (
    <main className="pad stack">
      <Logo width={120} />
      <h2>{t("horsLigneTitre")}</h2>
      <p className="soft">{t("horsLignePage")}</p>
      <Reessayer label={t("reessayer")} />
    </main>
  );
}
