import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const E2E_DB = process.env.E2E_DATABASE_URL ?? "postgresql://duonid:duonid@localhost:5432/duonid_e2e?schema=public";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off", locale: "fr-FR", timezoneId: "Europe/Paris" },
  projects: [
    { name: "mobile-390", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
    { name: "bureau-1280", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/connexion`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: E2E_DB,
      AUTH_SECRET: "secret-e2e-uniquement-0123456789abcdefghij",
      APP_URL: `http://localhost:${PORT}`,
      APP_NAME: "DuoNid",
      EMAIL_FROM: "e2e@example.test",
      EMAIL_PROVIDER: "fichier",
      DUONID_PAYS_TEST: "FR",
      DUONID_FONCTIONS_TEST: "ASSISTANT_IA,DOCUMENTS",
      SUPPORT_EMAIL: "support@example.test",
    },
  },
});
