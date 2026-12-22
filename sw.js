/* ═══════════════════════════════════════════════════════════════
   sw.js — Le travailleur de service

   CE FICHIER EST ENGENDRÉ. Ne pas l'éditer : voir build/sw-modele.js.

   POURQUOI C'EST LA PIÈCE LA PLUS DANGEREUSE DU SITE

   Un travailleur de service s'installe dans le navigateur et y reste.
   Mal écrit, il sert une version périmée du site à des gens qui n'ont
   aucun moyen de s'en rendre compte — et qui ne peuvent pas le
   désinstaller. Un prix changé, une page retirée, un correctif
   urgent : rien ne leur parvient.

   Trois règles en découlent, et elles priment sur la vitesse.

   1. LES PAGES VIENNENT TOUJOURS DU RÉSEAU D'ABORD. Le cache ne sert
      qu'en repli, quand le réseau ne répond pas. Une famille qui
      consulte sa commande doit voir l'état réel, pas celui d'hier.

   2. CERTAINES ADRESSES NE SONT JAMAIS MISES EN CACHE. Les appels à
      l'API, la base, les consoles, et surtout les pages mémoriales :
      une famille qui retire la page d'un défunt doit la voir
      disparaître tout de suite, pas au prochain vidage de cache.

   3. UNE NOUVELLE VERSION PREND LA MAIN IMMÉDIATEMENT. « skipWaiting »
      et « clients.claim » : pas d'attente que tous les onglets se
      ferment. Le prix de cette franchise est qu'une page ouverte peut
      voir ses ressources changer sous elle ; c'est un moindre mal
      devant une version figée pendant des jours.

   CE QUI EST MIS EN CACHE

   Les ressources à empreinte (style.css?v=abc123) sont immuables par
   construction : leur adresse change quand leur contenu change. Elles
   peuvent donc être servies depuis le cache sans aucun risque, et
   c'est ce qui rend le site utilisable hors ligne.

   Les fichiers audio ne sont mis en cache qu'après avoir été écoutés,
   et le cache est plafonné : préchargé, le catalogue ferait quarante
   mégaoctets sur le forfait de quelqu'un qui voulait lire une page.
   ═══════════════════════════════════════════════════════════════ */

const VERSION = '692bb6c06c';
const COQUILLE = 'melodia-coquille-' + VERSION;
const ACTIFS   = 'melodia-actifs-'   + VERSION;
const SONS     = 'melodia-sons-'     + VERSION;
const SONS_MAX = 12;

/* La coquille : ce qu'il faut pour que le site s'ouvre sans réseau. */
const PRECHARGE = [
  "/",
  "/index",
  "/professionnels",
  "/offres",
  "/processus",
  "/demos",
  "/rites",
  "/contact",
  "/chanson-hommage",
  "/qr-code-memorial",
  "/musique-obseques",
  "/404",
  "/assets/img/icons/icon-48.png?v=08368217",
  "/assets/img/icons/icon-180.png?v=77f4ddbf",
  "/assets/css/style.min.css?v=63f9eb96",
  "/assets/img/intro-logo-360.webp?v=f1f2e4f6",
  "/assets/img/logo-melodia-160.webp?v=d5ed7d92",
  "/assets/img/tetes/carnet-760.webp?v=e7655134",
  "/assets/img/tetes/piano-760.webp?v=96686c07",
  "/assets/img/tetes/seuil-760.webp?v=4612fc73",
  "/assets/img/tetes/mains-1280.webp?v=51c9876b",
  "/assets/img/tetes/fenetre-760.webp?v=b04c5edf",
  "/assets/img/tetes/vinyles-760.webp?v=06e34a20",
  "/assets/img/tetes/partition-760.webp?v=db0c917e",
  "/assets/img/maxime-128.webp?v=59ad45f3",
  "/assets/img/hyper-engine-80.webp?v=0f6180f0",
  "/assets/js/content.js?v=40d65c2c",
  "/assets/js/main.js?v=f87bd1ca",
  "/assets/js/application.js?v=7f9b3448",
  "/assets/js/rappel.js?v=1840ff2c",
  "/assets/js/courrier.js?v=7feee7d2",
  "/assets/js/ornements.js?v=b37cef91",
  "/assets/js/motion.js?v=59d24715",
  "/assets/js/hero-film.js?v=6e0c662c",
  "/assets/js/catalogue.js?v=621fbb84",
  "/assets/js/vendor/motion-mini-14.12.min.js?v=c2bb143b",
  "/assets/js/recueil.js?v=8f46517e",
  "/assets/js/lumiere-3d.js?v=0bf7cd76",
  "/site.webmanifest",
  "/assets/img/icons/icon-192.png",
  "/assets/img/icons/icon-512.png"
];

/* Jamais de cache. Les consoles et l'espace des familles montrent des
   données qui changent ; les pages mémoriales peuvent être retirées
   d'un instant à l'autre par la famille. */
/* « /pour/ » et « /carte/ » s'ajoutent pour la même raison que
   « /a/ » : une carte de départ se remplit pendant plusieurs jours.
   Servie depuis le cache, elle montrerait à celle qui part les trois
   premiers messages et jamais les douze suivants — sans que personne
   ne comprenne pourquoi. */
/* « /a/ » et « /un-mot-pour-toi/ » rejoignent la liste : ce sont les
   mots d'adieu, qu'on peut retirer à tout moment. Un message effacé
   doit disparaître tout de suite, pas au prochain vidage de cache —
   exactement la raison pour laquelle les pages mémoriales y figurent
   déjà. Et le studio ne doit pas servir une version gardée de côté
   à quelqu'un qui vient déposer son mot. */
/* Les ressources de la console Pro, servies réseau d'abord (voir plus bas). */
const PRO = /^\/(?:assets\/js\/pro\/|assets\/css\/pro\.css|assets\/i18n\/|assets\/js\/vendor\/melodia[-_]pro|assets\/img\/pro\/|pro\.webmanifest)/;
const JAMAIS = /\/(api|rest|auth|pour|carte)\/|supabase\.co|\/m\/|\/a\/|un-mot-pour-toi|hommage\.html|dashboard-|espace\.html|compte\.html|\/espace(?:$|\?|\/)|\/compte(?:$|\?|\/)|config\.js/;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(COQUILLE);
    /* Un fichier absent ne doit pas faire échouer toute l'installation :
       sans ce filet, une seule adresse changée laisse l'application
       sans travailleur de service, et personne ne le voit. */
    await Promise.all(PRECHARGE.map((u) => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const noms = await caches.keys();
    await Promise.all(noms.map((n) => {
      if (n === COQUILLE || n === ACTIFS || n === SONS) return null;
      return caches.delete(n);   /* les versions précédentes s'en vont */
    }));
    await self.clients.claim();
  })());
});

/* Le cache des sons est plafonné : on évacue les plus anciens. */
async function bornerSons() {
  const c = await caches.open(SONS);
  const clefs = await c.keys();
  for (let i = 0; i < clefs.length - SONS_MAX; i++) await c.delete(clefs[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  /* On ne se mêle pas de ce qui vient d'ailleurs, hors polices. */
  if (url.origin !== location.origin && !/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) return;
  if (JAMAIS.test(url.pathname + url.search)) return;

  /* Les plans du hero se lisent en flux, souvent par morceaux (en-tête
     Range). Les mettre en cache prendrait cinquante mégaoctets sur le
     téléphone de quelqu'un qui n'a fait que passer, et une réponse 206
     ne se range pas dans le Cache API. On les laisse au navigateur.
     Les affiches, elles, sont petites : elles suivent le chemin commun. */
  if (/\/assets\/video\/hero\/.+\.(?:mp4|webm)$/i.test(url.pathname)) return;

  /* ─── Les pages : réseau d'abord, cache en repli ─── */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const rep = await fetch(req);
        const c = await caches.open(COQUILLE);
        c.put(req, rep.clone());
        return rep;
      } catch (err) {
        const c = await caches.open(COQUILLE);
        return (await c.match(req)) || (await c.match('/index.html')) ||
          new Response(
            '<!doctype html><html lang=fr><meta charset=utf-8>' +
            '<title>Hors ligne — Melodia Funèbre</title>' +
            '<style>body{background:#040407;color:#c4bba6;font-family:system-ui,sans-serif;' +
            'display:grid;place-items:center;min-height:100vh;margin:0;padding:2rem;text-align:center;line-height:1.7}' +
            'a{color:#c9a84c}</style>' +
            '<div><p style="font-size:1.2rem;color:#f2efe8">Vous êtes hors ligne.</p>' +
            '<p>Les pages déjà consultées restent disponibles.<br>' +
            'Reconnectez-vous pour le reste.</p>' +
            '<p><a href="/">Revenir à l\'accueil</a></p></div>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 });
      }
    })());
    return;
  }

  /* ─── Les sons : après écoute seulement, et plafonnés ─── */
  if (/\.(mp3|m4a|ogg|wav)$/i.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(SONS);
      const garde = await c.match(req);
      if (garde) return garde;
      const rep = await fetch(req);
      /* Une réponse partielle (206) ne se met pas en cache : c'est un
         morceau de fichier, pas le fichier. */
      if (rep.ok && rep.status === 200) { c.put(req, rep.clone()); bornerSons(); }
      return rep;
    })());
    return;
  }

  /* ─── La console Pro (/pro) : réseau d'abord ───
     Ses modules ES se chargent sans empreinte : un « import » ne porte pas
     de « ?v= ». Servis « cache d'abord » comme le reste, ils resteraient
     figés jusqu'au prochain changement de l'accueil — une correction de la
     console ne parviendrait pas à qui l'a déjà ouverte, c'est-à-dire
     exactement la panne que la règle 1 interdit. On sert donc le réseau,
     et la copie gardée seulement hors ligne. Les appels /api/pro restent
     dans JAMAIS : ni données de dossier ni réponse d'API en cache. */
  if (PRO.test(url.pathname) && !/[?&]v=/.test(url.search)) {
    e.respondWith((async () => {
      const c = await caches.open(ACTIFS);
      try {
        const rep = await fetch(req);
        if (rep.ok) c.put(req, rep.clone());
        return rep;
      } catch (err) {
        return (await c.match(req)) || Response.error();
      }
    })());
    return;
  }

  /* ─── Les ressources à empreinte : cache d'abord ───
     Leur adresse change quand leur contenu change : les servir depuis
     le cache ne peut pas donner une version périmée. */
  e.respondWith((async () => {
    const c = await caches.open(ACTIFS);
    const garde = await c.match(req);
    if (garde) return garde;
    try {
      const rep = await fetch(req);
      if (rep.ok) c.put(req, rep.clone());
      return rep;
    } catch (err) {
      return garde || Response.error();
    }
  })());
});

/* La page peut demander au nouveau travailleur de prendre la main tout
   de suite, plutôt qu'au prochain chargement. */
self.addEventListener('message', (e) => {
  if (e.data === 'prendre-la-main') self.skipWaiting();
});
