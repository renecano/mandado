// Copia de la app en el teléfono para abrir sin señal. scripts/build-pwa.ts pone versión y archivos.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const OCR = 'ocr';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // Sin skipWaiting: una app abierta sigue con sus archivos; la nueva entra al cerrarla.
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== VERSION && k !== OCR).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Siempre la copia: abre igual de rápido con mala señal. La versión nueva entra al reabrir.
    event.respondWith(caches.match('/').then((hit) => hit || fetch(request)));
    return;
  }
  if (url.pathname.startsWith('/ocr/')) {
    event.respondWith(
      caches.open(OCR).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }
  const path = decodeURIComponent(url.pathname);
  if (FILES.includes(path))
    event.respondWith(caches.match(path).then((hit) => hit || fetch(request)));
});
