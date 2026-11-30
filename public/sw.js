// Darz service worker: keeps the app shell on the phone so it opens like an app, even with no network.
// Listening still needs internet (the browser's speech recognition runs online); the app says so and offers typing.
const CACHE = 'darz-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL);
    // Also keep the script and styles the page names, so the very first visit is enough to open offline.
    try {
      const html = await (await fetch('/', { cache: 'no-store' })).text();
      const files = Array.from(new Set(html.match(/\/assets\/[^"']+/g) || []));
      await c.addAll(files);
    } catch { /* they are saved on the next visit instead */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: fresh from the network when there is one, the saved copy when there is not.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/', copy));
        return res;
      }).catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  // Built files have a hash in their name, so a saved copy is always the right one.
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});
