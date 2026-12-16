/* Questionnaire famille — service worker de la version web (portée /q/).
   But unique : que la page se rouvre sans réseau, les réponses étant déjà
   gardées sur l'appareil. Réseau d'abord, copie locale en secours.
   Jamais l'API, jamais une autre origine. Absent des applis natives. */
const VERSION = 'mf-q-1';
const COQUILLE = [
  './', 'index.html', 'app.css?v=2', 'app.mjs?v=2', 'schema.mjs?v=2', 'manifest.webmanifest',
  'assets/aube.webp', 'assets/lockup.webp', 'assets/monogramme.webp', 'assets/icone-192.png',
  'assets/jost-normal-latin-b58a58.woff2', 'assets/jost-normal-latin-ext-1bb29f.woff2',
  'assets/cormorant-garamond-normal-latin-abcaa8.woff2', 'assets/cormorant-garamond-normal-latin-ext-26a769.woff2',
  'assets/cormorant-garamond-italic-latin-4db21d.woff2', 'assets/cormorant-garamond-italic-latin-ext-f3bda5.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k.startsWith('mf-q-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const portee = new URL(self.registration.scope);
  if (url.origin !== portee.origin || !url.pathname.startsWith(portee.pathname)) return;
  const page = req.mode === 'navigate';
  e.respondWith((async () => {
    try {
      const r = await fetch(req, { cache: 'no-store' });
      // La page est rangée sans son adresse : un code éventuel n'est jamais mis en cache.
      if (r.ok && !page) (await caches.open(VERSION)).put(req, r.clone());
      else if (r.ok && page) (await caches.open(VERSION)).put(new URL('index.html', portee).href, r.clone());
      return r;
    } catch (err) {
      const c = await caches.open(VERSION);
      const copie = page ? await c.match(new URL('index.html', portee).href) : await c.match(req);
      if (copie) return copie;
      throw err;
    }
  })());
});
