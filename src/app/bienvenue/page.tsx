import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { countryOptions, guessCountry, localeOptions } from "@/server/options";
import { OnboardingForm } from "./OnboardingForm";
import { Logo } from "@/components/Brand";

export default async function BienvenuePage() {
  const user = await requireUser();
  const locale = await getLocale();
  const t = await getTranslations("bienvenue");
  const guessed = user.countryCode ?? guessCountry((await headers()).get("accept-language"));
  return (
    <main className="shell">
      <div className="pad">
        <Logo width={180} />
        <h1>{t("titre")}</h1>
        <p className="soft">{t("intro")}</p>
        <OnboardingForm
          countries={countryOptions(locale)}
          locales={localeOptions(locale)}
          defaultCountry={guessed}
          defaultName={user.displayName ?? ""}
          defaultLocale={locale}
        />
      </div>
    </main>
  );
}
