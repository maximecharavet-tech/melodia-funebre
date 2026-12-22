/* ═══════════════════════════════════════════════════════════════
   MELODIA — Couche de contenu
   Le site est servi en HTML statique (bon pour le référencement).
   Ce module vient ensuite appliquer par-dessus le contenu éditable
   depuis la console : démos, offres, témoignages, questions,
   coordonnées. Si le fichier est absent ou illisible, le HTML d'origine
   reste affiché — rien ne casse jamais.

   Priorité de lecture :
     1. brouillon local (aperçu du propriétaire, cet appareil seulement)
     2. le contenu publié depuis la console, dans la base
     3. assets/data/content.json (la version livrée avec le site)

   Le fichier est lu en premier parce qu'il est servi par le réseau de
   diffusion et arrive en quelques millisecondes ; la base est
   interrogée en parallèle et ne repeint la page que si elle détient
   quelque chose de plus récent. Le site ne dépend donc jamais d'un
   aller-retour vers la base pour s'afficher.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* Chemin absolu : la page d'écoute est servie à « /ecouter/<titre> »
     et la page mémorielle à « /m/<jeton> ». Un chemin relatif y
     cherchait « /ecouter/assets/data/content.json », qui n'existe pas. */
  var FICHIER = '/assets/data/content.json';
  var CLE_BROUILLON = 'melodia_content_draft';
  var CLE_APERCU = 'melodia_content_preview';

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  var visibles = function (l) { return (l || []).filter(function (x) { return x.visible !== false; }); };

  var contenu = null;

  /* ─── Chargement ─── */
  function chargerBrouillon() {
    /* L'aperçu n'est actif que si le propriétaire l'a demandé depuis la console */
    try {
      if (sessionStorage.getItem(CLE_APERCU) !== '1') return null;
      var brut = localStorage.getItem(CLE_BROUILLON);
      return brut ? JSON.parse(brut) : null;
    } catch (e) { return null; }
  }

  /* ─── Le contenu publié depuis la console ───
     Lecture anonyme : la règle de la base autorise tout le monde à
     lire cette ligne, personne d'autre que le fondateur à l'écrire. */
  async function chargerPublie() {
    var C = window.MELODIA_CONFIG || {};
    if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) return null;
    try {
      var r = await fetch(
        C.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/site_contenu?id=eq.courant&select=contenu,version',
        { headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + C.SUPABASE_ANON_KEY },
          cache: 'no-store' });
      if (!r.ok) return null;
      var l = await r.json();
      return (l && l[0] && l[0].contenu) || null;
    } catch (e) { return null; }
  }

  var pret = (async function () {
    var local = chargerBrouillon();
    if (local) { contenu = local; contenu.__apercu = true; return contenu; }

    /* Le fichier d'abord : il arrive du réseau de diffusion, la page
       s'affiche sans attendre la base. */
    try {
      var r = await fetch(FICHIER, { cache: 'no-cache' });
      if (r.ok) contenu = await r.json();
    } catch (e) { /* hors ligne : le HTML d'origine suffit */ }

    /* Puis la base, en second temps. Si elle porte une version plus
       récente que le fichier livré, on repeint par-dessus. */
    chargerPublie().then(function (publie) {
      if (!publie) return;
      var vFichier = (contenu && contenu.version) || 0;
      var vPublie = publie.version || 0;
      if (contenu && vPublie <= vFichier) return;
      contenu = publie;
      /* appliquer() est déclarée plus bas : une déclaration de fonction
         est hissée, et cet appel est de toute façon différé. */
      appliquer(contenu);
    });

    return contenu;
  })();

  /* ─── Applications ─── */

  function appliquerDemos(c) {
    if (!c.demos) return;
    /* La page dit quel registre elle montre : ses fiches rendues au
       serveur portent leur catégorie (« hommage », « vivant »…). Sans ce
       filtre, l'accueil et /demos remontaient le message de son vivant
       parmi les hommages (21 au lieu de 20), et /de-son-vivant
       recevait tout le catalogue des hommages. */
    var registres = { hommage: false };
    try {
      var bloc = document.getElementById('oeuvres-data');
      var deja = bloc ? JSON.parse(bloc.textContent) || [] : [];
      if (deja.length) {
        registres = {};
        deja.forEach(function (o) { registres[(o && o.categorie) || 'hommage'] = true; });
      } else { registres = { hommage: true }; }
    } catch (e) { registres = { hommage: true }; }
    var actives = visibles(c.demos).filter(function (d) {
      return d && d.audio && registres[d.categorie || 'hommage'];
    });
    if (!actives.length) return;

    /* Le catalogue des réalisations : c'est lui qui affiche les fiches
       et gère l'écoute. Une musique ajoutée depuis la console arrive
       ici, et le catalogue se remonte autour d'elle. */
    window.MELODIA_OEUVRES = actives.map(function (d) {
      return {
        id: d.id, title: d.title, who: d.who, lieu: d.lieu, style: d.style,
        audio: d.audio, story: d.story, lyrics: d.lyrics, brief: d.brief,
        photo: d.photo || '', mention: d.mention || '',
        categorie: d.categorie || 'hommage'
      };
    });
    if (window.MelodiaCatalogue) window.MelodiaCatalogue.monter(window.MELODIA_OEUVRES);
  }

  function appliquerOffres(c) {
    if (!c.offers) return;
    c.offers.forEach(function (o) {
      $$('[data-offer-id="' + o.id + '"]').forEach(function (carte) {
        var set = function (sel, val) { var e = $(sel, carte); if (e && val != null) e.textContent = val; };
        set('.price-name', o.name);
        var montant = $('.price-amount', carte);
        if (montant) montant.innerHTML = o.price + '<span>€</span>';
        set('.price-desc', o.desc);
        var ul = $('ul', carte);
        if (ul) {
          ul.innerHTML = (o.feats || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') +
            (o.muted || []).map(function (f) { return '<li class="muted">' + esc(f) + '</li>'; }).join('');
        }
        var tag = $('.price-tag', carte);
        if (tag) { if (o.tag) { tag.textContent = o.tag; tag.style.display = ''; } else tag.style.display = 'none'; }
        var bouton = $('button, a.btn', carte);
        if (bouton) bouton.textContent = 'Choisir ' + o.name;
      });
    });
  }

  function appliquerTemoignages(c) {
    var piste = $('.carousel-track');
    if (!piste || !c.testimonials) return;
    var actifs = visibles(c.testimonials);
    if (!actifs.length) return;
    piste.innerHTML = actifs.map(function (t) {
      return '<div class="carousel-slide"><div class="card testi">' +
        '<div class="testi-stars" aria-label="' + (t.stars || 5) + ' étoiles sur 5">' +
          '★'.repeat(Math.max(1, Math.min(5, t.stars || 5))) + '</div>' +
        '<p class="testi-text">« ' + esc(t.text) + ' »</p>' +
        '<div class="testi-who">' + esc(t.who) + '</div>' +
      '</div></div>';
    }).join('');
    if (window.MelodiaUI && window.MelodiaUI.initCarousel) window.MelodiaUI.initCarousel();
  }

  function appliquerFaq(c) {
    var hote = $('#faq-list');
    if (!hote || !c.faq) return;
    var actives = visibles(c.faq);
    if (!actives.length) return;
    hote.innerHTML = actives.map(function (f) {
      return '<div class="faq-item">' +
        '<button class="faq-q" type="button">' + esc(f.q).replace(/ ([?!:;»])/g, '\u00a0$1') + '</button>' +
        '<div class="faq-a"><div class="faq-a-inner">' + esc(f.a) + '</div></div>' +
      '</div>';
    }).join('');
    if (window.MelodiaUI && window.MelodiaUI.initFaq) window.MelodiaUI.initFaq();
  }

  function appliquerContact(c) {
    if (!c.contact) return;
    var t = c.contact;
    /* Le numéro n'apparaît plus sur le site : on ne met à jour que l'email. */
    if (t.email) {
      $$('a[href^="mailto:"]').forEach(function (a) {
        var sujet = (a.getAttribute('href').split('?')[1] || '');
        a.setAttribute('href', 'mailto:' + t.email + (sujet ? '?' + sujet : ''));
        if (/@/.test(a.textContent)) a.textContent = t.email;
      });
    }
  }

  function appliquerIntro(c) {
    var intro = $('#intro');
    if (!intro || !c.intro) return;
    if (c.intro.enabled === false) {
      intro.remove();
      document.body.classList.remove('intro-open');
      return;
    }
    var claim = $('.intro-claim', intro);
    if (claim && c.intro.claim) claim.innerHTML = c.intro.claim;
  }

  function bandeauApercu() {
    var b = document.createElement('div');
    b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:400;background:#fbbf24;color:#1a1204;' +
      'font-family:var(--ff-m,monospace);font-size:.6rem;letter-spacing:.14em;text-transform:uppercase;' +
      'padding:.6rem 1rem;text-align:center;';
    b.innerHTML = 'Aperçu du brouillon — visible par vous seul. ' +
      '<button style="text-decoration:underline;color:inherit;font:inherit;">Quitter l\'aperçu</button>';
    b.querySelector('button').addEventListener('click', function () {
      try { sessionStorage.removeItem(CLE_APERCU); } catch (e) {}
      location.reload();
    });
    document.body.appendChild(b);
  }

  /* Chaque bloc est appliqué à part et protégé : une offre mal formée
     ne doit pas empêcher les témoignages de s'afficher. */
  /* ─── Le compte des hommages, à l'exécution ───
     Les textes portent {{HOMMAGES}} et gen.js le remplace à la
     construction. Mais ce module réhydrate les pages depuis
     content.json, où le jeton est encore là : sans cette substitution,
     un visiteur lisait « écouter les {{HOMMAGES}} hommages » sur
     l'accueil. C'était le cas en production, et c'est cette ligne qui
     manquait. */
  var UNITES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit',
    'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
  var DIZAINES = { 20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante' };
  function enLettres(n) {
    if (n <= 16) return UNITES[n];
    if (n < 20) return 'dix-' + UNITES[n - 10];
    if (n < 70) {
      var d = Math.floor(n / 10) * 10, u = n % 10;
      if (!u) return DIZAINES[d];
      return DIZAINES[d] + (u === 1 ? ' et un' : '-' + UNITES[u]);
    }
    return String(n);
  }

  /* Le contenu reçu est recopié plutôt que modifié sur place : il est
     aussi remis à d'autres modules par l'événement de fin. */
  function comblerJetons(c) {
    var n = visibles(c.demos || []).filter(function (d) { return d && d.audio && (d.categorie || 'hommage') === 'hommage'; }).length;
    if (!n) return c;
    var mot = enLettres(n);
    var passe = function (v) {
      if (typeof v === 'string') return v.split('{{HOMMAGES}}').join(mot);
      if (Array.isArray(v)) return v.map(passe);
      if (v && typeof v === 'object') {
        var o = {};
        for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = passe(v[k]);
        return o;
      }
      return v;
    };
    return passe(c);
  }

  function appliquer(c) {
    if (!c) return;
    c = comblerJetons(c);
    try { appliquerIntro(c); } catch (e) {}
    try { appliquerDemos(c); } catch (e) {}
    try { appliquerOffres(c); } catch (e) {}
    try { appliquerTemoignages(c); } catch (e) {}
    try { appliquerFaq(c); } catch (e) {}
    try { appliquerContact(c); } catch (e) {}
    if (c.__apercu) bandeauApercu();
    document.dispatchEvent(new CustomEvent('melodia:content', { detail: c }));
  }

  pret.then(appliquer);

  window.MelodiaContent = {
    ready: pret,
    get: function () { return contenu; },
    FICHIER: FICHIER,
    CLE_BROUILLON: CLE_BROUILLON,
    CLE_APERCU: CLE_APERCU
  };
})();
