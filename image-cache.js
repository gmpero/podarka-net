import { CONFIG } from "./game.config.js";

// Increment the version when moving images or replacing them at the same URL.
const cachePrefix = CONFIG.cache.PREFIX;
const cacheName = cachePrefix + CONFIG.cache.VERSION;
const assetDirectory = new URL("assets/images/", self.registration.scope);

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

const pendingImages = new Map();

async function loadImage(request) {
  const cache = await caches.open(cacheName).catch(() => null);
  const saved = await cache?.match(request).catch(() => null);
  if (saved) return saved;
  // HTML and CSS can fetch an image before clients.claim(). Revalidate
  // that HTTP entry so unchanged bytes are reused even after a version bump.
  const response = await fetch(request, { cache: "no-cache" });
  if (response.ok && cache) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.destination !== "image" ||
      !request.url.startsWith(assetDirectory.href) || !/\.(png|webp)$/.test(new URL(request.url).pathname)) return;
  // Share only identical image requests. Each consumer needs its own body.
  const key = JSON.stringify([request.url, request.mode, request.credentials, [...(request.headers ?? [])]]);
  let pending = pendingImages.get(key);
  if (!pending) {
    pending = loadImage(request).finally(() => pendingImages.delete(key));
    pendingImages.set(key, pending);
  }
  event.respondWith(pending.then(response => response.clone()));
});
