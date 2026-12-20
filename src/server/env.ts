import "server-only";

/** Lecture des variables d'environnement. Aucune valeur secrète n'a de valeur par défaut. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  return v;
}

export const env = {
  get authSecret() {
    const s = required("AUTH_SECRET");
    if (s.length < 32) throw new Error("AUTH_SECRET doit contenir au moins 32 caractères.");
    return s;
  },
  get appUrl() {
    return required("APP_URL");
  },
  get appName() {
    return required("APP_NAME");
  },
  get emailFrom() {
    return required("EMAIL_FROM");
  },
  /** Contact de l'équipe (pages d'aide, tickets « Écrire à une personne »). */
  get supportEmail() {
    return required("SUPPORT_EMAIL");
  },
  get emailProvider() {
    return process.env.EMAIL_PROVIDER ?? "fichier";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};
