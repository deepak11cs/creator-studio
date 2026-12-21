const CACHE_NAME = "creator-studio-static-v40";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./terms.html",
  "./styles.css",
  "./app.js",
  "./ads.js",
  "./charts.js",
  "./db.js",
  "./metrics.js",
  "./oauth.js",
  "./publishers.js",
  "./reach.js",
  "./analyzer.js",
  "./speech-utils.js",
  "./ai-worker.js",
  "./oauth-callback.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          SHELL_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: "no-store" })).then((res) => {
              if (res.ok) return cache.put(asset, res);
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache version.json so installed apps always detect new deployments
  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(fetch(new Request(req, { cache: "no-store" })));
    return;
  }

  // Cache-first for static PNG icons
  if (url.pathname.includes("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, clone));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Revalidate with server first so installed web-mode PWAs always pick up fresh releases
  event.respondWith(
    fetch(new Request(req, { cache: "no-cache" }))
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});
