/*
 * Service worker de l'application.
 * - Notifications push : affiche la notification reçue, ouvre l'appli au toucher.
 * - Lecture hors connexion : les pages principales déjà ouvertes restent lisibles.
 *   Jamais les papiers, les liens reçus, l'administration ni les réponses du serveur aux actions.
 * - Vidé à la déconnexion (message « vider »).
 * Aucun texte affiché n'est écrit ici : il vient de la notification ou des pages enregistrées.
 */
const VERSION = "v1";
const PAGES = `pages-${VERSION}`;
const STATIQUE = `statique-${VERSION}`;
const HORS_LIGNE = "/hors-ligne";
const LECTURE = ["/", "/planning", "/enfants", "/argent", "/aide", "/famille"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.add(new Request(HORS_LIGNE, { credentials: "same-origin" })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== PAGES && k !== STATIQUE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function enregistrable(rep) {
  return rep && rep.ok && !rep.redirected && rep.type === "basic";
}

async function pageReseauPuisCache(req, url) {
  const cache = await caches.open(PAGES);
  try {
    const rep = await fetch(req);
    if (enregistrable(rep)) {
      await cache.put(url.pathname + url.search, rep.clone());
      await cache.put(url.pathname, rep.clone());
    }
    return rep;
  } catch {
    const enregistree = (await cache.match(url.pathname + url.search)) || (await cache.match(url.pathname));
    if (!enregistree) return (await cache.match(HORS_LIGNE)) || Response.error();
    // Marque la page : le bandeau « hors connexion » s'affiche même sans JavaScript.
    const html = (await enregistree.text()).replace("<html", '<html data-hors-ligne=""');
    return new Response(html, { status: 200, headers: enregistree.headers });
  }
}

async function statiqueCacheDabord(req) {
  const cache = await caches.open(STATIQUE);
  const deja = await cache.match(req);
  if (deja) return deja;
  const rep = await fetch(req);
  if (enregistrable(rep)) await cache.put(req, rep.clone());
  return rep;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/brand/")) {
    event.respondWith(statiqueCacheDabord(req));
    return;
  }
  if (req.mode !== "navigate") return;
  if (LECTURE.includes(url.pathname)) {
    event.respondWith(pageReseauPuisCache(req, url));
    return;
  }
  event.respondWith(
    fetch(req).catch(async () => (await caches.match(HORS_LIGNE)) || Response.error()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "vider") {
    event.waitUntil(caches.delete(PAGES).then(() => caches.open(PAGES)).then((c) => c.add(HORS_LIGNE)).catch(() => undefined));
  }
});

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  if (!d.titre) return;
  event.waitUntil(
    self.registration.showNotification(d.titre, {
      body: d.texte || "",
      tag: d.tag || undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: typeof d.url === "string" && d.url.startsWith("/") && !d.url.startsWith("//") ? d.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const cible = new URL(event.notification.data?.url || "/", self.location.origin);
  if (cible.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
      for (const f of fenetres) {
        if ("focus" in f) {
          f.navigate(cible.href);
          return f.focus();
        }
      }
      return self.clients.openWindow(cible.href);
    }),
  );
});
