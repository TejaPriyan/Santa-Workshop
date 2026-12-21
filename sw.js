const CACHE_NAME = 'voxel-workshop-v4';
const CORE_ASSETS = [
  './',
  './index.html',
  './about.html',
  './manifest.json',
  './css/ui.css',
  './js/main.js',
  './js/utils.js',
  './js/renderer.js',
  './js/particles.js',
  './js/sky.js',
  './js/world.js',
  './js/workshop.js',
  './js/machines.js',
  './js/production.js',
  './js/elves.js',
  './js/sleigh.js',
  './js/train.js',
  './js/incidents.js',
  './js/camera.js',
  './js/audio.js',
  './js/weather.js',
  './js/ui.js',
];

const OPTIONAL_ASSETS = [
  './assets/og-preview.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled([...CORE_ASSETS, ...OPTIONAL_ASSETS].map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Network-first for same-origin static files so live edits reflect immediately.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
