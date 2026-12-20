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

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL manquante");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
const boss = new PgBoss({ connectionString: DATABASE_URL, schema: "pgboss" });

export const QUEUES = { nettoyage: "nettoyage", vacances: "vacances" } as const;

/** Efface les codes de connexion de plus d'un jour et les sessions expirées ou fermées depuis 30 jours. */
export async function nettoyage(now = new Date()): Promise<{ codes: number; sessions: number }> {
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  const codes = await db.loginCode.deleteMany({ where: { createdAt: { lt: dayAgo } } });
  const sessions = await db.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: monthAgo } }] },
  });
  return { codes: codes.count, sessions: sessions.count };
}

async function main() {
  boss.on("error", (e) => console.error("pgboss_error", e.message));
  await boss.start();
  await boss.createQueue(QUEUES.nettoyage);
  await boss.schedule(QUEUES.nettoyage, "17 * * * *"); // chaque heure
  await boss.work(QUEUES.nettoyage, async () => {
    const r = await nettoyage();
    // Journal technique sans donnée personnelle.
    console.log("nettoyage", JSON.stringify(r));
  });
  await boss.createQueue(QUEUES.vacances);
  await boss.schedule(QUEUES.vacances, "40 3 * * *"); // chaque nuit
  await boss.work(QUEUES.vacances, async () => {
    const n = await rafraichirVacancesFrance(db);
    console.log("vacances", JSON.stringify({ periodes: n }));
  });
  await boss.send(QUEUES.vacances, {}, { singletonKey: "demarrage" });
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
