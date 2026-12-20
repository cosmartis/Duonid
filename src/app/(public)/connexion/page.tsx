import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/session";
import { LoginForm } from "./LoginForm";
import { Logo } from "@/components/Brand";
import { ViderPagesEnregistrees } from "@/components/pwa/Pwa";

export default async function ConnexionPage({ searchParams }: PageProps<"/connexion">) {
  const sp = await searchParams;
  const aff = typeof sp.aff === "string" && /^[a-z0-9]{1,24}$/.test(sp.aff) ? sp.aff : null;
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="center">
      <ViderPagesEnregistrees />
      <Logo />
      <LoginForm aff={aff} />
    </main>
  );
}
