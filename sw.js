const CACHE = 'litsen-shell-v27';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(['/', '/app.js', '/manifest.webmanifest?v=23',  '/litsen-mint-192.png', '/litsen-mint-512.png', '/litsen-mint-maskable.png', '/litsen-mint-touch.png'])
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('litsen-shell-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !['/', '/app.js', '/manifest.webmanifest',  '/litsen-mint-192.png', '/litsen-mint-512.png', '/litsen-mint-maskable.png', '/litsen-mint-touch.png'].includes(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});








