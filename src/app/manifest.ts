import type { MetadataRoute } from "next";

/** Application installable (PWA). Le nom vient de la configuration, jamais écrit en dur. */
export default function manifest(): MetadataRoute.Manifest {
  const name = process.env.APP_NAME ?? "";
  return {
    name,
    short_name: name,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
