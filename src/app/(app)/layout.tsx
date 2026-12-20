import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { Tabs } from "@/components/Tabs";
import { Logo } from "@/components/Brand";
import { ServiceWorker } from "@/components/pwa/Pwa";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const view = await getFamilyView(user);
  if (view.groups.length === 0) redirect("/bienvenue");
  const t = await getTranslations("nav");
  return (
    <div className="shell">
      <header className="top">
        <Link href="/" aria-label={t("ceSoir")}>
          <Logo width={120} />
        </Link>
        <Link className="lk" href="/famille" style={{ marginInlineStart: "auto" }}>
          {t("maFamille")}
        </Link>
        <Link className="lk" href="/reglages">
          {t("reglages")}
        </Link>
      </header>
      <ServiceWorker />
      <main>{children}</main>
      <Tabs />
    </div>
  );
}
