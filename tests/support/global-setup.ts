import { execSync } from "node:child_process";
import pg from "pg";

const TEST_DB =
  process.env.TEST_DATABASE_URL ?? "postgresql://duonid:duonid@localhost:5432/duonid_test?schema=public";

/** Vide la base de TEST (nom obligatoirement en « _test ») et applique toutes les migrations. */
export default async function setup() {
  const url = new URL(TEST_DB);
  if (!url.pathname.endsWith("_test")) throw new Error("La base de test doit se terminer par « _test ».");
  const client = new pg.Client({ connectionString: TEST_DB });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  await client.end();
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: TEST_DB } });
}
