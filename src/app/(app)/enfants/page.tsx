import { getTranslations } from "next-intl/server";

export default async function Page() {
  const t = await getTranslations();
  return (
    <div className="pad">
      <h2>{t("nav.enfants")}</h2>
      <p className="soft">{t("bientot.enfants")}</p>
    </div>
  );
}
