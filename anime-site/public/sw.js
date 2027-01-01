/* MUSASHI ANIME — service worker v4: app shell + offline page, network-first, API bypass */
const CACHE = 'musashi-anime-v9-3.15.1';
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, ''); // '/anime' داخل البوت
const SHELL = ['/', '/index.html', '/offline.html', '/offline.css', '/offline.js', '/styles.css?v=3.15.1', '/app.js?v=3.15.1', '/forum.css?v=3.15.1', '/forum.js?v=3.15.1', '/logo.webp?v=3.15.1', '/manifest.webmanifest'].map(x => BASE + x);
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.startsWith(BASE + '/api/')) return;
  if (u.origin !== location.origin) return; // covers/fonts: let browser HTTP cache handle
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return r;
    }).catch(async () => {
      const hit = await caches.match(e.request);
      if (hit) return hit;
      if (e.request.mode === 'navigate') {
        return (await caches.match(BASE + '/index.html')) || caches.match(BASE + '/offline.html');
      }
      return caches.match(BASE + '/offline.html');
    })
  );
});
