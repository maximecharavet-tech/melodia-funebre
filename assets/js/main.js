/* ═══════════════════════════════════════════════════════════════
   MELODIA — Interactions du site (v4)
   Navigation · révélations · compteurs · FAQ · carrousel ·
   barre CTA mobile · modales · calculateur partenaire
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Lien personnel d’un collaborateur (?parrain=julie-serve).
     Retenu sur cet appareil seulement : rien n’est envoyé à un serveur,
     La commande le reprend si la colonne « parrain » existe déjà. */
  try {
    var parrain = new URLSearchParams(location.search).get('parrain') || '';
    parrain = parrain.trim().toLowerCase();
    if (/^[a-z0-9-]{2,40}$/.test(parrain)) localStorage.setItem('melodia_parrain', parrain);
  } catch (e) {}
  /* Lien d'écoute reçu par une agence (?ec=…). Ni cookie, ni pixel, rien
     de gardé sur l'appareil : le jeton reste en mémoire, l'adresse affichée
     est nettoyée, et un seul signal part quand la lecture dépasse 20 s
     (mis à jour à la sortie de page si elle a duré plus longtemps). */
  try {
    var ecJeton = new URLSearchParams(location.search).get('ec') || '';
    if (/^\d{14}\.[0-9a-f]{16}$/.test(ecJeton)) {
      var ecPropre = new URL(location.href);
      ecPropre.searchParams.delete('ec');
      history.replaceState(history.state, '', ecPropre.pathname + ecPropre.search + ecPropre.hash);
      var ecSuivis = [];
      var ecTitres = null;
      var ecTitre = function (el) {
        var src = '';
        try { src = new URL(el.currentSrc || el.src, location.href).pathname; } catch (e) {}
        var t = '';
        (ecTitres || []).forEach(function (d) { if (!t && d.audio && src && src === d.audio.replace(/^https?:\/\/[^/]+/, '')) t = d.title; });
        if (!t) t = String(el.getAttribute('aria-label') || '').replace(/^Écouter\s+/, '');
        if (!t) { var j = document.querySelector('[data-jeton][aria-label^="Écouter "]'); if (j) t = j.getAttribute('aria-label').replace(/^Écouter\s+/, ''); }
        return (t || document.title.split('—')[0] || '').trim().slice(0, 80);
      };
      var ecEnvoyer = function (s) {
        var corps = JSON.stringify({ ec: ecJeton, oeuvre: s.titre, secondes: Math.round(s.secondes) });
        s.envoye = s.secondes;
        try {
          if (navigator.sendBeacon && navigator.sendBeacon('/api/ecoute', new Blob([corps], { type: 'application/json' }))) return;
        } catch (e) {}
        try { fetch('/api/ecoute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps, keepalive: true }); } catch (e) {}
      };
      var ecSuivre = function (el) {
        if (el.__ecSuivi) return;
        el.__ecSuivi = true;
        var dernier = null;
        el.addEventListener('timeupdate', function () {
          var t = el.currentTime || 0;
          var cle = el.currentSrc || el.src;
          var s = ecSuivis.filter(function (x) { return x.cle === cle; })[0];
          if (!s) { s = { cle: cle, el: el, secondes: 0, envoye: 0, titre: '' }; ecSuivis.push(s); dernier = null; }
          if (dernier !== null && t > dernier && t - dernier < 2) s.secondes += t - dernier;
          dernier = t;
          if (!s.envoye && s.secondes >= 20) { s.titre = ecTitre(el); ecEnvoyer(s); }
        });
        el.addEventListener('seeking', function () { dernier = null; });
      };
      fetch('/assets/data/content.json', { cache: 'force-cache' }).then(function (r) { return r.json(); })
        .then(function (c) { ecTitres = (c && c.demos) || []; }).catch(function () {});
      var ecPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { ecSuivre(this); return ecPlay.apply(this, arguments); };
      document.addEventListener('play', function (ev) { if (ev.target && ev.target.tagName === 'AUDIO') ecSuivre(ev.target); }, true);
      window.addEventListener('pagehide', function () {
        ecSuivis.forEach(function (s) { if (s.envoye && s.secondes >= s.envoye + 15) ecEnvoyer(s); });
      });
      /* Les liens internes vers une autre écoute gardent le jeton. */
      document.addEventListener('click', function (ev) {
        var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="/ecouter"], a[href^="/demos"]') : null;
        if (!a || a.href.indexOf('ec=') >= 0) return;
        a.href = a.href + (a.href.indexOf('?') >= 0 ? '&' : '?') + 'ec=' + ecJeton;
      }, true);
    }
  } catch (e) {}

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ═══ SEUIL D'ENTRÉE ═══
     Affiché une seule fois par session, franchissable au premier geste,
     et refermé de lui-même : personne ne doit rester bloqué devant. */
  var intro = $('#intro');
  if (intro) {
    document.body.classList.add('intro-open');
    /* Marqué dès l'affichage : un rechargement pendant l'animation ne le rejoue pas. */
    try { sessionStorage.setItem('melodia_intro', '1'); } catch (e) {}

    var sortiIntro = false;
    var franchir = function () {
      if (sortiIntro) return;
      sortiIntro = true;
      intro.classList.add('leaving');
      document.body.classList.remove('intro-open');
      var v = $('.intro-video', intro);
      if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
      setTimeout(function () { if (intro.parentNode) intro.parentNode.removeChild(intro); }, 1400);
    };

    intro.addEventListener('click', franchir);
    document.addEventListener('keydown', function (e) {
      if (sortiIntro) return;
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); franchir(); }
    });
    /* Un défilement vaut aussi franchissement : le visiteur veut déjà entrer. */
    window.addEventListener('wheel', franchir, { passive: true, once: true });
    window.addEventListener('touchmove', franchir, { passive: true, once: true });

    /* ─── L'animation du logo ───
       Trois mégaoctets ne doivent jamais retarder l'affichage du seuil :
       le médaillon dessiné en CSS est là tout de suite, et le film vient
       se poser dessus s'il arrive à temps. On ne le charge pas du tout
       en mouvement réduit, en économie de données, ni sur un réseau lent
       — trois mégaoctets sur un forfait comptés pour cinq secondes
       d'écran, ce serait indélicat. */
    /* ─── Combien de temps le seuil peut retenir ───
       Un plafond ABSOLU, compté depuis l'affichage du seuil et non
       depuis le début du film. La version précédente relançait une
       minuterie de 16,5 s au moment où la lecture démarrait : si le
       film mettait quatre secondes à arriver sur données mobiles, le
       visiteur restait vingt secondes devant un écran d'attente. Le
       film dure quinze secondes ; le site vaut mieux que quinze
       secondes d'attente. On en montre le début, et l'on entre. */
    /* Sur téléphone, la plupart des visiteurs arrivent d'un lien Instagram :
       sept secondes et demie de seuil, c'est le moment où ils repartent. */
    var ETROIT = window.matchMedia && window.matchMedia('(max-width: 860px)').matches;
    var PLAFOND = REDUCED ? 2500 : (ETROIT ? 4200 : 5500);
    var depart = Date.now();
    function reste(mini) {
      return Math.max(mini || 0, PLAFOND - (Date.now() - depart));
    }
    var attente = Math.min(PLAFOND, 5200);
    var film = $('.intro-video', intro);
    var bouton_son = $('.intro-son', intro);
    var reseau = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    var econome = reseau && (reseau.saveData || /^([23]g|slow-2g)$/.test(reseau.effectiveType || ''));

    /* ─── Le son ───
       Le film en porte, et il fait partie de l'œuvre. Mais aucun
       navigateur ne laisse démarrer un son sans geste préalable, et
       c'est une bonne chose : sur un site funéraire, on est parfois
       au bureau, parfois au chevet de quelqu'un. Le son ne s'impose
       donc jamais — on le tente, et s'il est refusé le film continue
       en silence avec un bouton pour l'allumer. Le choix est retenu
       le temps de la session. */
    var SON_CLE = 'melodia_intro_son';
    var sonVoulu = (function () {
      try { return sessionStorage.getItem(SON_CLE) !== 'non'; } catch (e) { return true; }
    })();

    function marquerSon(actif) {
      if (!bouton_son) return;
      bouton_son.hidden = false;
      bouton_son.classList.toggle('actif', actif);
      bouton_son.setAttribute('aria-pressed', actif ? 'true' : 'false');
      bouton_son.setAttribute('aria-label',
        actif ? "Couper le son de l'animation" : "Activer le son de l'animation");
    }

    if (bouton_son) {
      bouton_son.addEventListener('click', function (e) {
        /* Sans cela, le clic franchirait le seuil au lieu d'allumer le son */
        e.stopPropagation();
        if (!film) return;
        film.muted = !film.muted;
        sonVoulu = !film.muted;
        try { sessionStorage.setItem(SON_CLE, sonVoulu ? 'oui' : 'non'); } catch (er) {}
        if (!film.muted) { var r = film.play(); if (r && r.catch) r.catch(function () {}); }
        marquerSon(!film.muted);
      });
    }

    if (film && !REDUCED && !econome) {
      film.src = film.getAttribute('data-src');
      film.muted = !sonVoulu;
      film.load();

      film.addEventListener('canplay', function () {
        if (sortiIntro) return;
        intro.classList.add('film-pret');
        /* Premier essai avec le son, si le visiteur ne l'a pas refusé */
        var essai = film.play();
        if (essai && essai.catch) essai.catch(function () {
          /* Refusé faute de geste préalable : on repasse en silence
             plutôt que de renoncer au film. */
          film.muted = true;
          var second = film.play();
          if (second && second.catch) second.catch(function () {
            intro.classList.remove('film-pret');
          });
          marquerSon(false);
        });
      }, { once: true });

      film.addEventListener('playing', function () {
        if (sortiIntro) return;
        marquerSon(!film.muted);
        /* On prolonge jusqu'au plafond, jamais au-delà : un film qui
           démarre tard ne doit pas décaler l'entrée d'autant. Le
           minimum de 1,2 s évite qu'un démarrage à la dernière seconde
           ne laisse qu'un battement d'image. */
        clearTimeout(minuterie);
        minuterie = setTimeout(franchir, reste(1200));
      }, { once: true });

      /* Le film se termine de lui-même : on n'attend pas le plafond. */
      film.addEventListener('ended', function () { franchir(); });

      /* ─── Une lecture qui s'enlise ───
         Sur données mobiles, un film peut démarrer puis s'arrêter pour
         se remplir. Sans cela, on regardait une image figée jusqu'au
         plafond. Une seconde et demie de patience, puis on entre. */
      var enlise = null;
      film.addEventListener('waiting', function () {
        if (sortiIntro || enlise) return;
        enlise = setTimeout(franchir, 1500);
      });
      film.addEventListener('playing', function () {
        if (enlise) { clearTimeout(enlise); enlise = null; }
      });

      /* Un fichier qui n'arrive pas ne doit rien changer au déroulé */
      film.addEventListener('error', function () { intro.classList.remove('film-pret'); });
    }

    /* Sans animation, on ne fait pas patienter devant un écran fixe. */
    var minuterie = setTimeout(franchir, attente);
    /* Pas de mise au point automatique sur « Entrer » : elle dessine un liseré
       de focus inutile, alors que la touche Entrée, Espace ou Échap franchit
       déjà le seuil, et que le bouton reste atteignable à la tabulation. */
  }

  /* ═══ PORTE DES PROFESSIONNELS ═══
     En retrait tant que la couverture est à l'écran : elle y propose
     déjà « Devenir partenaire », et sur téléphone le bouton flottant
     recouvrait le lien des familles. */
  var porte = $('[data-pro-flottant]');
  var couverture = $('.hero-video');
  if (porte && couverture && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (e) {
      porte.classList.toggle('en-retrait', e[0].isIntersecting);
    }, { threshold: 0.25 }).observe(couverture);
  }

  /* ═══ NAVIGATION ═══ */
  var nav = $('.nav');
  if (nav) {
    var hasHero = !!$('.hero-video');
    var last = 0;
    var onScroll = function () {
      var y = window.scrollY;
      /* Sans bandeau vidéo, la barre n'est jamais transparente : la
         condition doit rester dans la bascule, sinon la classe posée
         au gabarit ne serait jamais retirée sur ces pages. */
      nav.classList.toggle('at-top', hasHero && y < 60);
      /* La barre s'efface quand on descend, revient dès qu'on remonte */
      nav.classList.toggle('hidden', y > 400 && y > last && !$('.nav-mobile.open'));
      last = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ═══ MÉGA-MENU ═══
     Survol avec un léger délai (on traverse la barre sans tout ouvrir),
     clic et clavier pour qui n'a pas de souris, Échap et clic au dehors
     pour refermer. Une seule rubrique ouverte à la fois. */
  var groupes = $$('[data-groupe]');
  if (groupes.length) {
    var ouvert = null, minuterieMenu = null;
    var fixer = function (g, oui) {
      if (!g) return;
      g.classList.toggle('ouvert', oui);
      var b = $('.nav-ouvre', g);
      if (b) b.setAttribute('aria-expanded', oui ? 'true' : 'false');
    };
    var ouvrirMenu = function (g) {
      if (ouvert && ouvert !== g) fixer(ouvert, false);
      ouvert = g; fixer(g, true);
      if (nav) { nav.classList.add('menu-ouvert'); nav.classList.remove('hidden'); }
    };
    var fermerMenu = function () {
      if (ouvert) fixer(ouvert, false);
      ouvert = null;
      if (nav) nav.classList.remove('menu-ouvert');
    };
    var survol = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    groupes.forEach(function (g) {
      var b = $('.nav-ouvre', g);
      if (b) b.addEventListener('click', function () { if (ouvert === g) fermerMenu(); else ouvrirMenu(g); });
      if (survol) {
        g.addEventListener('mouseenter', function () {
          clearTimeout(minuterieMenu);
          minuterieMenu = setTimeout(function () { ouvrirMenu(g); }, ouvert ? 0 : 110);
        });
        g.addEventListener('mouseleave', function () {
          clearTimeout(minuterieMenu);
          minuterieMenu = setTimeout(fermerMenu, 260);
        });
      }
      $$('a', g).forEach(function (a) { a.addEventListener('click', fermerMenu); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && ouvert) {
        var b = $('.nav-ouvre', ouvert);
        fermerMenu();
        if (b) b.focus();
      }
    });
    document.addEventListener('click', function (e) {
      if (ouvert && !ouvert.contains(e.target)) fermerMenu();
    });
    /* La barre s'efface au défilement : le panneau part avec elle. */
    window.addEventListener('scroll', function () { if (ouvert) fermerMenu(); }, { passive: true });
    /* Le focus qui quitte la rubrique au clavier la referme. */
    groupes.forEach(function (g) {
      g.addEventListener('focusout', function (e) {
        if (ouvert === g && e.relatedTarget && !g.contains(e.relatedTarget)) fermerMenu();
      });
    });
  }

  var burger = $('.nav-burger');
  var mob = $('.nav-mobile');
  if (burger && mob) {
    var setMenu = function (open) {
      mob.classList.toggle('open', open);
      document.body.classList.toggle('menu-ouvert', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
    };
    burger.setAttribute('aria-expanded', 'false');
    burger.addEventListener('click', function () { setMenu(!mob.classList.contains('open')); });
    $$('a', mob).forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mob.classList.contains('open')) { setMenu(false); burger.focus(); }
    });
  }

  /* Lien actif — gère aussi les URL propres de Vercel (/offres) */
  var file = location.pathname.split('/').pop() || 'index.html';
  var page = file.replace(/\.html$/, '') || 'index';
  $$('.nav-links a, .nav-mobile a').forEach(function (a) {
    var href = (a.getAttribute('href') || '').replace(/\.html$/, '').replace(/^\//, '');
    if (href && href === page) a.classList.add('active');
  });

  /* ═══ VIDÉO DE COUVERTURE — chargement conditionnel ═══
     Le fichier pèse plus de 5 Mo. Le charger systématiquement revient à
     imposer ce poids à chaque visiteur mobile, en données cellulaires,
     pour un fond décoratif. On ne le charge donc que si le contexte s'y
     prête ; sinon l'affiche du poster tient le rôle. */
  var heroVideo = $('.hero-video video[data-src]');
  if (heroVideo) {
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || {};
    var economieDonnees = conn.saveData === true;
    var reseauLent = /2g/.test(conn.effectiveType || '');
    var grandEcran = window.matchMedia('(min-width: 900px)').matches;
    /* Sur petit écran, on exige un réseau explicitement rapide.
       Sans l'API Network Information (Safari), on s'abstient. */
    var mobileRapide = conn.effectiveType === '4g' && (conn.downlink === undefined || conn.downlink >= 5);

    if (!REDUCED && !economieDonnees && !reseauLent && (grandEcran || mobileRapide)) {
      heroVideo.src = heroVideo.getAttribute('data-src');
      heroVideo.removeAttribute('data-src');
      var lancer = function () { var pr = heroVideo.play(); if (pr && pr.catch) pr.catch(function () {}); };
      if (heroVideo.readyState >= 2) lancer();
      else heroVideo.addEventListener('loadeddata', lancer, { once: true });
    }
  }

  /* ═══ RÉVÉLATION AU DÉFILEMENT ═══ */
  var reveals = $$('.reveal:not(.in)');
  if (REDUCED) {
    reveals.forEach(function (el) { el.classList.add('in'); });
  } else if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    reveals.forEach(function (el) { io.observe(el); });

    /* ─── La cascade ───
       Un bloc de six cartes qui apparaissent toutes ensemble ne se lit
       pas : l'œil ne sait pas par où commencer. Décalées, elles se
       lisent dans l'ordre où elles sont écrites.

       Le décalage se calcule par RANGÉE et non par rang absolu : sur
       une grille de trois colonnes, les cartes 1, 2 et 3 sont côte à
       côte et doivent monter presque ensemble ; c'est la rangée
       suivante qui attend. Un décalage par rang faisait attendre la
       troisième carte trois fois plus que la première, pour rien. */
    $$('.grid-2, .grid-3, .grid-4, .steps, .cards, [data-cascade]').forEach(function (grille) {
      var enfants = $$('.reveal', grille);
      if (enfants.length < 2) return;
      var hautPrec = null, rang = -1, dansRang = 0;
      enfants.forEach(function (el) {
        if (/reveal-d\d/.test(el.className)) return;
        var haut = Math.round(el.offsetTop);
        if (hautPrec === null || Math.abs(haut - hautPrec) > 12) { rang++; dansRang = 0; hautPrec = haut; }
        else dansRang++;
        el.style.transitionDelay = Math.min(rang * 0.11 + dansRang * 0.06, 0.55) + 's';
      });
    });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* ═══ COMPTEURS ═══ */
  var counters = $$('[data-count]');
  if (counters.length) {
    var run = function (el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var suffix = el.getAttribute('data-suffix') || '';
      var prefix = el.getAttribute('data-prefix') || '';
      if (REDUCED) { el.textContent = prefix + target + suffix; return; }
      var dur = 1500, t0 = performance.now();
      var tick = function (now) {
        var p = Math.min((now - t0) / dur, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        var val = target % 1 === 0 ? Math.round(target * eased) : (target * eased).toFixed(1);
        el.textContent = prefix + val + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if ('IntersectionObserver' in window) {
      var cio = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { run(e.target); cio.unobserve(e.target); } });
      }, { threshold: 0.5 });
      counters.forEach(function (el) { cio.observe(el); });
    } else { counters.forEach(run); }
  }

  /* ═══ FAQ ═══
     Extraite en fonction : la couche de contenu peut reconstruire la
     liste, il faut alors rebrancher les accordéons. */
  function initFaq() {
  $$('.faq-q').forEach(function (btn, i) {
    if (btn.dataset.lie === '1') return;
    btn.dataset.lie = '1';
    var item = btn.closest('.faq-item');
    var panel = $('.faq-a', item);
    if (!panel) return;
    if (!panel.id) panel.id = 'faq-panel-' + i;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', panel.id);
    btn.addEventListener('click', function () {
      var open = item.classList.contains('open');
      /* Accordéon : une seule réponse ouverte à la fois */
      $$('.faq-item.open').forEach(function (o) {
        o.classList.remove('open');
        $('.faq-a', o).style.maxHeight = '0';
        $('.faq-q', o).setAttribute('aria-expanded', 'false');
      });
      if (!open) {
        item.classList.add('open');
        panel.style.maxHeight = panel.scrollHeight + 'px';
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });
  }
  initFaq();
  /* Recalcule la hauteur si la fenêtre change de largeur */
  window.addEventListener('resize', function () {
    $$('.faq-item.open .faq-a').forEach(function (p) { p.style.maxHeight = p.scrollHeight + 'px'; });
  });

  /* ═══ NOTIFICATION ═══ */
  window.melodiaToast = function (msg) {
    var t = $('.toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'toast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 4200);
  };

  /* ═══ BARRE CTA MOBILE ═══ */
  var sticky = $('.sticky-cta');
  if (sticky) {
    document.body.classList.add('has-sticky-cta');
    var footer = $('.footer');
    /* Pendant la commande, « Commander » n'a plus rien à proposer. */
    var tunnel = document.getElementById('commander');
    var onCta = function () {
      var past = window.scrollY > 620;
      /* On l'escamote au-dessus du pied de page pour ne pas masquer les mentions */
      var nearFoot = footer && footer.getBoundingClientRect().top < window.innerHeight - 40;
      var r = tunnel && tunnel.getBoundingClientRect();
      var enCommande = r && r.top < window.innerHeight * 0.7 && r.bottom > window.innerHeight * 0.3;
      sticky.classList.toggle('show', past && !nearFoot && !enCommande);
      document.body.classList.toggle('en-commande', !!enCommande);
    };
    onCta();
    window.addEventListener('scroll', onCta, { passive: true });
  }

  /* ═══ CARROUSEL ═══ */
  function initCarousel() {
  $$('.carousel').forEach(function (car) {
    var track = $('.carousel-track', car);
    var slides = $$('.carousel-slide', car);
    if (!track || slides.length < 2) return;
    if (car._minuteur) clearInterval(car._minuteur);
    var idx = 0, timer = null;
    var dotsWrap = $('.carousel-dots', car);

    var go = function (i) {
      idx = (i + slides.length) % slides.length;
      track.style.transform = 'translateX(-' + (idx * 100) + '%)';
      if (dotsWrap) $$('.carousel-dot', dotsWrap).forEach(function (d, k) {
        d.classList.toggle('active', k === idx);
        /* « aria-selected » n'existe que sur un onglet, une option ou
           une ligne — pas sur un bouton ordinaire. « aria-current »
           est le bon mot pour « c'est celui-ci qu'on regarde ». */
        if (k === idx) d.setAttribute('aria-current', 'true');
        else d.removeAttribute('aria-current');
      });
    };

    if (dotsWrap) {
      dotsWrap.innerHTML = '';
      slides.forEach(function (_, k) {
        var d = document.createElement('button');
        d.className = 'carousel-dot' + (k === 0 ? ' active' : '');
        d.type = 'button';
        d.setAttribute('aria-label', 'Témoignage ' + (k + 1));
        d.addEventListener('click', function () { go(k); restart(); });
        dotsWrap.appendChild(d);
      });
    }
    var prev = $('.carousel-prev', car), next = $('.carousel-next', car);
    if (prev) prev.addEventListener('click', function () { go(idx - 1); restart(); });
    if (next) next.addEventListener('click', function () { go(idx + 1); restart(); });

    var restart = function () {
      clearInterval(timer);
      if (!REDUCED) timer = setInterval(function () { go(idx + 1); }, 6500);
      car._minuteur = timer;
    };
    car.addEventListener('mouseenter', function () { clearInterval(timer); });
    car.addEventListener('mouseleave', restart);

    /* Balayage au doigt */
    var x0 = null;
    car.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    car.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 45) { go(dx < 0 ? idx + 1 : idx - 1); restart(); }
      x0 = null;
    }, { passive: true });

    restart();
    car.dataset.lie = '1';
  });
  }
  initCarousel();

  /* ═══ BANDEAU DÉFILANT ═══ */
  $$('.marquee-track').forEach(function (track) {
    /* On duplique le contenu pour que la boucle soit invisible */
    track.innerHTML = track.innerHTML + track.innerHTML;
  });

  /* ═══ MODALES ═══ */
  var lastFocus = null;
  window.melodiaModal = function (id, open) {
    var m = document.getElementById(id);
    if (!m) return;
    if (open) {
      lastFocus = document.activeElement;
      m.classList.add('open');
      document.body.style.overflow = 'hidden';
      var f = m.querySelector('input, button, select, textarea, a[href]');
      if (f) setTimeout(function () { f.focus(); }, 60);
    } else {
      m.classList.remove('open');
      document.body.style.overflow = '';
      if (lastFocus) lastFocus.focus();
    }
  };
  $$('.modal').forEach(function (m) {
    m.addEventListener('click', function (e) { if (e.target === m) window.melodiaModal(m.id, false); });
    $$('.modal-close, [data-modal-close]', m).forEach(function (b) {
      b.addEventListener('click', function () { window.melodiaModal(m.id, false); });
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = $('.modal.open');
    if (open) window.melodiaModal(open.id, false);
  });

  /* ═══ CALCULATEUR PARTENAIRE ═══ */
  var calc = $('[data-calc]');
  if (calc) {
    var rVol = $('#calc-volume', calc);
    var rPrice = $('#calc-price', calc);
    var MARGE = 0.6; /* 60 % reversés à l'agence */
    var euro = function (n) { return n.toLocaleString('fr-FR') + ' €'; };
    var update = function () {
      var vol = parseInt(rVol.value, 10);
      var price = parseInt(rPrice.value, 10);
      /* Hypothèse affichée : environ une famille sur quatre retient l'hommage */
      var taux = 0.25;
      var ventes = Math.round(vol * taux);
      /* À l'euro par hommage, comme partout ailleurs sur le site et la
         brochure : 5 × 179 €, et non 5 × 179,40 €. */
      var moisNet = ventes * Math.floor(price * MARGE);
      $('#calc-volume-val', calc).textContent = vol + ' obsèques / mois';
      $('#calc-price-val', calc).textContent = euro(price);
      $('#calc-out-ventes', calc).textContent = ventes;
      $('#calc-out-mois', calc).textContent = euro(moisNet);
      $('#calc-out-an', calc).textContent = euro(moisNet * 12);
    };
    [rVol, rPrice].forEach(function (r) { if (r) r.addEventListener('input', update); });
    update();
  }

  /* Rebranchements utilisés par la couche de contenu */
  window.MelodiaUI = { initFaq: initFaq, initCarousel: initCarousel };

  /* ═══ ANNÉE COURANTE ═══ */
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();

/* ═══════════════════════════════════════════════════════════════
   PARTAGER LA PAGE

   Le partage natif d'abord quand l'appareil le propose : il ouvre
   l'application que la personne utilise déjà — messages, WhatsApp,
   AirDrop, et celles que nous ne connaissons pas. Il n'existe pas sur
   la plupart des ordinateurs de bureau, d'où les liens directs à côté
   plutôt qu'à la place.

   Les adresses sont construites au chargement, à partir de l'adresse
   réelle de la page : ainsi le bloc fonctionne sur les onze pages sans
   qu'aucune n'ait à se nommer.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var bloc = document.querySelector('[data-partage]');
  if (!bloc) return;

  var url = location.origin + location.pathname;
  var titre = bloc.dataset.titre || document.title;
  var texte = bloc.dataset.texte || '';
  var e = encodeURIComponent;

  var LIENS = {
    whatsapp: 'https://wa.me/?text=' + e(titre + '\n' + url),
    facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + e(url),
    linkedin: 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(url),
    mail: 'mailto:?subject=' + e(titre) + '&body=' + e(texte + '\n\n' + url)
  };
  Array.prototype.forEach.call(bloc.querySelectorAll('[data-reseau]'), function (a) {
    var h = LIENS[a.dataset.reseau];
    if (h) a.href = h;
  });

  /* Le bouton natif reste caché tant qu'on ne sait pas s'il marche :
     un bouton « Partager » qui ne fait rien vaut moins que pas de
     bouton du tout. */
  var natif = bloc.querySelector('[data-natif]');
  if (natif && navigator.share) {
    natif.hidden = false;
    natif.addEventListener('click', function () {
      navigator.share({ title: titre, text: texte, url: url }).catch(function () {});
    });
  }

  var copier = bloc.querySelector('[data-copier-lien]');
  if (copier) copier.addEventListener('click', function () {
    var etiq = copier.querySelector('i');
    var dire = function (t, ok) {
      var avant = copier.getAttribute('data-avant') || (etiq ? etiq.textContent : '');
      copier.setAttribute('data-avant', avant);
      copier.classList.toggle('copie', !!ok);
      if (etiq) etiq.textContent = t;
      setTimeout(function () {
        copier.classList.remove('copie');
        if (etiq) etiq.textContent = avant;
      }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { dire('Lien copié', true); },
                                             function () { dire('Copie refusée'); });
      return;
    }
    try {
      var z = document.createElement('textarea');
      z.value = url; z.style.position = 'fixed'; z.style.opacity = '0';
      document.body.appendChild(z); z.select(); document.execCommand('copy');
      document.body.removeChild(z); dire('Lien copié', true);
    } catch (err) { dire('Copie refusée'); }
  });
})();

/* Les anciens onclick= sont remplacés par data-act, pour qu'une
   politique de contenu puisse un jour interdire les scripts en ligne. */
document.addEventListener('click', function (e) {
  var el = e.target && e.target.closest && e.target.closest('[data-act]');
  if (!el) return;
  e.preventDefault();
  var act = el.getAttribute('data-act');
  if (act === 'deconnexion') {
    if (window.MelodiaAuth) window.MelodiaAuth.logout();
    location.replace('/compte');
    return;
  }
  if (act === 'toggle-side') {
    var side = document.getElementById(el.getAttribute('data-target') || 'side');
    if (side) side.classList.toggle('open');
    return;
  }
  if (act === 'showView' && typeof window.showView === 'function') {
    window.showView(el.getAttribute('data-arg'));
    return;
  }
  if (act === 'lien') { location.href = el.getAttribute('data-arg') || '/'; return; }
  if (act === 'fenetre') { window.open(el.getAttribute('data-arg') || '/'); return; }
  var fn = window[act];
  if (typeof fn !== 'function') return;
  if (act === 'sendOrder') { fn(false); return; }
  if (el.hasAttribute('data-arg2')) fn(el.getAttribute('data-arg'), el.getAttribute('data-arg2'));
  else if (el.hasAttribute('data-arg')) fn(el.getAttribute('data-arg'));
  else fn();
});
