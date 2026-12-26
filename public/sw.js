const CACHE_NAME = "sanjay-shell-v3";
const TILE_CACHE_NAME = "sanjay-tiles-v1";
const MAX_CACHED_TILES = 120;
const APP_SHELL_ROUTES = ["/", "/field", "/hospital", "/family", "/tag", "/health", "/manifest.json"];

async function trimTileCache() {
  try {
    const cache = await caches.open(TILE_CACHE_NAME);
    const keys = await cache.keys();
    if (keys.length > MAX_CACHED_TILES) {
      await Promise.all(keys.slice(0, keys.length - MAX_CACHED_TILES).map((k) => cache.delete(k)));
    }
  } catch {
    // ignore quota errors
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        APP_SHELL_ROUTES.map(async (url) => {
          try {
            await cache.add(url);
          } catch {
            // Skip routes that fail to pre-cache during offline or dev builds.
          }
        })
      );
      await self.skipWaiting();
    })
  );
});

function offlineResponse() {
  return new Response("Offline", {
    status: 503,
    headers: { "Content-Type": "text/plain" },
  });
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== TILE_CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })
  );
});

function isStaticAsset(pathname) {
  if (pathname.startsWith("/_next/static/") || pathname.startsWith("/images/")) {
    return true;
  }
  return /\.(?:js|css|svg|png|jpe?g|webp|woff2?|ico|json)$/i.test(pathname);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Stale-while-revalidate caching for CartoDB map tiles (keeps Kanpur 3D map usable offline once visited!)
  const isMapTile =
    url.hostname.endsWith("basemaps.cartocdn.com") ||
    url.hostname.endsWith("cartocdn.com");
  if (isMapTile) {
    event.respondWith(
      caches.open(TILE_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              void cache.put(request, res.clone()).then(trimTileCache);
            }
            return res;
          })
          .catch(() => cached || offlineResponse());
        return cached || (await networkPromise) || offlineResponse();
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Never cache clinical, AI, voice, vision, or agent API calls.
  if (
    url.pathname.startsWith("/api/voice") ||
    url.pathname.startsWith("/api/vision") ||
    url.pathname.startsWith("/api/agent") ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  // Cache-first for static chunks and assets.
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(async () => (await caches.match(request)) || offlineResponse());
      })
    );
    return;
  }

  // Network-first for HTML routes and other same-origin GET requests.
  const isHtmlNav =
    request.mode === "navigate" ||
    (request.headers.get("accept") || "").includes("text/html");

  if (isHtmlNav) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const shell = await caches.match("/");
          if (shell) return shell;
          return offlineResponse();
        })
    );
  }
});
