// sw.js - minimal Service Worker for caching core PWA assets
const CACHE_NAME = 'habit-app-cache-v1';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.json',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
  '/urge-surfer.js',
  '/passport-and-relapse.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // For navigation requests, serve index.html fallback from cache
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html').then(cached => cached || fetch(request).catch(() => caches.match('/index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cachedResponse => {
      if (cachedResponse) {
        // Background update
        event.waitUntil(fetch(request).then(resp => {
          if (resp && resp.status === 200) {
            caches.open(CACHE_NAME).then(cache => cache.put(request, resp.clone()));
          }
        }).catch(() => {}));
        return cachedResponse;
      }
      return fetch(request).then(networkResp => {
        if (!networkResp || networkResp.status !== 200) return networkResp;
        const cloned = networkResp.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, cloned));
        return networkResp;
      }).catch(() => {
        // Fallback for images
        if (request.destination === 'image') {
          return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="100%" height="100%" fill="#0f172a"/></svg>', { headers: { 'Content-Type': 'image/svg+xml' } });
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      });
    })
  );
});