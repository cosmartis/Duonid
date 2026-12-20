import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// En-têtes de sécurité (CLAUDE.md section 9). Aucun script tiers, aucun pixel publicitaire.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  // Photo de ticket : 10 Mo au plus (vérifié côté serveur).
  experimental: { serverActions: { bodySizeLimit: "41mb" } },
  // Polices du relevé PDF, lues sur le disque par pdfkit.
  serverExternalPackages: ["pdfkit", "sharp", "heic-decode"],
  outputFileTracingIncludes: { "/releve": ["./assets/pdf/**"], "/documents/*": ["./assets/pdf/**"], "/d/*": ["./assets/pdf/**"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
