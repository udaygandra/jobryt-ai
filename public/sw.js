const CACHE_NAME = 'jobryt-pwa-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/css/style.css',
  '/css/theme.css',
  '/css/components.css',
  '/js/utils.js',
  '/js/navigation.js',
  '/js/status.js',
  '/js/profile.js',
  '/js/settings.js',
  '/js/opportunities.js',
  '/js/applied.js',
  '/js/custom-tailor.js',
  '/js/guide.js',
  '/js/app.js'
];

const OFFLINE_CACHEABLE_API_PREFIXES = [
  '/api/jobs/pending',
  '/api/jobs/applied',
  '/api/jobs/rejected'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => { }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept live scan / pipeline streams
  if (url.pathname.startsWith('/api/pipeline')) return;

  // Read-only APIs: Network-First with Offline Cache Fallback
  if (OFFLINE_CACHEABLE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => { });
          }
          return res;
        })
        .catch(() => caches.match(request).then((cached) => cached || new Response(JSON.stringify({ offline: true, error: 'Offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })))
    );
    return;
  }

  // Other API GET requests: network-only
  if (url.pathname.startsWith('/api/')) return;

  // App shell & static assets: Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => { });
        }
        return res;
      }).catch(() => cached);

      return cached || networkFetch;
    })
  );
});
