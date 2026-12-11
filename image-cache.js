// Increment the version when replacing an existing sprite at the same URL.
const cachePrefix = "podarka-net-images-";
const cacheName = cachePrefix + "v1";
const assetDirectory = new URL("assets/", self.registration.scope);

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

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.destination !== "image" ||
      !request.url.startsWith(assetDirectory.href) || !new URL(request.url).pathname.endsWith(".png")) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    const saved = await cache?.match(request).catch(() => null);
    if (saved) return saved;
    const response = await fetch(request, { cache: "reload" });
    if (response.ok && cache) await cache.put(request, response.clone()).catch(() => {});
    return response;
  })());
});
