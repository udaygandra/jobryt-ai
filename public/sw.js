const CACHE_NAME = 'jobryt-pwa-v2-__ASSET_BUILD_HASH__';
const SHELL_ASSETS = [
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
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

  // HTML App Shell, JS, and CSS: ALWAYS Network-First with Offline Cache Fallback
  // Prevents stale/poisoned JS bundles from ever trapping normal (F5) reloads.
  const isCodeOrShell = request.mode === 'navigate' ||
    url.pathname === '/' ||
    /\.(?:html|js|css)$/i.test(url.pathname);

  if (isCodeOrShell) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => { });
          }
          return res;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }).then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Immutable icons & static media: Stale-While-Revalidate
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

// Phase 217: Focus Jobryt and jump to #find-jobs when user taps a scan completion notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/#find-jobs';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
