// Offline support: serve the app shell from cache, refresh it in the background.
const VERSION = 'ft-v10';
// The voice model and its runtime are big and rarely change, so they live in their own cache that survives app updates.
// Rename BIG when either file changes.
const BIG = 'ft-voice-1';
const SHELL = ['/', '/app.css', '/app.js', '/store.js', '/voice.js', '/fsrs.js', '/crossword.js', '/speaker.js', '/manifest.webmanifest', '/starter.json',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== BIG).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/models/') || url.pathname.startsWith('/vendor/')) {
    e.respondWith(caches.open(BIG).then(async cache => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(key, { ignoreSearch: true });
    const net = fetch(e.request).then(res => {
      if (res.ok && !res.redirected) cache.put(key, res.clone());
      return res;
    }).catch(() => hit || Response.error());
    return hit || net;
  }));
});
