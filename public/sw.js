const CACHE_VERSION = "campusrecovery-pwa-v9";
const APP_SHELL_ASSETS = [
  "/",
  "/index.html",
  "/install.html",
  "/login.html",
  "/dashboard.html",
  "/lost.html",
  "/found.html",
  "/my-reports.html",
  "/search.html",
  "/report.html",
  "/profile.html",
  "/offline.html",
  "/style.css",
  "/script.js",
  "/manifest.webmanifest",
  "/icon.svg",
  "/pwa-192x192.png",
  "/pwa-512x512.png",
  "/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      return Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept auth, notifications, or QR download responses in SW
  if (
    url.pathname.startsWith("/api/auth/") ||
    url.pathname.startsWith("/api/notifications") ||
    url.pathname === "/api/public/install-qr"
  ) {
    return;
  }

  // Network-first for API data with offline cached fallback
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then(
            (cached) =>
              cached ||
              new Response(
                JSON.stringify({
                  success: false,
                  offline: true,
                  message: "You are offline. Reconnect to sync live campus data.",
                }),
                {
                  status: 503,
                  headers: { "Content-Type": "application/json" },
                }
              )
          )
        )
    );
    return;
  }

  // Navigation requests & core code assets (HTML, JS, CSS): network-first when online
  const isCodeOrHtml =
    req.mode === "navigate" ||
    (req.headers.get("accept") || "").includes("text/html") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css");

  if (isCodeOrHtml) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match("/offline.html"))
        )
    );
    return;
  }

  // Static images/icons/manifest: stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
