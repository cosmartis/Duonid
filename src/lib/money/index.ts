/**
 * Argent : toujours des entiers dans la plus petite unité de la devise (centimes, øre…),
 * accompagnés du code ISO 4217. Le nombre de décimales vient d'Intl (donc de la norme),
 * jamais d'une table écrite à la main.
 */

export type CurrencyCode = string;

export interface Money {
  /** Entier dans la plus petite unité de la devise. */
  amount: number;
  currency: CurrencyCode;
}

const digitsCache = new Map<string, number>();

/** Nombre de décimales de la devise selon ISO 4217 (EUR 2, ISK 0, TND 3). */
export function currencyDigits(currency: CurrencyCode): number {
  const code = currency.toUpperCase();
  const cached = digitsCache.get(code);
  if (cached !== undefined) return cached;
  if (!/^[A-Z]{3}$/.test(code)) throw new Error(`Code devise invalide : ${currency}`);
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: code })
    .resolvedOptions().maximumFractionDigits;
  if (digits === undefined) throw new Error(`Devise inconnue : ${currency}`);
  digitsCache.set(code, digits);
  return digits;
}

export function assertMinorUnits(amount: number): void {
  if (!Number.isSafeInteger(amount)) {
    throw new Error("Un montant doit être un entier en plus petite unité.");
  }
}

export function money(amount: number, currency: CurrencyCode): Money {
  assertMinorUnits(amount);
  currencyDigits(currency);
  return { amount, currency: currency.toUpperCase() };
}

/** Arrondi au plus proche, la moitié s'éloignant de zéro, sur des BigInt. */
function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error("Dénominateur invalide");
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const q = (abs * 2n + denominator) / (denominator * 2n);
  return negative ? -q : q;
}

/**
 * Partage un montant : `shareBp` est la part de l'autre parent en points de base
 * (5000 = 50 %). Le total est toujours conservé : aucune unité perdue.
 */
export function splitShare(total: number, shareBp: number): { other: number; mine: number } {
  assertMinorUnits(total);
  if (!Number.isInteger(shareBp) || shareBp < 0 || shareBp > 10_000) {
    throw new Error("La part doit être comprise entre 0 et 10 000 points de base.");
  }
  const other = Number(divRound(BigInt(total) * BigInt(shareBp), 10_000n));
  return { other, mine: total - other };
}

/**
 * Convertit un montant d'une devise à une autre avec un taux décimal exact (chaîne),
 * par exemple "0.9234" pour 1 USD = 0,9234 EUR. Le résultat est arrondi à l'unité.
 */
export function convert(amount: number, from: CurrencyCode, to: CurrencyCode, rate: string): number {
  assertMinorUnits(amount);
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rate.trim());
  if (!m) throw new Error(`Taux invalide : ${rate}`);
  const frac = m[2] ?? "";
  const rateNum = BigInt(m[1] + frac);
  const rateDen = 10n ** BigInt(frac.length);
  const shift = currencyDigits(to) - currencyDigits(from);
  let num = BigInt(amount) * rateNum;
  let den = rateDen;
  if (shift >= 0) num *= 10n ** BigInt(shift);
  else den *= 10n ** BigInt(-shift);
  return Number(divRound(num, den));
}

export interface SharedExpense {
  paidBy: string;
  amount: number;
  /** Part due par l'autre parent, en points de base. */
  otherShareBp: number;
}

export interface Settlement {
  paidBy: string;
  amount: number;
}

/**
 * Solde entre deux parents, recalculé depuis le journal.
 * Retourne qui doit combien à qui (montant ≥ 0), dans une seule devise.
 */
export function computeBalance(
  parents: [string, string],
  expenses: SharedExpense[],
  settlements: Settlement[] = [],
): { debtor: string | null; creditor: string | null; amount: number } {
  const [a, b] = parents;
  // net > 0 : b doit à a.
  let net = 0;
  for (const e of expenses) {
    const { other } = splitShare(e.amount, e.otherShareBp);
    if (e.paidBy === a) net += other;
    else if (e.paidBy === b) net -= other;
    else throw new Error("Dépense payée par une personne hors du groupe.");
  }
  for (const s of settlements) {
    assertMinorUnits(s.amount);
    if (s.paidBy === b) net -= s.amount;
    else if (s.paidBy === a) net += s.amount;
    else throw new Error("Remboursement par une personne hors du groupe.");
  }
  if (net === 0) return { debtor: null, creditor: null, amount: 0 };
  return net > 0 ? { debtor: b, creditor: a, amount: net } : { debtor: a, creditor: b, amount: -net };
}

/** Affichage localisé, sans jamais écrire la devise ou le format en dur. */
export function formatMoney(m: Money, locale: string): string {
  const digits = currencyDigits(m.currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency: m.currency }).format(
    m.amount / 10 ** digits,
  );
}

/**
 * Lit un montant saisi (« 62,40 », « 62.40 », « 1 250 ») en plus petite unité de la devise.
 * Refuse plus de décimales que la devise n'en a (ISO 4217). Retourne null si la saisie n'est pas un montant.
 */
export function parseMontant(saisie: string, currency: CurrencyCode): number | null {
  const s = saisie.replace(/[\s\u00a0\u202f']/g, "");
  const m = /^(\d{1,9})(?:[.,](\d+))?$/.exec(s);
  if (!m) return null;
  const digits = currencyDigits(currency);
  const frac = m[2] ?? "";
  if (frac.length > digits) return null;
  return Number(m[1]) * 10 ** digits + Number(frac.padEnd(digits, "0") || "0");
}

/** Saisie d'un taux de change : décimal positif, point ou virgule. */
export function parseTaux(saisie: string): string | null {
  const s = saisie.trim().replace(",", ".");
  return /^\d{1,6}(\.\d{1,10})?$/.test(s) && Number(s) > 0 ? s : null;
}
