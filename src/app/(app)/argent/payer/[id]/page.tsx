import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { getPaiementParentsFournisseur } from "@/server/paiement-parents";
import { confirmerPaiementFacticeAction } from "@/server/actions/paiement-parents";
import { formatMoney } from "@/lib/money";
import { OneClick } from "../../../famille/EditSheet";

/** Page de paiement de test (version factice). Avec Stripe, elle n'existe pas. */
export default async function PayerFacticePage({ params }: PageProps<"/argent/payer/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  if ((await getPaiementParentsFournisseur()).nom !== "factice") notFound();
  const pp = await db.paiementParent.findUnique({ where: { id } });
  const me = pp && (await db.groupMember.findFirst({ where: { groupId: pp.groupId, userId: user.id, removedAt: null } }));
  if (!pp || !me || pp.deId !== me.id || pp.statut !== "EN_ATTENTE") notFound();
  const t = await getTranslations("paiementParents");
  const montant = formatMoney({ amount: pp.montant, currency: pp.devise }, await getLocale());
  return (
    <div className="pad">
      <section className="sub">
        <h2>{t("facticeTitre")}</h2>
        <p>{t("facticeTexte", { montant })}</p>
        <OneClick action={confirmerPaiementFacticeAction} fields={{ id: pp.id, groupId: pp.groupId }} label={t("facticeConfirmer")} variant="go" />
      </section>
    </div>
  );
}
