/* Service worker: caché "cache-first" sólo para las imágenes de cartas. */
const CACHE = 'binder30-img-v1';
const IMAGE_HOSTS = new Set([
  'images.scrydex.com',
  'images.pokemontcg.io',
  'assets.tcgdex.net',
  'images.pokemoncard.io',
]);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('binder30-img-') && k !== CACHE).map((k) => caches.delete(k))))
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
  if (!IMAGE_HOSTS.has(url.hostname)) return; // todo lo demás va directo a la red
  event.respondWith(cacheFirst(req));
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  try {
    // Pedimos en modo CORS para guardar una respuesta legible (no "opaca", que ocupa mucha cuota).
    const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
    if (res.ok) cache.put(req.url, res.clone());
    return res;
  } catch {
    return fetch(req); // sin CORS: que lo resuelva el navegador
  }
}
