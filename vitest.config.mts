import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://duonid:duonid@localhost:5432/duonid_test?schema=public";
const alias = {
  "@": fileURLToPath(new URL("./src", import.meta.url)),
  "server-only": fileURLToPath(new URL("./tests/support/server-only.ts", import.meta.url)),
};

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "calculs", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        test: {
          name: "acces",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/support/global-setup.ts"],
          fileParallelism: false,
          env: {
            DATABASE_URL: TEST_DB,
            AUTH_SECRET: "secret-de-test-uniquement-0123456789abcdef",
            APP_URL: "http://localhost:3000",
            APP_NAME: "DuoNid",
            EMAIL_FROM: "test@example.test",
            EMAIL_PROVIDER: "fichier",
            DUONID_PAYS_TEST: "FR",
          },
        },
      },
    ],
  },
});
