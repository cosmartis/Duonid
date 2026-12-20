/**
 * Processus « worker » : file de tâches dans PostgreSQL (pg-boss).
 * Nettoyage régulier des codes et sessions expirés, rafraîchissement des vacances scolaires.
 * Les étapes suivantes y ajouteront rappels, e-mails et effacements (position, corbeille).
 * Chaque tâche est rejouable sans effet double.
 */
import { PgBoss } from "pg-boss";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { rafraichirVacancesFrance } from "./vacances";
import { traiterEnvois } from "./envois";
import { creerOccurrencesMensuelles } from "./mensuelles";
import { effacerPositions } from "./positions";
import { effacerDocuments, rappelsExpiration } from "./documents";
import { stockageDepuisEnv } from "../lib/stockage";
import { rendrePayables } from "../lib/affiliation";
import { appliquerEcheances, envoyerPreavis } from "../lib/abonnement";
import { paiementDepuisEnv } from "../lib/paiement";
import { emailPreavis } from "../lib/email/modeles";
import { getPays } from "../lib/pays";
import { expediteurDepuisEnv } from "../lib/email";
import { pushDepuisEnv } from "../lib/push";
import { cleDepuisEnv, sauvegarder, stockageSauvegardeDepuisEnv } from "../lib/sauvegarde";

const DATABASE_URL: string = process.env.DATABASE_URL ?? "";
if (!DATABASE_URL) throw new Error("DATABASE_URL manquante");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
const boss = new PgBoss({ connectionString: DATABASE_URL, schema: "pgboss" });

export const QUEUES = { nettoyage: "nettoyage", sauvegarde: "sauvegarde", vacances: "vacances", envois: "envois", mensuelles: "mensuelles", abonnements: "abonnements" } as const;

/** Efface les codes de connexion de plus d'un jour et les sessions expirées ou fermées depuis 30 jours. */
export async function nettoyage(now = new Date()): Promise<{ codes: number; sessions: number; appareils: number; ia: number }> {
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  const codes = await db.loginCode.deleteMany({ where: { createdAt: { lt: dayAgo } } });
  const sessions = await db.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: monthAgo } }] },
  });
  const codesLien = await db.codeLien.deleteMany({ where: { createdAt: { lt: dayAgo } } });
  const appareils = await db.appareilReconnu.deleteMany({ where: { expiresAt: { lt: now } } });
  // Conversations avec l'assistant : 90 jours au plus. Tickets : 30 jours (seulement l'heure).
  const ia = await db.messageIA.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 90 * 24 * 3600 * 1000) } } });
  await db.ticketSupport.deleteMany({ where: { createdAt: { lt: monthAgo } } });
  return { codes: codes.count + codesLien.count, sessions: sessions.count, appareils: appareils.count, ia: ia.count };
}

async function main() {
  boss.on("error", (e) => console.error("pgboss_error", e.message));
  await boss.start();
  await boss.createQueue(QUEUES.nettoyage);
  await boss.schedule(QUEUES.nettoyage, "17 * * * *"); // chaque heure
  await boss.work(QUEUES.nettoyage, async () => {
    const r = await nettoyage();
    const documents = await effacerDocuments(db, stockageDepuisEnv());
    const rappels = await rappelsExpiration(db);
    // Journal technique sans donnée personnelle.
    console.log("nettoyage", JSON.stringify({ ...r, documents, rappels }));
  });
  // Sauvegarde chiffrée chaque nuit, copiée hors du serveur, 30 jours conservés.
  await boss.createQueue(QUEUES.sauvegarde);
  await boss.schedule(QUEUES.sauvegarde, "30 2 * * *");
  await boss.work(QUEUES.sauvegarde, async () => {
    try {
      const r = await sauvegarder({ databaseUrl: DATABASE_URL, stockage: stockageSauvegardeDepuisEnv(), cle: cleDepuisEnv() });
      await db.sauvegarde.create({ data: r });
      console.log("sauvegarde", JSON.stringify({ taille: r.taille }));
    } catch (e) {
      // La surveillance voit l'absence de sauvegarde récente (/api/sante) et alerte Hamid.
      console.error("sauvegarde_echec", e instanceof Error ? e.message.slice(0, 200) : "inconnu");
      throw e;
    }
  });
  await boss.createQueue(QUEUES.vacances);
  await boss.schedule(QUEUES.vacances, "40 3 * * *"); // chaque nuit
  await boss.work(QUEUES.vacances, async () => {
    const n = await rafraichirVacancesFrance(db);
    console.log("vacances", JSON.stringify({ periodes: n }));
  });
  await boss.send(QUEUES.vacances, {}, { singletonKey: "demarrage" });

  // Notifications des demandes (push si l'appli est installée, sinon e-mail) : chaque minute, heures calmes et rappels déjà calculés à la planification.
  const sender = expediteurDepuisEnv();
  const push = pushDepuisEnv();
  const cfg = { appUrl: process.env.APP_URL ?? "", appName: process.env.APP_NAME ?? "" };
  if (!cfg.appUrl || !cfg.appName) throw new Error("APP_URL et APP_NAME sont nécessaires au worker");
  await boss.createQueue(QUEUES.envois);
  await boss.schedule(QUEUES.envois, "* * * * *");
  await boss.work(QUEUES.envois, async () => {
    const n = await traiterEnvois(db, sender, cfg, new Date(), undefined, push);
    if (n) console.log("envois", JSON.stringify({ partis: n }));
    // Positions : effacées dans la minute qui suit l'arrêt, l'heure écoulée ou la fermeture de la page.
    const positions = await effacerPositions(db);
    if (positions) console.log("positions", JSON.stringify({ effacees: positions }));
  });
  // Dépenses mensuelles : chaque nuit et au démarrage.
  await boss.createQueue(QUEUES.mensuelles);
  await boss.schedule(QUEUES.mensuelles, "10 2 * * *");
  await boss.work(QUEUES.mensuelles, async () => {
    const n = await creerOccurrencesMensuelles(db);
    if (n) console.log("mensuelles", JSON.stringify({ creees: n }));
    // Affiliation : commissions de plus de 30 jours devenues payables.
    const payables = await rendrePayables(db);
    if (payables) console.log("affiliation", JSON.stringify({ payables }));
  });
  await boss.send(QUEUES.mensuelles, {}, { singletonKey: "demarrage" });
  // Abonnements : fins, débuts programmés, renouvellements factices, e-mail avant le renouvellement annuel.
  const paiement = await paiementDepuisEnv();
  await boss.createQueue(QUEUES.abonnements);
  await boss.schedule(QUEUES.abonnements, "5 * * * *");
  await boss.work(QUEUES.abonnements, async () => {
    const echeances = await appliquerEcheances(db, paiement);
    const preavis = await envoyerPreavis(
      db,
      (v) =>
        sender.send(
          emailPreavis({
            ...v,
            url: `${cfg.appUrl}/argent`,
            app: cfg.appName,
            idempotencyKey: `preavis-${v.abonnementId}-${v.le.toISOString()}`,
          }),
        ),
      (code) => {
        const r = getPays(code)?.renouvellement;
        return r ? { min: r.preavisMinJours, max: r.preavisMaxJours } : null;
      },
    );
    if (echeances || preavis) console.log("abonnements", JSON.stringify({ echeances, preavis }));
  });
  console.log("worker_pret");

  const stop = async () => {
    await boss.stop({ graceful: true });
    await db.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e) => {
  console.error("worker_echec", e instanceof Error ? e.message : "inconnu");
  process.exit(1);
});
