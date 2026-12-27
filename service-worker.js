// ============================================================
// service-worker.js — Service Worker
// Sits between the app and the network. Serves cached files first.
// ============================================================

// Bump this string whenever you change ANY cached file.
// The browser compares service-worker.js byte-for-byte; a changed file triggers
// a new install, and the old cache gets deleted in activate.
const CACHE_NAME = 'finance-tracker-v8';

// The exact list of files to store on install.
// Every path is relative to service-worker.js's location (the project root).
const APP_SHELL = [
  './',
  './manifest.json',
  './css/styles.css',
  './js/database.js',
  './js/app.js',
  './icons/ashmoon-logo.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  ];
// ---------- 1. INSTALL ----------
// Fires once when this version of the SW is first registered.
// We download every file in APP_SHELL into the cache before finishing.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  // Don't wait for old tabs to close — activate this new SW immediately.
  self.skipWaiting();
});

// ---------- 2. ACTIVATE ----------
// Fires after install. Clean up caches from older versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim()) // take control of open pages now
  );
});

// ---------- 3. FETCH ----------
// Fires on EVERY request the app makes.
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only handle GET requests. POST/PUT/etc go straight to the network.
  if (req.method !== 'GET') return;

  // Only handle same-origin requests (our own files).
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests (typing the URL, opening from home screen)
  // always resolve to index.html so the app opens even offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./').then((cached) => cached || fetch(req))
    );
    return;
  }

  // Everything else: cache-first, then network, then cache the result.
  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;

      try {
        const response = await fetch(req);
        // Clone before caching — the body can only be read once.
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, response.clone());
        return response;
      } catch {
        // Network failed and nothing cached.
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }
    })()
  );
});