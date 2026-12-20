import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { getPaiement } from "@/server/abonnement";
import { formatMoney } from "@/lib/money";
import { OneClick } from "../../../famille/EditSheet";
import { payerFacticeAction } from "@/server/actions/abonnement";

/** Page de paiement de la version factice (développement et tests). Avec Stripe, elle n'existe pas. */
export default async function FacticePage({ params }: PageProps<"/abonnement/factice/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const t = await getTranslations("abonnement");
  const locale = await getLocale();
  if ((await getPaiement()).nom !== "factice") notFound();
  const a = await db.abonnement.findUnique({ where: { id }, include: { group: { select: { essaiFin: true } } } });
  const me = a && (await db.groupMember.findFirst({ where: { groupId: a.groupId, userId: user.id, removedAt: null } }));
  if (!a || !me || a.memberId !== me.id || a.statut !== "EN_ATTENTE") notFound();
  const essai = a.group.essaiFin && a.group.essaiFin > new Date() ? a.group.essaiFin : null;
  return (
    <div className="pad">
      <section className="sub">
        <h2>{t("factice")}</h2>
        <p className="soft">{t("facticeDetail")}</p>
        <div className="big">{t("facticeMontant", { montant: formatMoney({ amount: a.montant, currency: a.devise }, locale), intervalle: a.formule === "FAMILLE_ANNUEL" ? "year" : "month" })}</div>
        {essai ? <p>{t("facticeEssai", { date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(essai) })}</p> : null}
        <OneClick action={payerFacticeAction} fields={{ abonnementId: a.id, groupId: a.groupId }} label={t("facticePayer")} variant="go" />
        <Link className="lk" href={`/argent?${new URLSearchParams({ g: a.groupId })}`}>
          {t("retour")}
        </Link>
      </section>
    </div>
  );
}
