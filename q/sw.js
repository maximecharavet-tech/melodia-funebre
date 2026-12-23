/* Questionnaire famille — service worker de la version web (portée /q/).
   La page est servie sous /q/f (réécrite vers index.html, sans redirection) :
   /q/ et /q/index.html redirigent vers /q, hors portée, et une réponse
   redirigée ne peut pas servir une navigation.
   But unique : que la page se rouvre sans réseau, les réponses étant déjà
   gardées sur l'appareil. Réseau d'abord, copie locale en secours.
   Jamais l'API, jamais une autre origine. Absent des applis natives. */
const VERSION = 'mf-q-4';
const COQUILLE = [
  'f', 'app.css?v=2', 'app.mjs?v=2', 'schema.mjs?v=2', 'manifest.webmanifest',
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
  const cle = page ? new URL('f', portee).href : req;
  e.respondWith((async () => {
    let r;
    try {
      r = await fetch(req, { cache: 'no-store' });
    } catch (err) {
      const c = await caches.open(VERSION);
      const copie = await c.match(cle);
      if (copie) return copie;
      throw err;
    }
    // La page est rangée sans son adresse : un code éventuel n'est jamais mis en cache.
    // Rangement sans attendre ni casser la réponse (quota plein, réponse partielle).
    if (r.ok && r.status === 200 && !r.redirected) {
      const copie = r.clone();
      e.waitUntil(caches.open(VERSION).then((c) => c.put(cle, copie)).catch(() => {}));
    }
    return r;
  })());
});
