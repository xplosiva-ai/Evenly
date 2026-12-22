// Network first so friends always get the latest version; the saved copy takes over when offline or slow.
const CACHE = 'evenly-v1';
const FILES = ['./', 'styles.css', 'app.js', 'logic.js', 'icons.js', 'manifest.webmanifest',
  'fonts/anek-latin.woff2', 'fonts/anek-rupee.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // github.io hosts share one origin between projects, so only this app's own old caches are removed.
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('evenly-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (saved && request.url.endsWith('.woff2')) return saved;
    const live = fetch(request).then((r) => { if (r.ok) cache.put(key, r.clone()); return r; });
    if (!saved) return live;
    live.catch(() => {});
    return Promise.race([live.catch(() => saved), new Promise((ok) => setTimeout(ok, 2500, saved))]);
  })());
});
