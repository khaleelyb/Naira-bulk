// Minimal service worker: enables PWA installability without caching app data.
// Network requests are left untouched so updates are picked up immediately.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {});
