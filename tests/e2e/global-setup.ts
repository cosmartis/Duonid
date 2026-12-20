import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import pg from "pg";

const E2E_DB = process.env.E2E_DATABASE_URL ?? "postgresql://duonid:duonid@localhost:5432/duonid_e2e?schema=public";

export default async function setup() {
  if (!new URL(E2E_DB).pathname.endsWith("_e2e")) throw new Error("La base des parcours doit se terminer par « _e2e ».");
  const client = new pg.Client({ connectionString: E2E_DB });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  await client.end();
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: E2E_DB } });
  rmSync(".outbox", { recursive: true, force: true });
}
