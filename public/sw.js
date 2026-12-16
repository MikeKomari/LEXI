/*
 * LEXI service worker (TSD D-041): lets the app open with no internet.
 * Words already live in IndexedDB; this keeps the app's own files too.
 *
 * - Pages: network first, so an online launch always gets the latest
 *   deployment. If the network fails or takes longer than NETWORK_WAIT_MS,
 *   the saved copy is shown and the fresh one still replaces it when it lands.
 * - /_next/static/: cache first. These files have content hashes in their
 *   names, so a cached one is never stale.
 * - Other same-origin files (word packs, icons, manifest): cached copy at
 *   once, refreshed in the background.
 * - /api/ (sign-in, sync) and anything not GET: never touched.
 *
 * Changing this file is what replaces the worker, so bump VERSION with it.
 */
const VERSION = "v1";
const PAGES = `lexi-pages-${VERSION}`;
const STATIC = `lexi-static-${VERSION}`;
const FILES = `lexi-files-${VERSION}`;
const CURRENT = [PAGES, STATIC, FILES];

const SHELL = ["/", "/inbox", "/enrich", "/vocabulary", "/relationships", "/review", "/lists", "/transfer", "/guide"];
const NETWORK_WAIT_MS = 3500;
const STATIC_LIMIT = 600;
// Saving every page again after a deploy costs a few requests, so at most this often.
const REFRESH_EVERY_MS = 12 * 60 * 60 * 1000;
const REFRESH_MARK = "/__lexi_shell_saved_at";

const ASSET_PATTERN = /\/_next\/static\/[^"'\s)<>\\]+/g;

async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  // Oldest first: the Cache API keeps insertion order.
  for (const request of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(request);
}

/** Saves every page and the files its HTML points at, so any screen opens offline. */
async function saveShell() {
  const pages = await caches.open(PAGES);
  const assets = await caches.open(STATIC);
  const wanted = new Set();
  await Promise.all(
    SHELL.map(async (path) => {
      try {
        const response = await fetch(path, { cache: "no-cache" });
        if (!response.ok) return;
        const html = await response.clone().text();
        await pages.put(path, response);
        for (const match of html.matchAll(ASSET_PATTERN)) wanted.add(match[0]);
      } catch {
        // Offline or a failed page: keep what is saved already.
      }
    }),
  );
  await Promise.all(
    [...wanted].map(async (path) => {
      if (await assets.match(path)) return;
      try {
        const response = await fetch(path);
        if (response.ok) await assets.put(path, response);
      } catch {
        // Fetched on demand later.
      }
    }),
  );
  await pages.put(REFRESH_MARK, new Response(String(Date.now())));
  await trim(STATIC, STATIC_LIMIT);
}

async function refreshShellIfStale() {
  const pages = await caches.open(PAGES);
  const mark = await pages.match(REFRESH_MARK);
  const savedAt = mark ? Number(await mark.text()) : 0;
  if (Date.now() - savedAt > REFRESH_EVERY_MS) await saveShell();
}

self.addEventListener("install", (event) => {
  event.waitUntil(saveShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("lexi-") && !CURRENT.includes(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// The page asks once per launch; the worker decides whether it is due.
self.addEventListener("message", (event) => {
  if (event.data === "refresh-shell") event.waitUntil(refreshShellIfStale());
});

async function pageFirstFromNetwork(event) {
  const cache = await caches.open(PAGES);
  const url = new URL(event.request.url);
  const network = fetch(event.request).then(async (response) => {
    if (response.ok && response.type === "basic") await cache.put(url.pathname, response.clone());
    return response;
  });
  // A late network answer still updates the saved copy.
  event.waitUntil(network.catch(() => undefined));

  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_WAIT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
  } catch {
    // Fall through to the saved copy.
  }
  const saved = await cache.match(url.pathname);
  if (saved) return saved;
  // Nothing saved for this path: wait for the network after all, or fail as the browser would.
  return network.catch(
    () =>
      new Response("<!doctype html><meta charset=utf-8><title>LEXI</title><p>You are offline and this page has not been saved yet. Open LEXI once while online.</p>", {
        status: 503,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
  );
}

async function staticFirstFromCache(request) {
  const cache = await caches.open(STATIC);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function savedThenRefresh(event) {
  const cache = await caches.open(FILES);
  const saved = await cache.match(event.request);
  const network = fetch(event.request).then(async (response) => {
    if (response.ok && response.type === "basic") await cache.put(event.request, response.clone());
    return response;
  });
  if (saved) {
    event.waitUntil(network.catch(() => undefined));
    return saved;
  }
  return network;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(pageFirstFromNetwork(event));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staticFirstFromCache(request));
    return;
  }
  // Router data requests change with every deployment; when they fail offline,
  // Next.js falls back to a full page load, which the page handler above serves.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc") || url.pathname.startsWith("/_next/")) return;
  event.respondWith(savedThenRefresh(event));
});
