/* ─────────────────────────────────────────────
   WakeStop — sw.js  (Service Worker)
   Handles offline caching & background notifications
───────────────────────────────────────────── */

const CACHE_NAME = 'wakestop-v1';

const PRECACHE = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  'https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@400;700;800&display=swap',
];

// ── Install: pre-cache all app shell assets ───
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      // Cache what we can; ignore failures for external resources
      return Promise.allSettled(
        PRECACHE.map(url => cache.add(url).catch(() => {}))
      );
    }).then(() => self.skipWaiting())
  );
});

// ── Activate: clean up old caches ────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: cache-first for app shell ─────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and Nominatim API calls (always want fresh geocode results)
  if (request.method !== 'GET' || url.hostname === 'nominatim.openstreetmap.org') {
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;

      return fetch(request).then(response => {
        // Cache successful responses for same-origin and Google Fonts
        if (
          response.ok &&
          (url.origin === self.location.origin ||
           url.hostname.includes('fonts.gstatic.com') ||
           url.hostname.includes('fonts.googleapis.com'))
        ) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return response;
      }).catch(() => {
        // Offline fallback for navigation requests
        if (request.mode === 'navigate') {
          return caches.match('/index.html');
        }
      });
    })
  );
});

// ── Push notifications (future extension) ────
self.addEventListener('push', event => {
  if (!event.data) return;
  const data = event.data.json();
  event.waitUntil(
    self.registration.showNotification(data.title || 'WakeStop Alert', {
      body:             data.body  || 'You are near your destination!',
      icon:             '/icons/icon-192.png',
      badge:            '/icons/icon-192.png',
      tag:              'wakestop-alert',
      requireInteraction: true,
      vibrate:          [500, 200, 500, 200, 1000],
    })
  );
});

// ── Notification click: focus app ─────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow('/');
    })
  );
});
