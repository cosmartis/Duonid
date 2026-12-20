import { getLocale, getTranslations } from "next-intl/server";
import type { SessionUser } from "@/server/auth";
import { actualiserCompteReception, getPaiementParents } from "@/server/paiement-parents";
import { ouvrirCompteReceptionAction, payerSoldeAction } from "@/server/actions/paiement-parents";
import { formatMoney } from "@/lib/money";
import { OneClick } from "@/app/(app)/famille/EditSheet";

/** Paiement en ligne du solde (interrupteur PAIEMENT_PARENTS). Absent si le pays ou la devise ne le permettent pas. */
export async function SectionPaiementParents({ user, groupId, autreNom, retour }: { user: SessionUser; groupId: string; autreNom: string; retour: boolean }) {
  if (retour) await actualiserCompteReception(user).catch(() => false);
  const v = await getPaiementParents(user, groupId);
  if (!v.disponible) return null;
  const t = await getTranslations("paiementParents");
  const locale = await getLocale();
  const m = (n: number) => formatMoney({ amount: n, currency: v.devise }, locale);
  return (
    <section>
      <h3>{t("titre")}</h3>
      <p className="soft">{t("intro", { autre: autreNom })}</p>
      {v.enAttente ? <p role="status">{t("enAttente", { montant: m(v.enAttente.montant) })}</p> : null}
      {v.jeDois > 0 ? (
        v.autrePeutRecevoir ? (
          <>
            <OneClick action={payerSoldeAction} fields={{ groupId, montant: String(v.jeDois) }} label={t("payer", { montant: m(v.jeDois), autre: autreNom })} variant="go" />
            <p className="soft">{t("payerAide")}</p>
          </>
        ) : (
          <p className="soft">{t("autrePasPret", { autre: autreNom })}</p>
        )
      ) : null}
      {v.monCompte?.pret ? (
        <p className="soft">{t("pret", { autre: autreNom })}</p>
      ) : (
        <>
          <OneClick action={ouvrirCompteReceptionAction} fields={{ groupId }} label={v.monCompte ? t("reprendre") : t("recevoir", { autre: autreNom })} variant="alt" />
          <p className="soft">{t("recevoirAide")}</p>
        </>
      )}
    </section>
  );
}
