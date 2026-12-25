// Super Party Trivia - Service Worker
// Estrategia: network-first para archivos propios; Firebase / Google nunca se cachea.
const CACHE_NAME = 'super-party-trivia-v3';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './questions.js',
  './party.js',
  './app.js',
  './manifest.json',
  './icon.svg'
];

const NEVER_CACHE_HOSTS = ['firebase', 'firebaseio.com', 'googleapis.com', 'gstatic.com', 'firebaseapp.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (NEVER_CACHE_HOSTS.some((h) => url.hostname.includes(h))) {
    return; // never-cache: Firebase SDK, Auth, Realtime Database y Google Fonts van directo a la red
  }
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok && (url.origin === self.location.origin || url.hostname.includes('jsdelivr.net'))) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html')))
  );
});
