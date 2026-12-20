import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/session";
import { LoginForm } from "./LoginForm";
import { Logo } from "@/components/Brand";

export default async function ConnexionPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="center">
      <Logo />
      <LoginForm />
    </main>
  );
}
