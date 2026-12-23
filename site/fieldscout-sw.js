// Only the read-only viewer is cached. API calls and the live app always use the network.
const cacheName = 'rem-fieldscout-view-v1';
const viewer = '/fieldscout-offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([viewer, '/fieldscout-cache.js'])));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const home = req.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname) && !url.searchParams.has('invite');
  if (!home && url.pathname !== '/fieldscout-cache.js') return;
  event.respondWith(fetch(req).catch(async error => {
    const cache = await caches.open(cacheName);
    const fallback = await cache.match(home ? viewer : '/fieldscout-cache.js');
    if (!fallback) throw error;
    return fallback;
  }));
});
