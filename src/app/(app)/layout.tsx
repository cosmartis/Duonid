import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { getFamilyView } from "@/server/famille";
import { Tabs } from "@/components/Tabs";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const view = await getFamilyView(user);
  if (view.groups.length === 0) redirect("/bienvenue");
  const t = await getTranslations("nav");
  return (
    <div className="shell">
      <header className="top">
        <Link className="lk" href="/famille">
          {t("maFamille")}
        </Link>
        <Link className="lk" href="/reglages">
          {t("reglages")}
        </Link>
      </header>
      <main>{children}</main>
      <Tabs />
    </div>
  );
}
