/**
 * FitGate service worker: makes the site installable as an app (PWA) and shows a friendly
 * offline page instead of the browser's error when there is no connection.
 *
 * Deliberately small and safe:
 * - Pages (navigations) always go to the network first, so members and staff always see live
 *   data: memberships, check-ins and payments are never served from a cache.
 * - Only when the network fails does it answer with the offline page it stored at install.
 * - Everything else (scripts, CSS, images, the API) is not touched here at all; the browser and
 *   the server's own cache headers handle it, so a deploy still reaches everyone at once.
 * Bump VERSION when offline.html or offline.css change, so the stored copies are replaced.
 */
const VERSION = 'fitgate-offline-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/css/offline.css', '/images/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // The offline page's own files: answer from the stored copy (they only matter offline).
  const url = new URL(request.url);
  if (url.origin === self.location.origin && PRECACHE.includes(url.pathname) && url.pathname !== OFFLINE_URL) {
    event.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(request)));
    return;
  }

  // Page loads: network first; the offline page only when the network fails.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
  }
});
